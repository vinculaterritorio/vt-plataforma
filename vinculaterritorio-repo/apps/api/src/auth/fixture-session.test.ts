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
    `UPDATE vt_session SET revoked_at = now(), revoked_reason = 'admin'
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

/**
 * El camino del login y el que autentica tienen que ver la misma sesión.
 *
 * No la veían. `SessionService.createSession` —lo que ejecuta el callback de
 * OAuth— escribía en la tabla `session`; `RequestContextMiddleware` autentica
 * cada petición leyendo `vt_session`. El efecto en producción no es sutil: el
 * usuario completa el login de Google, recibe la cookie, y la primera petición
 * que hace responde 401. Los nueve tests de la matriz de aceptación por rol
 * eran lo único que ejercía ese camino, y estaban excluidos del marcador.
 *
 * Por eso el aserto central no comprueba que la fila se escriba, sino que
 * `sessionStore.obtener` —el método que corre en cada petición real— encuentre
 * lo que creó el login.
 */
describe("login ↔ autenticación: una sola sesión", () => {
  const svc = new SessionService();
  const creados: string[] = [];

  afterAll(async () => {
    if (creados.length > 0) {
      await getPool().query(
        `UPDATE vt_session SET revoked_at = now(), revoked_reason = 'admin'
          WHERE sid_hash = ANY($1::text[])`,
        [creados.map(hashHex)],
      );
    }
  });

  it("la sesión que crea el login la encuentra el middleware", async () => {
    const sid = await svc.createSession(CARLA_VT_IDENTITY);
    creados.push(sid);

    const vista = await sessionStore.obtener(sid);

    expect(vista, "el middleware no ve la sesión creada por el login").not.toBeNull();
    expect(vista!.identityId).toBe(CARLA_VT_IDENTITY);
  });

  it("createSession escribe en vt_session, no en la tabla session", async () => {
    // Se mide el DELTA de la tabla vieja durante esta prueba, no su total: un
    // conteo global sobre una base compartida se pone rojo por una fila ajena
    // -otra suite, una inspeccion a mano, un backfill- sin que exista regresion.
    const antes = await getPool().query("SELECT count(*)::int AS n FROM session");

    const sid = await svc.createSession(CARLA_VT_IDENTITY);
    creados.push(sid);

    const enVt = await getPool().query("SELECT 1 FROM vt_session WHERE sid_hash = $1", [
      hashHex(sid),
    ]);
    const despues = await getPool().query("SELECT count(*)::int AS n FROM session");

    expect(enVt.rowCount, "no escribio en vt_session").toBe(1);
    expect(despues.rows[0].n - antes.rows[0].n, "escribio en la tabla vieja").toBe(0);
  });

  it("getSession devuelve lo que se creó, con el nombre de la persona", async () => {
    const sid = await svc.createSession(CARLA_VT_IDENTITY);
    creados.push(sid);

    const s = await svc.getSession(sid);

    expect(s).toBeDefined();
    expect(s!.identityId).toBe(CARLA_VT_IDENTITY);
    expect(s!.displayName).toBe("Carla Muñoz");
  });

  it("setContext deja el contexto visible en los dos caminos", async () => {
    const sid = await svc.createSession(CARLA_VT_IDENTITY);
    creados.push(sid);

    const ok = await svc.setContext(sid, ORG_UBB, MEMBERSHIP_CARLA_UBB, "gestor_institucional");

    expect(ok).toBe(true);
    expect((await svc.getSession(sid))!.organizationId).toBe(ORG_UBB);
    expect((await sessionStore.obtener(sid))!.organizationId).toBe(ORG_UBB);
  });

  it("el rol sale de la membresía, no de una copia en la sesión", async () => {
    const sid = await svc.createSession(CARLA_VT_IDENTITY);
    creados.push(sid);
    await svc.setContext(sid, ORG_UBB, MEMBERSHIP_CARLA_UBB, "rol-que-el-cliente-invento");

    // La membresía manda: copiar el rol dentro de la sesión obligaría a
    // mantenerlos sincronizados y dejaría un permiso viejo vivo tras revocarlo.
    expect((await svc.getSession(sid))!.role).not.toBe("rol-que-el-cliente-invento");
  });

  it("el logout revoca en vez de borrar, y la sesión deja de valer", async () => {
    const sid = await svc.createSession(CARLA_VT_IDENTITY);
    creados.push(sid);

    expect(await svc.destroySession(sid)).toBe(true);

    expect(await svc.getSession(sid)).toBeUndefined();
    expect(await sessionStore.obtener(sid)).toBeNull();
    // La fila sobrevive: una sesión es evidencia, y vt_app_runtime no tiene DELETE.
    const fila = await getPool().query(
      "SELECT revoked_at FROM vt_session WHERE sid_hash = $1",
      [hashHex(sid)],
    );
    expect(fila.rowCount).toBe(1);
    expect(fila.rows[0].revoked_at).not.toBeNull();
  });

  it("una cookie con forma inválida no revienta: es una petición sin sesión", async () => {
    expect(await svc.getSession("no-es-un-uuid")).toBeUndefined();
    expect(await svc.destroySession("no-es-un-uuid")).toBe(false);
  });
});

/**
 * `vt_session.revoked_reason` tiene un CHECK y solo admite cinco valores:
 * logout, rotacion, membresia_revocada, expiracion, admin. Al portar el servicio
 * a vt_session se escribieron "vencida" y "persona desactivada", que no están en
 * la lista: la revocación perezosa de una sesión caducada lanzaba una excepción
 * del driver en vez de devolver undefined, y esa excepción sale por el filtro
 * global como 500 VT_CONFLICT con el texto crudo de PostgreSQL.
 *
 * No lo cazaba nada porque ningún test dejaba caducar una sesión.
 */
describe("revocación perezosa de una sesión caducada", () => {
  it("una sesión vencida devuelve undefined y no revienta", async () => {
    const svcTtl = new SessionService();
    // ttl negativo: nace ya caducada, que es el camino que dispara la revocación.
    const sid = await svcTtl.createSession(CARLA_VT_IDENTITY, -1);

    await expect(svcTtl.getSession(sid)).resolves.toBeUndefined();

    const fila = await getPool().query(
      "SELECT revoked_reason FROM vt_session WHERE sid_hash = $1",
      [hashHex(sid)],
    );
    expect(fila.rows[0].revoked_reason).toBe("expiracion");
  });
});

/**
 * Deshabilitar a una persona tiene que matar su sesión viva.
 *
 * `SessionService.getSession` sí lo comprobaba; `PostgresSessionStore.obtener`
 * —el que usa RequestContextMiddleware en CADA petición— no. Dos lectores de la
 * misma tabla con reglas distintas, y el que manda era el permisivo: una persona
 * deshabilitada desde el panel seguía operando con su cookie hasta que la sesión
 * caducara sola, hasta 12 h después.
 *
 * Deshabilitar es la única palanca de revocación que el panel ofrece. Si no
 * revoca, no es una palanca.
 */
describe("una persona deshabilitada pierde la sesión viva", () => {
  const svcDes = new SessionService();
  const desactivar = (valor: boolean) =>
    getPool().query(
      `UPDATE person SET deactivated_at = ${valor ? "now()" : "NULL"}
        WHERE id = (SELECT person_id FROM vt_identity WHERE id = $1)`,
      [CARLA_VT_IDENTITY],
    );

  const mios: string[] = [];

  afterAll(async () => {
    await desactivar(false);
    if (mios.length > 0) {
      await getPool().query(
        `UPDATE vt_session SET revoked_at = now(), revoked_reason = 'admin'
          WHERE sid_hash = ANY($1::text[])`,
        [mios.map(hashHex)],
      );
    }
  });

  it("el middleware deja de ver la sesión, y al rehabilitar vuelve", async () => {
    const sid = await svcDes.createSession(CARLA_VT_IDENTITY);
    mios.push(sid);

    expect(await sessionStore.obtener(sid), "no la veía ni estando habilitada").not.toBeNull();

    await desactivar(true);
    expect(
      await sessionStore.obtener(sid),
      "la sesión de una persona deshabilitada sigue valiendo",
    ).toBeNull();

    // Rehabilitar la devuelve: no se revoca la fila, se deja de proyectar. Una
    // deshabilitación temporal no puede expulsar a nadie de forma permanente.
    await desactivar(false);
    expect(await sessionStore.obtener(sid)).not.toBeNull();
  });
});
