/**
 * CODE-05 — Acceso con Google vía Auth0 (BFF).
 *
 * Estas pruebas ejercen el código, no lo declaran: firman ID tokens de verdad con
 * un par RSA generado en el momento y los pasan por el verificador real. Un token
 * manipulado tiene que fallar aquí, no en producción.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { generateKeyPairSync, sign as firmar, createHash } from "node:crypto";

import {
  base64url,
  crearCodeChallenge,
  crearCodeVerifier,
  crearSid,
  crearState,
  hashHex,
  igualSeguro,
} from "./pkce";
import { verificarIdToken, IdTokenInvalido, type Jwk } from "./id-token";
import { InMemorySessionStore } from "./session.store";
import { InMemoryLoginTransactionStore } from "./login-transaction.store";
import {
  InMemoryIdentityRepository,
  resolverIdentidad,
  type IdentidadAutenticada,
} from "./identity.service";
import { AuthService, rutaInternaSegura, MENSAJE_DE_FALLO } from "./auth.service";
import { cookieBorrada, cookieDeSesion, leerSid } from "./cookies";
import { leerAuthEvents, vaciarAuthEvents } from "./auth.events";
import { loadOidcConfig, OidcConfigError, type OidcConfig } from "./oidc.config";

// ------------------------------------------------------------------ utilidades

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const JWK: Jwk = { ...(publicKey.export({ format: "jwk" }) as any), kid: "kid-de-prueba" };
const claves = async (kid: string) => (kid === JWK.kid ? JWK : null);

const ISSUER = "https://vt-test.us.auth0.com/";
const CLIENT_ID = "client-de-prueba";

function firmarToken(claims: Record<string, unknown>, cabecera: Record<string, unknown> = {}): string {
  const h = base64url(Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: JWK.kid, ...cabecera })));
  const p = base64url(Buffer.from(JSON.stringify(claims)));
  const firma = firmar("RSA-SHA256", Buffer.from(`${h}.${p}`, "ascii"), privateKey);
  return `${h}.${p}.${base64url(firma)}`;
}

function claimsValidas(extra: Record<string, unknown> = {}) {
  const ahora = Math.floor(Date.now() / 1000);
  return {
    iss: ISSUER,
    aud: CLIENT_ID,
    sub: "google-oauth2|117482930",
    iat: ahora,
    exp: ahora + 300,
    email: "ana@universidad.cl",
    email_verified: true,
    name: "Ana Rojas",
    ...extra,
  };
}

const CONFIG: OidcConfig = {
  domain: "vt-test.us.auth0.com",
  issuer: ISSUER,
  clientId: CLIENT_ID,
  clientSecret: "secreto-de-prueba",
  appBaseUrl: "https://app.vinculaterritorio.cl",
  redirectUri: "https://app.vinculaterritorio.cl/api/v1/auth/callback",
  googleConnection: "google-oauth2",
  postLoginPath: "/",
  postLogoutUrl: "https://app.vinculaterritorio.cl",
  scope: "openid profile email",
  allowJitProvisioning: false,
  sessionIdleTtlSeconds: 3600,
  sessionAbsoluteTtlSeconds: 43200,
  loginTransactionTtlSeconds: 600,
  cookieSecure: true,
};

// ----------------------------------------------------------------------- PKCE

describe("CODE-05 · PKCE y state", () => {
  it("el code_challenge es el SHA-256 del verifier en base64url (S256)", () => {
    const verifier = crearCodeVerifier();
    const esperado = createHash("sha256").update(verifier, "ascii").digest("base64")
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(crearCodeChallenge(verifier)).toBe(esperado);
  });

  it("el verifier respeta el rango de 43 a 128 caracteres del RFC 7636", () => {
    const verifier = crearCodeVerifier();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it("dos states consecutivos no coinciden", () => {
    const vistos = new Set(Array.from({ length: 100 }, () => crearState()));
    expect(vistos.size).toBe(100);
  });

  it("el sid es hexadecimal: la cookie vt_sid no acepta otra cosa", () => {
    expect(crearSid()).toMatch(/^[a-f0-9]{64}$/);
  });

  it("la comparación segura distingue longitudes sin lanzar", () => {
    expect(igualSeguro("abc", "abc")).toBe(true);
    expect(igualSeguro("abc", "abcd")).toBe(false);
    expect(igualSeguro("abc", "abd")).toBe(false);
  });
});

// ------------------------------------------------------------------- ID token

describe("CODE-05 · verificación del ID token", () => {
  it("acepta un token bien firmado del emisor esperado", async () => {
    const claims = await verificarIdToken(firmarToken(claimsValidas()), claves, {
      issuer: ISSUER,
      audience: CLIENT_ID,
    });
    expect(claims.sub).toBe("google-oauth2|117482930");
    expect(claims.email_verified).toBe(true);
  });

  it("rechaza un payload manipulado aunque conserve la firma original", async () => {
    const token = firmarToken(claimsValidas());
    const [h, , s] = token.split(".");
    const payloadFalso = base64url(
      Buffer.from(JSON.stringify(claimsValidas({ email: "rector@universidad.cl" }))),
    );
    await expect(verificarIdToken(`${h}.${payloadFalso}.${s}`, claves, {
      issuer: ISSUER,
      audience: CLIENT_ID,
    })).rejects.toThrow(IdTokenInvalido);
  });

  it("rechaza alg: none", async () => {
    const h = base64url(Buffer.from(JSON.stringify({ alg: "none", kid: JWK.kid })));
    const p = base64url(Buffer.from(JSON.stringify(claimsValidas())));
    await expect(verificarIdToken(`${h}.${p}.`, claves, {
      issuer: ISSUER,
      audience: CLIENT_ID,
    })).rejects.toThrow(/algoritmo no aceptado/);
  });

  it("rechaza un emisor distinto", async () => {
    await expect(
      verificarIdToken(firmarToken(claimsValidas({ iss: "https://otro.auth0.com/" })), claves, {
        issuer: ISSUER,
        audience: CLIENT_ID,
      }),
    ).rejects.toThrow(/emisor/);
  });

  it("rechaza un token emitido para otro client_id", async () => {
    await expect(
      verificarIdToken(firmarToken(claimsValidas({ aud: "otro-cliente" })), claves, {
        issuer: ISSUER,
        audience: CLIENT_ID,
      }),
    ).rejects.toThrow(/audiencia/);
  });

  it("rechaza un token expirado", async () => {
    const ahora = Math.floor(Date.now() / 1000);
    await expect(
      verificarIdToken(firmarToken(claimsValidas({ exp: ahora - 3600, iat: ahora - 7200 })), claves, {
        issuer: ISSUER,
        audience: CLIENT_ID,
      }),
    ).rejects.toThrow(/expirado/);
  });

  it("rechaza un nonce que no es el de la transacción", async () => {
    await expect(
      verificarIdToken(firmarToken(claimsValidas({ nonce: "otro" })), claves, {
        issuer: ISSUER,
        audience: CLIENT_ID,
        nonceEsperado: "el-mio",
      }),
    ).rejects.toThrow(/nonce/);
  });

  it("rechaza un kid que no está en el JWKS", async () => {
    await expect(
      verificarIdToken(firmarToken(claimsValidas(), { kid: "kid-inventado" }), claves, {
        issuer: ISSUER,
        audience: CLIENT_ID,
      }),
    ).rejects.toThrow(/kid desconocido/);
  });
});

// -------------------------------------------------------- transacción de login

describe("CODE-05 · transacción de login", () => {
  it("el state se consume una sola vez", async () => {
    const store = new InMemoryLoginTransactionStore();
    const state = crearState();
    await store.guardar(state, {
      codeVerifier: "v",
      nonce: "n",
      connection: "google-oauth2",
      redirectTo: "/",
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect(await store.consumir(state)).not.toBeNull();
    expect(await store.consumir(state)).toBeNull();
  });

  it("una transacción caducada no se puede consumir", async () => {
    const store = new InMemoryLoginTransactionStore();
    const state = crearState();
    await store.guardar(state, {
      codeVerifier: "v",
      nonce: "n",
      connection: null,
      redirectTo: null,
      expiresAt: new Date(Date.now() - 1),
    });
    expect(await store.consumir(state)).toBeNull();
  });
});

// -------------------------------------------------------------------- sesión

describe("CODE-05 · sesión server-side", () => {
  const ttl = { idleSeconds: 3600, absoluteSeconds: 43200 };

  it("crea la sesión y la recupera por su sid", async () => {
    const store = new InMemorySessionStore();
    const sesion = await store.crear({ identityId: "vt-1", displayName: "Ana" }, ttl);
    expect(sesion.membershipId).toBeNull();
    const recuperada = await store.obtener(sesion.sid);
    expect(recuperada?.identityId).toBe("vt-1");
  });

  it("una sesión revocada deja de resolver", async () => {
    const store = new InMemorySessionStore();
    const sesion = await store.crear({ identityId: "vt-1", displayName: "Ana" }, ttl);
    await store.revocar(sesion.sid, "logout");
    expect(await store.obtener(sesion.sid)).toBeNull();
  });

  it("rotar invalida el sid anterior y conserva la identidad", async () => {
    const store = new InMemorySessionStore();
    const primera = await store.crear({ identityId: "vt-1", displayName: "Ana" }, ttl);
    const segunda = await store.rotar(primera.sid, ttl);
    expect(segunda).not.toBeNull();
    expect(segunda!.sid).not.toBe(primera.sid);
    expect(segunda!.identityId).toBe("vt-1");
    expect(await store.obtener(primera.sid)).toBeNull();
  });

  it("una sesión caducada no resuelve", async () => {
    const store = new InMemorySessionStore();
    const sesion = await store.crear(
      { identityId: "vt-1", displayName: "Ana" },
      { idleSeconds: -1, absoluteSeconds: -1 },
    );
    expect(await store.obtener(sesion.sid)).toBeNull();
  });

  it("fijar contexto deja membresía y organización coherentes", async () => {
    const store = new InMemorySessionStore();
    const sesion = await store.crear({ identityId: "vt-1", displayName: "Ana" }, ttl);
    const conContexto = await store.fijarContexto(sesion.sid, {
      membershipId: "m-1",
      organizationId: "org-1",
      role: "gestor_institucional",
    });
    expect(conContexto?.organizationId).toBe("org-1");
    expect(conContexto?.membershipId).toBe("m-1");
  });
});

// ------------------------------------------------------- identidad (ADR-045)

describe("CODE-05 · resolución de identidad (ADR-045)", () => {
  let repo: InMemoryIdentityRepository;

  const google = (extra: Partial<IdentidadAutenticada> = {}): IdentidadAutenticada => ({
    provider: "auth0",
    subject: "google-oauth2|117482930",
    connection: "google-oauth2",
    email: "ana@universidad.cl",
    emailVerified: true,
    displayName: "Ana Rojas",
    ...extra,
  });

  beforeEach(() => {
    repo = new InMemoryIdentityRepository();
  });

  it("un mecanismo ya conocido resuelve a su identidad canónica sin vincular nada", async () => {
    const { vtIdentityId } = await repo.crearIdentidadCanonica("Ana Rojas");
    await repo.vincularMecanismo(vtIdentityId, google());

    const resultado = await resolverIdentidad(repo, google(), { permitirAprovisionamiento: false });
    expect(resultado).toEqual({ tipo: "resuelta", vtIdentityId, vinculada: false });
  });

  it("correo verificado que coincide con otro mecanismo vincula a la MISMA identidad", async () => {
    const { vtIdentityId } = await repo.crearIdentidadCanonica("Ana Rojas");
    await repo.vincularMecanismo(vtIdentityId, {
      ...google(),
      subject: "auth0|base-de-datos",
      connection: "Username-Password-Authentication",
    });

    const resultado = await resolverIdentidad(repo, google(), { permitirAprovisionamiento: false });
    expect(resultado).toEqual({ tipo: "resuelta", vtIdentityId, vinculada: true });
  });

  it("correo SIN verificar no vincula: deja solicitud para revisión humana", async () => {
    const { vtIdentityId } = await repo.crearIdentidadCanonica("Ana Rojas");
    await repo.vincularMecanismo(vtIdentityId, { ...google(), subject: "auth0|base-de-datos" });

    const resultado = await resolverIdentidad(repo, google({ emailVerified: false }), {
      permitirAprovisionamiento: false,
    });
    expect(resultado).toEqual({ tipo: "requiere_revision", motivo: "correo_no_verificado" });
    expect(repo.solicitudes).toHaveLength(1);
    expect(repo.solicitudes[0].candidata).toBe(vtIdentityId);
  });

  it("un correo verificado en dos identidades distintas no elige: pide revisión", async () => {
    const a = await repo.crearIdentidadCanonica("Ana");
    const b = await repo.crearIdentidadCanonica("Ana bis");
    await repo.vincularMecanismo(a.vtIdentityId, { ...google(), subject: "auth0|uno" });
    await repo.vincularMecanismo(b.vtIdentityId, { ...google(), subject: "samlp|dos" });

    const resultado = await resolverIdentidad(repo, google(), { permitirAprovisionamiento: false });
    expect(resultado).toEqual({ tipo: "requiere_revision", motivo: "correo_en_conflicto" });
  });

  it("sin aprovisionamiento, una cuenta desconocida NO crea identidad", async () => {
    const resultado = await resolverIdentidad(repo, google(), { permitirAprovisionamiento: false });
    expect(resultado).toEqual({ tipo: "sin_identidad" });
    expect(await repo.buscarPorSubject("auth0", google().subject)).toBeNull();
  });

  it("con aprovisionamiento explícito, el primer acceso crea identidad y mecanismo", async () => {
    const resultado = await resolverIdentidad(repo, google(), { permitirAprovisionamiento: true });
    expect(resultado.tipo).toBe("resuelta");
    expect(await repo.buscarPorSubject("auth0", google().subject)).not.toBeNull();
  });

  it("nunca crea un segundo mecanismo con el mismo (provider, subject)", async () => {
    await resolverIdentidad(repo, google(), { permitirAprovisionamiento: true });
    const segunda = await resolverIdentidad(repo, google(), { permitirAprovisionamiento: true });
    expect(segunda.tipo).toBe("resuelta");
    expect(await repo.buscarPorCorreoVerificado("ana@universidad.cl")).toHaveLength(1);
  });
});

// ------------------------------------------------------------- flujo completo

describe("CODE-05 · flujo /auth/login → /auth/callback", () => {
  let sesiones: InMemorySessionStore;
  let transacciones: InMemoryLoginTransactionStore;
  let identidades: InMemoryIdentityRepository;
  let servicio: AuthService;
  let tokenEmitido: string;

  function construir(config: Partial<OidcConfig> = {}) {
    sesiones = new InMemorySessionStore();
    transacciones = new InMemoryLoginTransactionStore();
    identidades = new InMemoryIdentityRepository();
    servicio = new AuthService({
      config: { ...CONFIG, ...config },
      sesiones,
      transacciones,
      identidades,
      claves,
      canjear: async () => ({ id_token: tokenEmitido }),
    });
  }

  beforeEach(() => {
    vaciarAuthEvents();
    tokenEmitido = firmarToken(claimsValidas());
    construir();
  });

  function leerState(url: string): string {
    return new URL(url).searchParams.get("state")!;
  }

  it("la URL de autorización lleva PKCE S256 y la conexión de Google", async () => {
    const url = new URL(await servicio.iniciarLogin({ conGoogle: true }));
    expect(url.host).toBe("vt-test.us.auth0.com");
    expect(url.pathname).toBe("/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("connection")).toBe("google-oauth2");
    expect(url.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(url.searchParams.get("redirect_uri")).toBe(CONFIG.redirectUri);
    // Sin offline_access: el BFF no custodia refresh tokens.
    expect(url.searchParams.get("scope")).not.toContain("offline_access");
    expect(url.searchParams.get("state")).toBeTruthy();
    expect(url.searchParams.get("nonce")).toBeTruthy();
  });

  it("sin la conexión, el login va al Universal Login del tenant", async () => {
    const url = new URL(await servicio.iniciarLogin({ conGoogle: false }));
    expect(url.searchParams.get("connection")).toBeNull();
  });

  it("un login correcto abre sesión SIN contexto activo", async () => {
    const { vtIdentityId } = await identidades.crearIdentidadCanonica("Ana Rojas");
    await identidades.vincularMecanismo(vtIdentityId, {
      provider: "auth0",
      subject: "google-oauth2|117482930",
      connection: "google-oauth2",
      email: "ana@universidad.cl",
      emailVerified: true,
      displayName: "Ana Rojas",
    });

    const url = await servicio.iniciarLogin({ conGoogle: true });
    const nonce = new URL(url).searchParams.get("nonce")!;
    tokenEmitido = firmarToken(claimsValidas({ nonce }));

    const resultado = await servicio.completarCallback({ code: "codigo", state: leerState(url) });
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.sesion.identityId).toBe(vtIdentityId);
    // El contexto lo elige la persona; el login no lo otorga (ADR-026).
    expect(resultado.sesion.membershipId).toBeNull();
    expect(resultado.sesion.organizationId).toBeNull();
    expect(await sesiones.obtener(resultado.sesion.sid)).not.toBeNull();
  });

  it("reproducir el mismo callback una segunda vez falla", async () => {
    const url = await servicio.iniciarLogin({ conGoogle: true });
    const nonce = new URL(url).searchParams.get("nonce")!;
    tokenEmitido = firmarToken(claimsValidas({ nonce }));
    const state = leerState(url);

    await servicio.completarCallback({ code: "codigo", state });
    const repetido = await servicio.completarCallback({ code: "codigo", state });
    expect(repetido.ok).toBe(false);
    if (repetido.ok) return;
    expect(repetido.codigo).toBe("VT_AUTH_STATE_INVALID");
  });

  it("un state que nadie emitió no abre sesión", async () => {
    const resultado = await servicio.completarCallback({ code: "codigo", state: crearState() });
    expect(resultado.ok).toBe(false);
  });

  it("un ID token con nonce de otra transacción no abre sesión", async () => {
    const url = await servicio.iniciarLogin({ conGoogle: true });
    tokenEmitido = firmarToken(claimsValidas({ nonce: "nonce-de-otra-ventana" }));
    const resultado = await servicio.completarCallback({ code: "codigo", state: leerState(url) });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.codigo).toBe("VT_AUTH_FAILED");
  });

  it("si el proveedor vuelve con error, no se abre sesión y el mensaje dice qué hacer", async () => {
    const url = await servicio.iniciarLogin({ conGoogle: true });
    const resultado = await servicio.completarCallback({
      state: leerState(url),
      error: "access_denied",
    });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(MENSAJE_DE_FALLO[resultado.codigo]).toMatch(/inténtalo otra vez/);
  });

  it("una cuenta sin membresía recibe un mensaje propio, no un fallo genérico", async () => {
    const url = await servicio.iniciarLogin({ conGoogle: true });
    const nonce = new URL(url).searchParams.get("nonce")!;
    tokenEmitido = firmarToken(claimsValidas({ nonce }));
    const resultado = await servicio.completarCallback({ code: "codigo", state: leerState(url) });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.codigo).toBe("VT_AUTH_NO_MEMBERSHIP");
    expect(MENSAJE_DE_FALLO[resultado.codigo]).toMatch(/organización/);
  });

  it("ningún mensaje de error nombra el proveedor ni expone detalle técnico", () => {
    for (const mensaje of Object.values(MENSAJE_DE_FALLO)) {
      expect(mensaje.toLowerCase()).not.toContain("auth0");
      expect(mensaje.toLowerCase()).not.toContain("oidc");
      expect(mensaje.toLowerCase()).not.toContain("token");
      expect(mensaje).toMatch(/[a-z]/);
    }
  });

  /*
   * L-196 (decisión del dueño, 07-10-2026): ningún rol de organización da
   * membresías ni resuelve vinculaciones; sólo la administración de la
   * plataforma. Estos dos mensajes mandaban a quien administraba la institución
   * (N4 del CONTRA de #337). Su espejo en la web está en
   * `apps/web/src/app/auth/callback/page.tsx` y `app/login/motivos.ts`.
   */
  it("a quien le falta la membresía o la vinculación se le manda a la administración de la plataforma (L-196)", () => {
    for (const codigo of ["VT_AUTH_NO_MEMBERSHIP", "VT_AUTH_LINK_PENDING"] as const) {
      expect(MENSAJE_DE_FALLO[codigo], codigo).toContain("quien administra la plataforma");
    }
    for (const [codigo, mensaje] of Object.entries(MENSAJE_DE_FALLO)) {
      expect(mensaje, codigo).not.toMatch(/administra tu instituci[oó]n|gestor de tu organizaci[oó]n/i);
    }
  });
});

// ------------------------------------------------------------------ privacidad

describe("CODE-05 · auth_event no lleva PII (data/privacidad.md §2)", () => {
  it("un login completo no deja correo, sub ni token en la bitácora", async () => {
    vaciarAuthEvents();
    const sesiones = new InMemorySessionStore();
    const transacciones = new InMemoryLoginTransactionStore();
    const identidades = new InMemoryIdentityRepository();
    const { vtIdentityId } = await identidades.crearIdentidadCanonica("Ana Rojas");
    await identidades.vincularMecanismo(vtIdentityId, {
      provider: "auth0",
      subject: "google-oauth2|117482930",
      connection: "google-oauth2",
      email: "ana@universidad.cl",
      emailVerified: true,
      displayName: "Ana Rojas",
    });

    let token = "";
    const servicio = new AuthService({
      config: CONFIG,
      sesiones,
      transacciones,
      identidades,
      claves,
      canjear: async () => ({ id_token: token }),
    });

    const url = await servicio.iniciarLogin({ conGoogle: true });
    const nonce = new URL(url).searchParams.get("nonce")!;
    token = firmarToken(claimsValidas({ nonce }));
    await servicio.completarCallback({
      code: "codigo",
      state: new URL(url).searchParams.get("state")!,
    });

    const bitacora = JSON.stringify(leerAuthEvents());
    expect(bitacora).not.toContain("@");
    expect(bitacora).not.toContain("117482930");
    expect(bitacora).not.toContain("eyJ");
    expect(bitacora).not.toContain("Ana");
    expect(bitacora).toContain("LoginSucceeded");
    expect(bitacora).toContain(vtIdentityId);
  });
});

// ---------------------------------------------------------- cookies y destinos

describe("CODE-05 · cookie de sesión y destinos de retorno", () => {
  it("la cookie es HttpOnly, SameSite=Lax y Secure en producción", () => {
    const cookie = cookieDeSesion("a".repeat(64), { secure: true, maxAgeSeconds: 43200 });
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("Max-Age=43200");
  });

  it("fuera de producción no lleva Secure, para que http://localhost funcione", () => {
    expect(cookieDeSesion("a".repeat(64), { secure: false, maxAgeSeconds: 60 })).not.toContain("Secure");
  });

  it("el borrado caduca la cookie en el acto", () => {
    expect(cookieBorrada({ secure: true })).toContain("Max-Age=0");
  });

  it("lee el sid de una cabecera con varias cookies", () => {
    expect(leerSid("otra=1; vt_sid=abc123def; tercera=2")).toBe("abc123def");
    expect(leerSid("no_hay=1")).toBeNull();
    expect(leerSid(undefined)).toBeNull();
  });

  it("el redirect_to sólo admite rutas internas", () => {
    expect(rutaInternaSegura("/necesidades", "/")).toBe("/necesidades");
    expect(rutaInternaSegura("//evil.com", "/")).toBe("/");
    expect(rutaInternaSegura("https://evil.com", "/")).toBe("/");
    expect(rutaInternaSegura("/\\evil.com", "/")).toBe("/");
    expect(rutaInternaSegura(undefined, "/")).toBe("/");
  });

  it("el sid nunca se guarda en claro: el almacén conserva su hash", () => {
    const sid = crearSid();
    expect(hashHex(sid)).not.toBe(sid);
    expect(hashHex(sid)).toMatch(/^[a-f0-9]{64}$/);
  });
});

// ---------------------------------------------------------------- configuración

describe("CODE-05 · configuración", () => {
  it("falta una variable → el error nombra cuál, sin volcar valores", () => {
    try {
      loadOidcConfig({ AUTH0_DOMAIN: "vt.us.auth0.com" } as NodeJS.ProcessEnv);
      throw new Error("debió fallar");
    } catch (error) {
      expect(error).toBeInstanceOf(OidcConfigError);
      expect((error as OidcConfigError).missing).toEqual([
        "AUTH0_CLIENT_ID",
        "AUTH0_CLIENT_SECRET",
        "APP_BASE_URL",
      ]);
    }
  });

  it("deriva issuer y redirect_uri del dominio y del origen público", () => {
    const config = loadOidcConfig({
      AUTH0_DOMAIN: "https://vt-dev.us.auth0.com/",
      AUTH0_CLIENT_ID: "cid",
      AUTH0_CLIENT_SECRET: "secreto",
      APP_BASE_URL: "https://app.vinculaterritorio.cl/",
    } as NodeJS.ProcessEnv);

    expect(config.issuer).toBe("https://vt-dev.us.auth0.com/");
    expect(config.redirectUri).toBe("https://app.vinculaterritorio.cl/api/v1/auth/callback");
    expect(config.googleConnection).toBe("google-oauth2");
  });

  /*
   * EL APROVISIONAMIENTO AUTOMÁTICO, AFIRMADO DONDE IMPORTA — 21-09-2026.
   *
   * El caso de arriba decía «apagado salvo decisión explícita» y comprobaba
   * `allowJitProvisioning === false` con un entorno SIN `NODE_ENV`. Pasaba, pero
   * medía otra cosa: que estuviera apagado EN TODAS PARTES, que era la lectura
   * de este archivo (`=== "true"`) y no la del camino vivo del ingreso.
   *
   * Las dos lecturas se unificaron en `auth/jit.ts`, y la asimetría es
   * deliberada: apagado en producción --abrir la puerta a cualquier token válido
   * es una decisión que alguien toma a propósito-- y encendido fuera, porque
   * desarrollo y las suites necesitan entrar. Apagarlo en todas partes rompería
   * el ingreso de la suite de navegador sin que este archivo se enterara.
   *
   * Ahora se declara `NODE_ENV` y se afirman las dos, que es MÁS estricto que lo
   * de antes: el caso de producción no se ejercitaba.
   */
  it("el aprovisionamiento automático: apagado en producción, encendido fuera", () => {
    const con = (extra: Record<string, string>) =>
      loadOidcConfig({
        AUTH0_DOMAIN: "vt-dev.us.auth0.com",
        AUTH0_CLIENT_ID: "cid",
        AUTH0_CLIENT_SECRET: "secreto",
        APP_BASE_URL: "https://app.vinculaterritorio.cl",
        ...extra,
      } as NodeJS.ProcessEnv);

    expect(con({ NODE_ENV: "production" }).allowJitProvisioning).toBe(false);
    expect(con({ NODE_ENV: "development" }).allowJitProvisioning).toBe(true);

    // Y la decisión explícita manda sobre el entorno, en los dos sentidos.
    expect(
      con({ NODE_ENV: "production", AUTH_ALLOW_JIT_PROVISIONING: "true" }).allowJitProvisioning,
    ).toBe(true);
    expect(
      con({ NODE_ENV: "development", AUTH_ALLOW_JIT_PROVISIONING: "false" }).allowJitProvisioning,
    ).toBe(false);
  });
});
