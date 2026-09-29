/**
 * #278 — las tres líneas de log de `auth.controller.ts` que #275 dejó en
 * `codigoDeError`, cada una con su prueba propia.
 *
 * #275 cambió `error.message` por el código en tres `catch` del ingreso, sin
 * prueba que los fijara:
 *
 *  H2 · `login`: «Falló el inicio del ingreso». El mensaje puede reflejar el
 *       `login_hint`, que con Google suele ser un correo.
 *  H3 · `callback`, canje o verificación del token OIDC. El mensaje puede traer
 *       el `error_description` del proveedor o valores de los claims.
 *  H4 · `callback`, el `catch` exterior («Error inesperado en el callback»).
 *       Aquí llegan los errores de provisionar la identidad y de crear la
 *       sesión, cuyas consultas llevan el correo de los claims.
 *
 * Se recorre el camino REAL —API de Nest entera, mock OIDC, PostgreSQL—, y se
 * fuerza el fallo en el colaborador que cada `catch` envuelve, sobre la
 * instancia que el contenedor inyectó: `buildAuthorizeUrl` (H2),
 * `exchangeCodeForToken` (H3) y `createSession` (H4, con un código que NO es de
 * infraestructura para que no lo recoja el `catch` interior y suba al exterior).
 * El error lleva un correo en el mensaje A PROPÓSITO: sin él, «el log no lleva
 * el correo» no podría fallar nunca.
 *
 * MUTACIÓN DE CONTROL, una por sitio (hecha a mano al escribir la prueba):
 * volver a `error.message`/`err.message` en cada una de las tres líneas tumba
 * su prueba, y sólo la suya, en «el log lleva el correo».
 */
import "reflect-metadata";
import { escucharEnLoopback, HOST_DE_PRUEBA } from "../../pruebas/escuchar";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { OAuthService, SessionService, closePool } from "@vt/auth";
import { AppModule } from "../../app.module";
import { startOIDCMockServer } from "./oidc-mock.server";
import { MARIA_SUB } from "../../mocks/mock-corpus";

const CORREO = "persona.prueba278@correo.cl";

/** Un error con el correo en el mensaje y un código con forma de código. */
function errorConCorreo(codigo: string): Error {
  return Object.assign(new Error(`prueba 278: fallo para ${CORREO}`), { code: codigo });
}

describe("#278: los tres catch del ingreso (H2–H4) registran el código, no el mensaje", () => {
  let app: INestApplication;
  let baseUrl: string;
  let oidc: ReturnType<typeof startOIDCMockServer>;
  let oauth: OAuthService;
  let sesiones: SessionService;
  const envBackup: Record<string, string | undefined> = {};

  const login = () =>
    fetch(`${baseUrl}/api/v1/auth/login?login_hint=${encodeURIComponent(MARIA_SUB)}`, {
      redirect: "manual",
    });

  /** Un ingreso entero de María por el mock OIDC; devuelve la respuesta del callback. */
  async function ingresar(): Promise<Response> {
    const l = await login();
    const autorizar = l.headers.get("location")!;
    const respuesta = await fetch(autorizar, { redirect: "manual" });
    return fetch(respuesta.headers.get("location")!, { redirect: "manual" });
  }

  /** Corre `accion` con console.error interceptado; devuelve respuesta y log. */
  async function escuchando(accion: () => Promise<Response>): Promise<{ respuesta: Response; log: string }> {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const respuesta = await accion();
      const log = consola.mock.calls
        .map((c) => c.map((a) => (a instanceof Error ? `${a.message} ${a.stack}` : String(a))).join(" "))
        .join("\n");
      return { respuesta, log };
    } finally {
      consola.mockRestore();
    }
  }

  const motivo = (r: Response) => new URL(r.headers.get("location")!).searchParams.get("reason");

  const sinMensaje = (log: string, linea: string, codigo: string) => {
    expect(log, `no se escribió «${linea}»: la prueba no ejerció ese catch`).toContain(linea);
    expect(log, "el log lleva el correo").not.toContain(CORREO);
    expect(log, "el log lleva el mensaje del error").not.toContain("prueba 278");
    expect(log, "el log no lleva el código").toContain(codigo);
  };

  beforeAll(async () => {
    for (const k of ["AUTH0_DOMAIN", "OIDC_REDIRECT_URI", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET"]) {
      envBackup[k] = process.env[k];
    }
    oidc = startOIDCMockServer(0, HOST_DE_PRUEBA);
    if (!oidc.listening) {
      await new Promise<void>((resolve, reject) => {
        oidc.once("listening", () => resolve());
        oidc.once("error", reject);
      });
    }
    process.env.AUTH0_DOMAIN = `http://127.0.0.1:${(oidc.address() as AddressInfo).port}`;
    process.env.AUTH0_CLIENT_ID = "vt-local-dev";
    process.env.AUTH0_CLIENT_SECRET = "vt-local-dev-secret";

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);
    process.env.OIDC_REDIRECT_URI = `${baseUrl}/api/v1/auth/callback`;
    // Las instancias que el controlador recibió, no unas nuevas.
    oauth = app.get(OAuthService, { strict: false });
    sesiones = app.get(SessionService, { strict: false });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    try {
      await app?.close();
      if (oidc) await new Promise<void>((resolve) => oidc.close(() => resolve()));
      await closePool();
    } finally {
      for (const [k, v] of Object.entries(envBackup)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("el ingreso completo funciona sin fallos forzados (si no, los tres de abajo no prueban nada)", async () => {
    const r = await ingresar();
    expect(r.status).toBe(302);
    expect(motivo(r)).toBeNull();
    expect(r.headers.get("set-cookie") ?? "").toMatch(/vt_sid=[^;]/);
  });

  it("H2 · login: el log lleva el código, no el correo ni el mensaje", async () => {
    const espia = vi.spyOn(oauth, "buildAuthorizeUrl").mockRejectedValueOnce(errorConCorreo("VT_PRUEBA_H2"));
    try {
      const { respuesta, log } = await escuchando(login);
      expect(espia).toHaveBeenCalledTimes(1);
      expect(respuesta.status).toBe(302);
      expect(motivo(respuesta)).toBe("VT_AUTH_ERROR_INESPERADO");
      sinMensaje(log, "Falló el inicio del ingreso", "VT_PRUEBA_H2");
    } finally {
      espia.mockRestore();
    }
  });

  it("H3 · canje del token OIDC: el log lleva el código, no el correo ni el mensaje", async () => {
    const espia = vi
      .spyOn(oauth, "exchangeCodeForToken")
      .mockRejectedValueOnce(errorConCorreo("VT_PRUEBA_H3"));
    try {
      const { respuesta, log } = await escuchando(ingresar);
      expect(espia).toHaveBeenCalledTimes(1);
      expect(respuesta.status).toBe(302);
      expect(motivo(respuesta)).toBe("VT_AUTH_FAILED");
      sinMensaje(log, "Falló el canje o la verificación del token OIDC", "VT_PRUEBA_H3");
    } finally {
      espia.mockRestore();
    }
  });

  it("H4 · catch exterior del callback: el log lleva el código, no el correo ni el mensaje", async () => {
    // 23514 no es de infraestructura: el catch interior lo relanza y llega al exterior.
    const espia = vi.spyOn(sesiones, "createSession").mockRejectedValueOnce(errorConCorreo("23514"));
    try {
      const { respuesta, log } = await escuchando(ingresar);
      expect(espia).toHaveBeenCalledTimes(1);
      expect(respuesta.status).toBe(302);
      expect(motivo(respuesta)).toBe("VT_AUTH_ERROR_INESPERADO");
      sinMensaje(log, "Error inesperado en el callback", "23514");
    } finally {
      espia.mockRestore();
    }
  });
});
