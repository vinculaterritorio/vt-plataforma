/**
 * `POST /test/session` — la puerta trasera de acuñación, probada POR LOS DOS LADOS.
 *
 * El dueño decidió el 07-09-2026 conservar esta ruta, que llegó con el merge de
 * `origin/main`, pero endurecida. Tal como llegaba, su única puerta era
 * `NODE_ENV !== "production"`: en desarrollo y en la suite, cualquiera que
 * alcanzara el puerto podía acuñar una sesión de una identidad del corpus.
 *
 * El endurecimiento tiene dos mitades y las dos se comprueban aquí, porque una
 * mitad probada por un solo lado puede estar rota y se ve igual:
 *
 *   1. SIN `VT_TEST_SESSION_SECRET` la ruta NO EXISTE — 404, no 403. Un 403
 *      confirma que la puerta está ahí y que sólo falta la llave.
 *   2. CON la variable, hay que presentar `x-vt-test-secret`. Sin ella, o con
 *      otra, 403.
 *
 * El módulo se vuelve a importar en cada caso a propósito: el array
 * `controllers` de `@Module` se evalúa UNA vez, al importar, así que cambiar la
 * variable de entorno sin `resetModules` no cambiaría nada y los tres casos
 * pasarían midiendo el mismo montaje. Es exactamente el error que este archivo
 * existe para no cometer.
 */
import "reflect-metadata";
import { describe, it, expect, afterEach, vi } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { closePool } from "@vt/auth";
import { escucharEnLoopback } from "./pruebas/escuchar";

const SECRETO = "secreto-de-la-suite-0123456789";

let app: INestApplication | undefined;

/** Levanta la aplicación con el entorno dado, reimportando el módulo. */
async function levantar(secreto: string | undefined): Promise<string> {
  if (secreto === undefined) delete process.env.VT_TEST_SESSION_SECRET;
  else process.env.VT_TEST_SESSION_SECRET = secreto;

  vi.resetModules();
  const { AppModule } = await import("./app.module");
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.setGlobalPrefix("api/v1");
  await app.init();
  await escucharEnLoopback(app);
  return `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
}

const acunar = (base: string, cabeceras: Record<string, string> = {}) =>
  fetch(`${base}/api/v1/test/session`, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: JSON.stringify({ identityId: "no-existe-a-proposito", displayName: "Nadie" }),
  });

afterEach(async () => {
  await app?.close();
  app = undefined;
  await closePool();
});

describe("acuñación de sesiones de prueba", () => {
  it("SIN el secreto configurado, la ruta no existe: 404", async () => {
    const base = await levantar(undefined);
    const r = await acunar(base, { "x-vt-test-secret": SECRETO });
    expect(r.status).toBe(404);
  });

  it("CON el secreto configurado pero sin presentarlo: 403", async () => {
    const base = await levantar(SECRETO);
    const r = await acunar(base);
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ error: { code: "VT_AUTH_FORBIDDEN" } });
  });

  it("CON el secreto configurado y otro distinto de la MISMA longitud: 403", async () => {
    const base = await levantar(SECRETO);
    const otro = "X".repeat(SECRETO.length);
    expect(otro).toHaveLength(SECRETO.length); // que la comparación no gane por longitud
    const r = await acunar(base, { "x-vt-test-secret": otro });
    expect(r.status).toBe(403);
  });

  it("CON el secreto correcto la ruta responde de verdad (404 de la identidad, no 403)", async () => {
    const base = await levantar(SECRETO);
    const r = await acunar(base, { "x-vt-test-secret": SECRETO });
    /*
     * 404 y no 403: la llave se aceptó y el handler llegó a consultar
     * `authentication_identity`, donde `no-existe-a-proposito` no está. Es la
     * forma de comprobar que la puerta ABRE sin dejar una sesión acuñada de
     * verdad en la base — que es lo que este archivo no quiere hacer.
     */
    expect(r.status).toBe(404);
    expect(await r.text()).toContain("no-existe-a-proposito");
  });
});
