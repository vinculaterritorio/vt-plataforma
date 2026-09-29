/**
 * La capacidad de plataforma (C-16) se resuelve en CADA petición contra la tabla,
 * no se hereda de la sesión.
 *
 * `RequestContextMiddleware` nunca consultaba `platform_admin`, así que
 * `ctx.platformAdmin` era siempre undefined: `PolicyGuard` (`:125`, `:147`)
 * respondía 403 a un administrador de plataforma en todo, y `GET /session` no
 * emitía el campo que ocho pantallas del frontend leen. El cableado existía y lo
 * perdió el merge a1c9263 —`git show e2e806d:…request-context.middleware.ts:59`
 * tenía la línea— junto con otras tres cosas del mismo merge.
 *
 * Por qué POR PETICIÓN y no cacheado en la sesión: `SESSION_ABSOLUTE_TTL_SECONDS`
 * son 12 h y la aplicación no tiene ruta de revocación. Cachearlo dejaría hasta
 * medio día de capacidad viva después de quitar el permiso, y para cortarla habría
 * que entrar a la base a mano. El coste medido de resolverlo por petición es una
 * consulta por índice único sobre una tabla de una fila.
 *
 * Los dos lados de cada control, porque uno probado por un solo lado puede estar
 * roto y verse igual.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_ADMIN = "5f000000-0000-4000-8000-00000000b001";
const SID_LLANO = "5f000000-0000-4000-8000-00000000b002";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("C-16: la capacidad de plataforma se resuelve por petición", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;

  const pedir = (ruta: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${sid}` } });

  const conceder = () =>
    migrador.query(
      `INSERT INTO platform_admin (vt_identity_id) VALUES ($1)
       ON CONFLICT (vt_identity_id) DO NOTHING`,
      [MARIA_VT_IDENTITY],
    );
  // Borra la tabla entera, y puede porque el fichero la tiene AISLADA: el
  // ayudante guardo lo que hubiera y lo repone en afterAll. Sin ese
  // aislamiento esto revocaba la capacidad de quien la tuviera en la base de
  // desarrollo, sin candado y sin reponer nada (#149).
  const revocar = () => migrador.query(`DELETE FROM platform_admin`);
  /** Repone `platform_admin` y suelta el candado; se llama en afterAll. */
  let restaurarAdmins: () => Promise<void>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_ADMIN, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_LLANO, { identityId: RODRIGO_VT_IDENTITY });

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    // Aisla la tabla: guarda lo que hubiera, la deja vacia para que `conceder()`
    // y `revocar()` manden dentro del fichero, y devuelve como reponerla.
    restaurarAdmins = await aislarPlatformAdmin(migrador, []);
  });

  afterAll(async () => {
    await restaurarAdmins();
    await migrador.query(`UPDATE person SET deactivated_at = NULL`);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("con la fila en platform_admin, el endpoint de plataforma responde 200", async () => {
    await conceder();
    const res = await pedir("/admin/organizations", SID_ADMIN);
    expect(res.status).toBe(200);
  });

  it("sin la fila, el MISMO endpoint responde 403 y no filtra quién eres", async () => {
    await revocar();
    const res = await pedir("/admin/organizations", SID_LLANO);

    expect(res.status).toBe(403);
    const cuerpo = await res.text();
    expect(JSON.parse(cuerpo).error.code).toBe("VT_AUTH_FORBIDDEN");
    // El 403 no puede contarle al que llama de quién es la sesión.
    expect(cuerpo).not.toMatch(/Rodrigo|Pérez|María|Fuentes|@/i);
  });

  it("revocar el permiso corta EN CALIENTE, con la misma cookie", async () => {
    await conceder();
    expect((await pedir("/admin/organizations", SID_ADMIN)).status).toBe(200);

    await revocar();

    // Si alguien cachea la capacidad en la sesión, esto sigue en 200 y quedan
    // hasta 12 h de poder vivo después de quitarlo.
    expect((await pedir("/admin/organizations", SID_ADMIN)).status).toBe(403);
  });

  it("GET /session emite platformAdmin sin perder lo que ya emitía", async () => {
    await conceder();
    const res = await pedir("/session", SID_ADMIN);
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as Record<string, unknown>;

    expect(cuerpo.platformAdmin).toBe(true);
    // No se sustituye el handler: el frontend avisa antes de que caduque con estos.
    expect(cuerpo.expiresAt).toBeTruthy();
    expect(cuerpo.absoluteExpiresAt).toBeTruthy();
    expect(cuerpo).toHaveProperty("activeContext");
  });

  it("sin permiso, platformAdmin es false y no undefined", async () => {
    await revocar();
    const cuerpo = (await (await pedir("/session", SID_ADMIN)).json()) as Record<string, unknown>;

    // undefined desaparece al serializar y el frontend no puede distinguirlo de
    // «el backend todavía no lo emite», que es justo el estado del que venimos.
    expect(cuerpo.platformAdmin).toBe(false);
  });

  it("el identificador con el que se consulta es el uuid canónico de vt_identity", async () => {
    await conceder();
    const cuerpo = (await (await pedir("/session", SID_ADMIN)).json()) as { identityId: string };

    // Si se consultara con el `sub` del proveedor, isPlatformAdmin devolvería false
    // en silencio (repositorio: `if (!isUuid(...)) return false`) y el síntoma sería
    // idéntico al defecto que este cambio arregla: 403 en todo, mudo.
    expect(cuerpo.identityId).toMatch(UUID_RE);
    expect(cuerpo.identityId).toBe(MARIA_VT_IDENTITY);
  });

  it("una persona deshabilitada pierde la capacidad, y al rehabilitarla vuelve", async () => {
    // Deshabilitar es la ÚNICA palanca de revocación que ofrece el panel, y no
    // hacía nada: isPlatformAdmin miraba solo platform_admin, sin cruzar con
    // person.deactivated_at. Medido: un administrador deshabilitado seguía
    // listando organizaciones y el directorio completo de personas. claim() sí
    // lo comprobaba, así que los dos caminos discrepaban.
    await conceder();
    expect((await pedir("/admin/organizations", SID_ADMIN)).status).toBe(200);

    await migrador.query(
      `UPDATE person SET deactivated_at = now() WHERE id =
         (SELECT person_id FROM vt_identity WHERE id = $1)`,
      [MARIA_VT_IDENTITY],
    );
    // 401, no 403: desde que PostgresSessionStore.obtener respeta deactivated_at,
    // deshabilitar no le quita la capacidad a la sesión — le quita la sesión. Es
    // la respuesta más fuerte de las dos y la que se quiere: una persona
    // deshabilitada no debería seguir autenticada mientras le retiran permisos.
    expect((await pedir("/admin/organizations", SID_ADMIN)).status).toBe(401);

    await migrador.query(
      `UPDATE person SET deactivated_at = NULL WHERE id =
         (SELECT person_id FROM vt_identity WHERE id = $1)`,
      [MARIA_VT_IDENTITY],
    );
    expect((await pedir("/admin/organizations", SID_ADMIN)).status).toBe(200);
  });

  it("una petición sin cookie no consulta la capacidad: 401 antes de nada", async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/organizations`);
    expect(res.status).toBe(401);
  });
});
