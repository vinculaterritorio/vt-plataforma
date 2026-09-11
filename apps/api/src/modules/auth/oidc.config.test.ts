/**
 * El origen del callback tiene que ser el mismo que el de la aplicación.
 *
 * Es la clase de fallo que costó una tarde el 04-09-2026 y que no deja rastro:
 * la cookie de sesión es HttpOnly, SameSite=Lax y se emite SIN atributo
 * `domain`, así que queda ligada al host que respondió el callback. Con el
 * callback en el host de la API —`api.vinculaterritorio.cl` o el de Railway—,
 * Google acepta, el usuario vuelve, y vuelve deslogueado. Sin error, sin log,
 * sin nada que mirar: la petición siguiente simplemente no lleva cookie.
 *
 * `apps/web/next.config.js` existe para evitarlo: reescribe `/api/v1/:path*`
 * hacia `API_ORIGIN` para que la API conteste en el origen público de la app.
 * Esta guarda comprueba que la configuración no contradiga esa reescritura.
 *
 * Se comprueba por los dos lados: la configuración correcta tiene que pasar, y
 * la que rompe la sesión tiene que detener el arranque.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resolveOidcConfig } from "./oidc.config";

const ORIGINAL = { ...process.env };

/** Producción con credenciales reales: lo mínimo para pasar el fail-loud R-4. */
function entornoProduccion(extra: Record<string, string | undefined>) {
  process.env.NODE_ENV = "production";
  process.env.AUTH0_DOMAIN = "https://accounts.google.com";
  process.env.AUTH0_CLIENT_ID = "1000810742199-real.apps.googleusercontent.com";
  process.env.AUTH0_CLIENT_SECRET = "secreto-real";
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

beforeEach(() => {
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ORIGINAL);
});

afterEach(() => {
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ORIGINAL);
});

describe("origen del callback OAuth", () => {
  it("acepta el callback en el mismo origen que la aplicación", () => {
    entornoProduccion({
      APP_BASE_URL: "https://vinculaterritorio.cl",
      OIDC_REDIRECT_URI: "https://vinculaterritorio.cl/api/v1/auth/callback",
    });
    const config = resolveOidcConfig();
    expect(config.redirectUri).toBe("https://vinculaterritorio.cl/api/v1/auth/callback");
  });

  it("detiene el arranque si el callback vive en otro host que la aplicación", () => {
    entornoProduccion({
      APP_BASE_URL: "https://vinculaterritorio.cl",
      OIDC_REDIRECT_URI: "https://api.vinculaterritorio.cl/api/v1/auth/callback",
    });
    expect(() => resolveOidcConfig()).toThrow(/api\.vinculaterritorio\.cl/);
  });

  it("el mensaje explica que lo que se pierde es la cookie de sesión", () => {
    entornoProduccion({
      APP_BASE_URL: "https://vinculaterritorio.cl",
      OIDC_REDIRECT_URI: "https://vt-api.up.railway.app/api/v1/auth/callback",
    });
    expect(() => resolveOidcConfig()).toThrow(/cookie/i);
  });

  it("distingue el puerto: mismo host y distinto puerto no es el mismo origen", () => {
    entornoProduccion({
      APP_BASE_URL: "https://vinculaterritorio.cl",
      OIDC_REDIRECT_URI: "https://vinculaterritorio.cl:8443/api/v1/auth/callback",
    });
    expect(() => resolveOidcConfig()).toThrow();
  });

  it("sin APP_BASE_URL no bloquea: no rompe un despliegue que hoy funciona", () => {
    entornoProduccion({
      APP_BASE_URL: undefined,
      OIDC_REDIRECT_URI: "https://vinculaterritorio.vercel.app/api/v1/auth/callback",
    });
    const config = resolveOidcConfig();
    expect(config.redirectUri).toBe("https://vinculaterritorio.vercel.app/api/v1/auth/callback");
  });

  it("fuera de producción no bloquea: en local la API contesta en otro puerto", () => {
    process.env.NODE_ENV = "development";
    process.env.APP_BASE_URL = "http://localhost:3000";
    process.env.OIDC_REDIRECT_URI = "http://localhost:3001/api/v1/auth/callback";
    const config = resolveOidcConfig();
    expect(config.redirectUri).toBe("http://localhost:3001/api/v1/auth/callback");
  });
});
