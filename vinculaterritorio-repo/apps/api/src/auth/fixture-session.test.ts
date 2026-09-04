/**
 * La sesión de fixture tiene que ser legible por el camino que autentica.
 *
 * Hasta el 04-09-2026 no lo era, y costó 67 tests en rojo con una sola causa:
 * `registerFixture` sembraba la tabla `session` mientras
 * `RequestContextMiddleware` lee `vt_session` a través de `sessionStore`. Cada
 * petición autenticada de las ocho suites end-to-end respondía 401, y el
 * síntoma no señalaba a la causa: los tests parecían medir límites de campo o
 * aislamiento de tenant, y lo que fallaba era el fixture.
 *
 * Lo que se prueba aquí NO es que la fila se escriba. Es que la escriba donde
 * el middleware la busca, que es lo único que hace útil a un fixture. Por eso
 * el aserto va contra `sessionStore.obtener`, el mismo método que corre en
 * producción, y no contra un SELECT escrito para la ocasión.
 *
 * Guarda de deriva: `vt_session` guarda el sid HASHEADO. Si el hash de
 * packages/auth y el de apps/api/src/auth/pkce dejan de coincidir, este
 * round-trip se rompe aunque las dos mitades sigan compilando.
 *
 * La limpieza revoca, no borra: `vt_app_runtime` no tiene DELETE sobre
 * `vt_session` y eso es deliberado —una sesión es evidencia, se revoca—. Un
 * test que necesitara borrarla estaría pidiendo un permiso que la aplicación
 * no debe tener.
 */
import "reflect-metadata";
import { describe, it, expect, afterAll } from "vitest";
import { SessionService, getPool, closePool } from "@vt/auth";
import { sessionStore } from "./session.store";
import { hashHex } from "./pkce";
import { ORG_UBB, MEMBERSHIP_CARLA_UBB, CARLA_VT_IDENTITY } from "../mocks/mock-corpus";

/** Sids únicos por corrida: sin DELETE, las filas de corridas previas quedan. */
const MARCA = Date.now().toString(16).padStart(12, "0").slice(-12);
const sid = (n: string) => `5f000000-0000-4000-8000-${MARCA.slice(0, 8)}${n}`;

const SID_LEIBLE = sid("f001");
const SID_TABLA = sid("f002");
const SID_UPSERT = sid("f003");
const SID_SIN_CONTEXTO = sid("f004");
const TODOS = [SID_LEIBLE, SID_TABLA, SID_UPSERT, SID_SIN_CONTEXTO];

const CONTEXTO = {
  identityId: CARLA_VT_IDENTITY,
  organizationId: ORG_UBB,
  membershipId: MEMBERSHIP_CARLA_UBB,
};

const sessionService = new SessionService();

afterAll(async () => {
  await getPool().query(
    `UPDATE vt_session SET revoked_at = now(), revoked_reason = 'fin de prueba'
      WHERE sid_hash = ANY($1::text[])`,
    [TODOS.map(hashHex)],
  );
  await closePool();
});

describe("fixture de sesión ↔ camino de autenticación", () => {
  it("una sesión registrada por el fixture la encuentra sessionStore", async () => {
    await sessionService.registerFixture(SID_LEIBLE, CONTEXTO);

    const sesion = await sessionStore.obtener(SID_LEIBLE);

    expect(sesion, "el middleware no encontró la sesión del fixture").not.toBeNull();
    expect(sesion!.identityId).toBe(CARLA_VT_IDENTITY);
    expect(sesion!.organizationId).toBe(ORG_UBB);
  });

  it("la fila vive en vt_session, no en la tabla session", async () => {
    await sessionService.registerFixture(SID_TABLA, CONTEXTO);

    const enVtSession = await getPool().query("SELECT 1 FROM vt_session WHERE sid_hash = $1", [
      hashHex(SID_TABLA),
    ]);
    const enSession = await getPool().query("SELECT 1 FROM session WHERE sid = $1", [SID_TABLA]);

    expect(enVtSession.rowCount, "no escribió en vt_session").toBe(1);
    expect(enSession.rowCount, "siguió escribiendo en la tabla session").toBe(0);
  });

  it("registrar dos veces el mismo sid actualiza la fila en vez de duplicarla", async () => {
    await sessionService.registerFixture(SID_UPSERT, CONTEXTO);
    await sessionService.registerFixture(SID_UPSERT, CONTEXTO);

    const filas = await getPool().query(
      "SELECT count(*)::int AS n FROM vt_session WHERE sid_hash = $1",
      [hashHex(SID_UPSERT)],
    );

    expect(filas.rows[0].n).toBe(1);
    expect(await sessionStore.obtener(SID_UPSERT)).not.toBeNull();
  });

  it("un fixture sin contexto se encuentra igual, con la organización en null", async () => {
    await sessionService.registerFixture(SID_SIN_CONTEXTO, { identityId: CARLA_VT_IDENTITY });

    const sesion = await sessionStore.obtener(SID_SIN_CONTEXTO);

    expect(sesion).not.toBeNull();
    expect(sesion!.organizationId).toBeNull();
  });
});
