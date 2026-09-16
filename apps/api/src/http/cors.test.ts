/**
 * CORS: el API sólo se abre al origen de la aplicación — issue #26.
 *
 * Hasta el 14-09-2026, `main.ts` llevaba `origin: true` con
 * `credentials: true`: el API reflejaba CUALQUIER origen, credenciales
 * incluidas. Lo que hoy impide explotarlo es una sola muralla ajena a este
 * fichero —`vt_sid` es `SameSite=Lax`, así que el navegador no adjunta la
 * cookie en un fetch de otro sitio—. Una configuración de seguridad a un
 * atributo de cookie de distancia de abrirse entera no es una configuración:
 * es una carrera. Esto pone la segunda muralla.
 *
 * Se prueba el COMPORTAMIENTO sobre un servidor real, no la ortografía del
 * fichero: un `grep` de `origin: true` mediría cómo se escribe, y lo que
 * importa es qué cabeceras salen. Con una aplicación mínima a propósito —sin
 * AppModule—: CORS se decide antes de cualquier controlador, así que la base
 * de datos no pinta nada aquí y el test corre en milisegundos.
 *
 * Saboteado para comprobar que mide: con `origin: true` en `opcionesCors`,
 * los dos primeros casos se ponen rojos.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import { Controller, Get, Module } from "@nestjs/common";
import type { INestApplication } from "@nestjs/common";
import { opcionesCors } from "./cors";

@Controller("ping")
class PingController {
  @Get()
  ping() {
    return { ok: true };
  }
}

@Module({ controllers: [PingController] })
class MinimoModule {}

const ORIGEN_PROPIO = "https://vinculaterritorio.cl";

describe("CORS: sólo el origen de la aplicación", () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [MinimoModule] }).compile();
    app = moduleRef.createNestApplication();
    // La MISMA construcción que usa main.ts, con la base en su forma con barra
    // final a propósito: la opción tiene que normalizar igual que oidc.config.
    app.enableCors(opcionesCors(`${ORIGEN_PROPIO}/`));
    await app.init();
    await app.listen(0);
    base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  const pide = (cabeceras: Record<string, string> = {}) =>
    fetch(`${base}/ping`, { headers: cabeceras });

  it("un origen ajeno NO recibe access-control-allow-origin", async () => {
    const r = await pide({ Origin: "https://atacante.example" });
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("el origen «null» (sandbox, file://, redirecciones opacas) tampoco", async () => {
    const r = await pide({ Origin: "null" });
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("el origen propio recibe exactamente su valor, con credenciales y Vary: Origin", async () => {
    /*
     * `Vary: Origin` no es decoración: sin ella una caché intermedia puede
     * servirle a un origen la respuesta negociada para otro.
     */
    const r = await pide({ Origin: ORIGEN_PROPIO });
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGEN_PROPIO);
    expect(r.headers.get("access-control-allow-credentials")).toBe("true");
    expect(r.headers.get("vary") ?? "").toMatch(/origin/i);
  });

  it("sin cabecera Origin (curl, misma-origen, sondas) la petición sigue funcionando", async () => {
    // CORS es un contrato con navegadores, no un cortafuegos: a quien no
    // pregunta no se le responde nada de CORS, y la petición pasa igual.
    const r = await pide();
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("el preflight del origen propio anuncia los métodos y cabeceras de siempre", async () => {
    const r = await fetch(`${base}/ping`, {
      method: "OPTIONS",
      headers: {
        Origin: ORIGEN_PROPIO,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    expect(r.headers.get("access-control-allow-origin")).toBe(ORIGEN_PROPIO);
    expect(r.headers.get("access-control-allow-methods") ?? "").toContain("PATCH");
    expect((r.headers.get("access-control-allow-headers") ?? "").toLowerCase()).toContain("content-type");
  });

  it("las cabeceras de lista cortada siguen expuestas al origen propio", async () => {
    // La lección de la lista cortada: sin exposedHeaders, X-Total-Count viaja
    // y JavaScript la lee vacía. Endurecer el origen no puede reabrir eso.
    const r = await pide({ Origin: ORIGEN_PROPIO });
    expect((r.headers.get("access-control-expose-headers") ?? "")).toContain("X-Total-Count");
  });

  it("en desarrollo suma el localhost del front; en producción no (arreglo del bucle de ingreso)", () => {
    // Por los dos lados: fuera de producción el front local entra; en producción
    // NO se añade nada. Es lo que main sumó para cerrar el bucle de ingreso, y
    // sin este control volvería a caer en silencio.
    const prev = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "development";
      const dev = opcionesCors("https://vinculaterritorio.cl").origin as string[];
      expect(dev).toContain("http://localhost:3000");
      expect(dev).toContain("http://127.0.0.1:3000");

      process.env.NODE_ENV = "production";
      const prod = opcionesCors("https://vinculaterritorio.cl").origin as string[];
      expect(prod).not.toContain("http://localhost:3000");
      expect(prod).toContain("https://vinculaterritorio.cl");
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
