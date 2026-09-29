/**
 * El ingreso sobrevive a OTRA INSTANCIA — bloqueo P-25.
 *
 * ───────────────────────────────────────────────────────────── QUÉ SE PROBABA
 *
 * `pkceInFlight` es un `Map` de ESTE proceso. Con un balanceador delante, el
 * callback puede caer en la instancia que NO atendió el login, y ahí el mapa está
 * vacío. Hasta hoy sólo quedaba la cookie de contingencia: si el navegador la
 * bloquea, la pierde o el dominio del callback no la recibe, el ingreso fallaba
 * sin motivo visible. Eso es lo que impedía correr más de una instancia.
 *
 * La prueba SIMULA la otra instancia de la única forma honesta que hay en un solo
 * proceso: vaciando el mapa entre el login y el callback, y sin mandar la cookie.
 * Si el ingreso sigue funcionando, es porque la transacción viajó por la BASE.
 *
 * Y por el otro lado: si además se borra la fila de la base, el ingreso TIENE que
 * fallar. Sin esa mitad, esta prueba pasaría igual con un `Map` global y no
 * estaría probando nada.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { getPool, closePool } from "@vt/auth";
import { AppModule } from "../../app.module";
import { startOIDCMockServer } from "./oidc-mock.server";
import { MARIA_SUB } from "../../mocks/mock-corpus";
import { vaciarPkceEnVuelo } from "./auth.controller";
import { HOST_DE_PRUEBA, escucharEnLoopback } from "../../pruebas/escuchar";

describe("el ingreso sobrevive a otra instancia (P-25)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let oidc: ReturnType<typeof startOIDCMockServer>;
  const envBackup: Record<string, string | undefined> = {};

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
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    process.env.OIDC_REDIRECT_URI = `${baseUrl}/api/v1/auth/callback`;
  });

  afterAll(async () => {
    await app.close();
    await new Promise<void>((resolve) => oidc.close(() => resolve()));
    await closePool();
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  /** Pide el login y devuelve la URL del callback que el proveedor produce. */
  async function hastaElCallback(): Promise<{ callback: string; state: string }> {
    const login = await fetch(
      `${baseUrl}/api/v1/auth/login?login_hint=${encodeURIComponent(MARIA_SUB)}`,
      { redirect: "manual" },
    );
    const autorizar = login.headers.get("location")!;
    const state = new URL(autorizar).searchParams.get("state")!;
    const respuesta = await fetch(autorizar, { redirect: "manual" });
    return { callback: respuesta.headers.get("location")!, state };
  }

  it("la petición de autorización lleva un nonce", async () => {
    const login = await fetch(`${baseUrl}/api/v1/auth/login`, { redirect: "manual" });
    const url = new URL(login.headers.get("location")!);
    const nonce = url.searchParams.get("nonce");
    expect(nonce, "sin nonce, un id_token de otra parte no se distingue del nuestro").toBeTruthy();
    // Y lo que queda guardado es su HASH, no el nonce.
    const { rows } = await getPool().query(
      `SELECT count(*)::int AS n FROM auth_transaction WHERE nonce_hash = $1`,
      [createHash("sha256").update(nonce!).digest("hex")],
    );
    expect((rows[0] as { n: number }).n).toBe(1);
  });

  it("con el mapa del proceso VACÍO y sin cookie, el ingreso funciona igual", async () => {
    const { callback } = await hastaElCallback();

    // Aquí está la otra instancia: este proceso ya no sabe nada de ese login.
    vaciarPkceEnVuelo();

    const respuesta = await fetch(callback, { redirect: "manual" }); // sin cookie
    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("location")).not.toContain("reason=");
    expect(respuesta.headers.get("set-cookie") ?? "").toMatch(/vt_sid=/);
  });

  it("y si TAMPOCO está en la base, falla: la prueba de arriba mide la base", async () => {
    const { callback, state } = await hastaElCallback();
    vaciarPkceEnVuelo();
    await getPool().query(`DELETE FROM auth_transaction WHERE state_hash = $1`, [
      createHash("sha256").update(state).digest("hex"),
    ]);

    const respuesta = await fetch(callback, { redirect: "manual" });
    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("location")).toContain("reason=VT_AUTH_STATE_INVALID");
  });

  it("un callback repetido no se canjea dos veces, venga de donde venga", async () => {
    const { callback } = await hastaElCallback();
    vaciarPkceEnVuelo(); // que el primero se sirva DE LA BASE
    const primero = await fetch(callback, { redirect: "manual" });
    expect(primero.headers.get("set-cookie") ?? "").toMatch(/vt_sid=/);

    const repetido = await fetch(callback, { redirect: "manual" });
    expect(repetido.headers.get("location")).toContain("reason=");
    expect(repetido.headers.get("set-cookie") ?? "").not.toMatch(/vt_sid=[^;]/);
  });

  /*
   * ───────────────────────── EL NONCE, POR EL LADO QUE DEBE FALLAR (18-09-2026)
 *
 * Que el login MANDE un nonce no prueba que alguien lo comprueba. Esto firma un
 * id_token perfectamente válido —misma clave del mock, mismo emisor, misma
 * audiencia, `sub` real— con un nonce que NO es el de la petición, y exige que
 * `verifyIdToken` lo rechace. Sin esta mitad, el campo `nonce` sería adorno.
 */
  describe("el nonce ata el id_token a SU petición", () => {
  it("un id_token válido con otro nonce se rechaza", async () => {
    const { OAuthService } = await import("@vt/auth");
    const jwt = (await import("jsonwebtoken")).default;
    const { MOCK_PRIVATE_KEY, MOCK_KID } = await import("./oidc-mock.server");

    const dominio = process.env.AUTH0_DOMAIN!;
    const servicio = new OAuthService(
      dominio,
      "vt-local-dev",
      "vt-local-dev-secret",
      process.env.OIDC_REDIRECT_URI!,
    );
    const ahora = Math.floor(Date.now() / 1000);
    const token = jwt.sign(
      {
        sub: MARIA_SUB,
        email: "maria@example.cl",
        name: "María",
        email_verified: true,
        aud: "vt-local-dev",
        iss: dominio,
        iat: ahora,
        exp: ahora + 3600,
        nonce: "el-nonce-de-otro",
      },
      MOCK_PRIVATE_KEY,
      { algorithm: "RS256", keyid: MOCK_KID },
    );

    // Con el hash del nonce que SÍ pedimos: no cuadra y se rechaza.
    const esperado = createHash("sha256").update("el-nonce-nuestro").digest("hex");
    await expect(servicio.verifyIdToken(token, { nonceHashEsperado: esperado })).rejects.toThrow(
      /nonce/i,
    );

    // Y el mismo token, con SU hash, se acepta: lo que falla es la atadura, no el token.
    const suyo = createHash("sha256").update("el-nonce-de-otro").digest("hex");
    const decodificado = await servicio.verifyIdToken(token, { nonceHashEsperado: suyo });
    expect(decodificado.sub).toBe(MARIA_SUB);
  });
});
});
