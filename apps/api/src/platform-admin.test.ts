/**
 * C-16 — capacidad de plataforma (no es membership.role).
 * HTTP real + PG real. Limpia SOLO las filas que este archivo inserta.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { enOrganizacion } from "./pruebas/en-organizacion";
import {
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const PERSON_CARLA = "00000000-0000-4000-8000-000000000023";

/**
 * La limpieza conecta con privilegios. Estaba codificada a mano y SIN
 * contrasena, asi que moria en "SASL: client password must be a string" en
 * cuanto el servidor pedia SCRAM -que es lo que hace el Postgres del
 * docker-compose para conexiones de host-. El fallo salia en el teardown, no en
 * las aserciones: la suite reportaba el archivo en ROJO con todos sus tests en
 * verde, y dejaba filas sin limpiar en una base compartida, que es de donde
 * viene parte de la inestabilidad entre corridas.
 *
 * Sale del entorno: test-setup.ts ya exige DATABASE_MIGRATION_URL y aborta sin
 * ella, asi que la cadena vive en un solo sitio y con la clave que toque.
 */
const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

describe("C-16: platform_admin (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  let migrator: Pool;
  /** Repone `platform_admin` y suelta el candado; se llama en afterAll (#149). */
  let restaurarAdmins: () => Promise<void>;

  const SID_MARIA = "bbbb1111-2222-4333-8444-555555550001";
  const SID_RODRIGO = "bbbb1111-2222-4333-8444-555555550002";
  const SID_CARLA = "bbbb1111-2222-4333-8444-555555550003";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    sessionService = app.get(SessionService);

    await sessionService.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: "00000000-0000-4000-8000-000000000011",
      role: "gestor_institucional",
    });
    await sessionService.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await sessionService.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });

    migrator = new Pool({
      connectionString: URL_MIGRADOR,
      max: 1,
    });
    /*
     * Trasplantado de origin/main: es lo que hace el archivo RE-EJECUTABLE.
     *
     * Hasta la 0052, `platform_admin` llevaba un indice unico sobre ((true))
     * —un solo puesto, 0010_organization_create.sql:18-19— y un INSERT con
     * otra identidad sentada chocaba contra `platform_admin_singleton`. La 0052
     * lo quita (varias identidades con capacidad de plataforma), pero el
     * bootstrap sigue necesitando la tabla en un estado CONOCIDO: el caso del
     * reclamo de primer ingreso depende de que haya exactamente una fila.
     *
     * El DELETE incondicional deja la tabla en ese estado antes de sentarse. El
     * advisory lock evita que dos suites que tocan esta tabla se pisen, porque
     * vitest corre archivos en paralelo.
     *
     * Del remoto se trae SOLO este bootstrap. Su `connectionString:
     * process.env.DATABASE_MIGRATION_URL` se descarta a favor de URL_MIGRADOR
     * (ver arriba), y su caso (3) tambien: espera 200 donde HEAD devuelve 403
     * a proposito.
     */
    /*
     * ANTES: `DELETE FROM platform_admin` entero en beforeAll y NUNCA se reponia
     * —el afterAll solo borraba a Maria y Carla—. Contra la base de desarrollo
     * compartida eso revocaba la capacidad de quien la tuviera, en silencio y
     * con la suite en verde. Medido el 16-09-2026: la fila real desaparecia en
     * cada corrida (#149).
     */
    restaurarAdmins = await aislarPlatformAdmin(migrator, [MARIA_VT_IDENTITY]);
  });

  afterAll(async () => {
    try {
      await restaurarAdmins();
      // Con el inquilino de Agrícola (0073, #254): sin él este UPDATE de
      // restauración afectaba a cero filas en silencio.
      await enOrganizacion(
        migrator,
        ORG_AGRICOLA_LAS_VEGAS,
        `UPDATE membership SET role = 'representante_empresarial'
          WHERE id = $1 AND organization_id = $2`,
        [MEMBERSHIP_RODRIGO_AGRICOLA, ORG_AGRICOLA_LAS_VEGAS],
      );
    } finally {
      await migrator.end();
      await app.close();
      await closePool();
    }
  });

  const get = (path: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${path}`, { headers: { cookie: `vt_sid=${sid}` } });
  const post = (path: string, sid: string, body?: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
  it("(1) sin capacidad → GET /admin/organizations 403", async () => {
    const res = await get("/admin/organizations", SID_RODRIGO);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(JSON.stringify(body)).not.toMatch(/Rodrigo|Pérez|@/i);
  });

  it("(2) María con grant → session.platformAdmin y lista de orgs", async () => {
    const session = await (await get("/session", SID_MARIA)).json();
    expect(session.platformAdmin).toBe(true);

    const res = await get("/admin/organizations", SID_MARIA);
    expect(res.status).toBe(200);
    const orgs = (await res.json()) as { organizationId: string; organizationName: string }[];
    expect(orgs.map((o) => o.organizationId)).toContain(ORG_UNACH);
    expect(orgs.map((o) => o.organizationId)).toContain(ORG_AGRICOLA_LAS_VEGAS);
  });

  it("(3) el modo soporte está cerrado a propósito: 403 estable, no un 500", async () => {
    // Este test pedía 200 y una organización visitada. Nunca fue verdad: hasta el
    // 04-09-2026 el act-as "funcionaba" escribiendo en la tabla `session` —la que
    // el middleware NO lee— y calculando la respuesta sobre el contexto mutado en
    // memoria, así que la sesión real no cambiaba nunca. Sobre eso se firmó
    // «act-as ✅ verificado» y la rama de act-as del guard jamás se ejerció.
    //
    // Al portar las sesiones a vt_session el engaño se volvió visible: 500 con el
    // SQL de la restricción dentro del mensaje.
    //
    // No se abre porque VT-US-0017 exige CINCO condiciones para el acceso de
    // soporte y dos son imposibles hoy: la aprobación de un segundo responsable
    // —sólo puede existir UN administrador de plataforma— y la notificación a la
    // organización afectada. Entregar tres de cinco es recortar un P0 congelado y
    // exige CR-VT. Decisión del dueño el 05-09-2026: cerrarlo a propósito.
    //
    // Cuando se abra, este test se sustituye por la matriz completa del guard.
    const act = await post(`/admin/organizations/${ORG_AGRICOLA_LAS_VEGAS}/actions/act-as`, SID_MARIA);

    expect(act.status, "el modo soporte debe denegar, no reventar").toBe(403);
    const cuerpo = (await act.json()) as { error: { code: string; message: string } };
    expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
    // Ni SQL, ni nombres de tabla o restricción en el MENSAJE: B3 §32.
    // Se mira el mensaje, no el cuerpo entero: "correlationId" contiene la
    // subcadena "relation" y ponía roja esta aserción sin que hubiera fuga.
    expect(cuerpo.error.message).not.toMatch(
      /\b(violates|constraint|vt_session|relation|select|insert|update)\b/i,
    );

    // Y la sesión sobrevive intacta: un intento denegado no puede dejarte fuera.
    const sesion = await get("/session", SID_MARIA);
    expect(sesion.status).toBe(200);
    expect(((await sesion.json()) as { platformAdmin: boolean }).platformAdmin).toBe(true);

    // La organización inexistente sigue dando 404 ANTES de la denegación: si diera
    // 403 también, esta ruta sería un oráculo de qué organizaciones existen.
    const fantasma = await post(
      `/admin/organizations/00000000-0000-4000-8000-0000000000ff/actions/act-as`,
      SID_MARIA,
    );
    expect(fantasma.status).toBe(404);
  });

  it("(4) directorio + deshabilitar/habilitar a UNA persona (Carla)", async () => {
    const dir = await get("/admin/persons/directory", SID_MARIA);
    expect(dir.status).toBe(200);
    const people = (await dir.json()) as { personId: string; fullName: string; deactivated: boolean }[];
    const carla = people.find((p) => p.personId === PERSON_CARLA);
    expect(carla?.fullName).toBe("Carla Muñoz");
    expect(carla?.deactivated).toBe(false);

    const off = await post(`/admin/persons/${PERSON_CARLA}/actions/deactivate`, SID_MARIA);
    expect(off.status).toBe(200);
    expect(((await off.json()) as { deactivated: boolean }).deactivated).toBe(true);

    const blocked = await get("/session", SID_CARLA);
    expect(blocked.status).toBe(401);

    const on = await post(`/admin/persons/${PERSON_CARLA}/actions/reactivate`, SID_MARIA);
    expect(on.status).toBe(200);
    expect(((await on.json()) as { deactivated: boolean }).deactivated).toBe(false);

    await sessionService.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });
    const back = await get("/session", SID_CARLA);
    expect(back.status).toBe(200);
  });

  it("(5) no puedes deshabilitarte a ti mismo", async () => {
    const mariaPerson = "00000000-0000-4000-8000-000000000021";
    const res = await post(`/admin/persons/${mariaPerson}/actions/deactivate`, SID_MARIA);
    expect(res.status).toBe(409);
  });

  /*
   * Este caso se llamaba «claim: 409 si ya hay admin; 200 solo si la tabla
   * queda vacía» y medía que, con María ya sentada, Carla no podía quedarse el
   * puesto. Sigue midiendo eso, y ya no por un 409: desde #346 las dos rutas
   * no existen (orden del dueño del 07-10-2026). El otro lado —la tabla VACÍA,
   * que era donde el reclamo valía— lo mide `plataforma-sin-reclamo-http.test.ts`.
   */
  it("(6) con alguien ya sentado, otra identidad no puede tomar el puesto ni preguntar por él", async () => {
    const antes = await migrator.query(`SELECT vt_identity_id::text AS id FROM platform_admin ORDER BY 1`);
    expect(antes.rows).toEqual([{ id: MARIA_VT_IDENTITY }]);

    const estado = await get("/admin/platform", SID_CARLA);
    expect(estado.status).toBe(404);
    const reclamo = await post("/admin/platform/actions/claim", SID_CARLA);
    expect(reclamo.status).toBe(404);
    expect(((await reclamo.json()) as { error: { code: string } }).error.code).toBe("VT_NOT_FOUND");

    // Ni se lo quedó ni se lo quitó a María.
    const despues = await migrator.query(`SELECT vt_identity_id::text AS id FROM platform_admin ORDER BY 1`);
    expect(despues.rows).toEqual([{ id: MARIA_VT_IDENTITY }]);
    expect(((await (await get("/session", SID_CARLA)).json()) as { platformAdmin: boolean }).platformAdmin).toBe(false);
    expect((await get("/admin/organizations", SID_CARLA)).status).toBe(403);
    // Y quien sí administra tampoco tiene esas rutas: no es cuestión de permiso.
    expect((await get("/admin/platform", SID_MARIA)).status).toBe(404);
  });

  it("(7) alta de organización: 201, aparece en lista, sin membresía inventada", async () => {
    const denied = await post("/admin/organizations", SID_RODRIGO, {
      legalName: "Cooperativa Ñuble Sur",
      kind: "empresa",
    });
    expect(denied.status).toBe(403);

    const bad = await post("/admin/organizations", SID_MARIA, {
      legalName: "Cooperativa Ñuble Sur",
      kind: "gore",
    });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(await bad.json())).not.toMatch(/gore|super_admin/i);

    const res = await post("/admin/organizations", SID_MARIA, {
      legalName: "Cooperativa Ñuble Sur",
      kind: "empresa",
    });
    expect(res.status).toBe(201);
    const created = (await res.json()) as {
      organizationId: string;
      organizationName: string;
      kind: string;
    };
    expect(created.organizationName).toBe("Cooperativa Ñuble Sur");
    expect(created.kind).toBe("empresa");

    const listed = (await (await get("/admin/organizations", SID_MARIA)).json()) as {
      organizationId: string;
    }[];
    expect(listed.map((o) => o.organizationId)).toContain(created.organizationId);

    /*
     * Editar su ficha, con éxito (#312). Hasta el 05-10-2026 ninguna suite
     * recibía un 200 de `PATCH /admin/organizations/{id}`: sólo se pedía para
     * verlo negar, así que su respuesta no se había comparado con el contrato.
     * Va sobre la organización recién creada, que se borra abajo: no se toca
     * ninguna del corpus.
     */
    const patch = (sid: string, cuerpo: unknown) =>
      fetch(`${baseUrl}/api/v1/admin/organizations/${created.organizationId}`, {
        method: "PATCH",
        headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
        body: JSON.stringify(cuerpo),
      });
    expect((await patch(SID_RODRIGO, { abbreviation: "CÑS" })).status).toBe(403);
    const editada = await patch(SID_MARIA, {
      abbreviation: "CÑS",
      website: "https://cooperativa-nuble-sur.invalid",
      description: null,
    });
    expect(editada.status, await editada.clone().text()).toBe(200);
    expect(await editada.json()).toEqual({
      organizationId: created.organizationId,
      organizationName: "Cooperativa Ñuble Sur",
      kind: "empresa",
    });
    const ficha = await migrator.query(
      `SELECT legal_name, kind, abbreviation, website, description FROM organization WHERE id = $1`,
      [created.organizationId],
    );
    // Lo mandado queda; lo que no se mandó (nombre y tipo) no se toca.
    expect(ficha.rows[0]).toEqual({
      legal_name: "Cooperativa Ñuble Sur",
      kind: "empresa",
      abbreviation: "CÑS",
      website: "https://cooperativa-nuble-sur.invalid",
      description: null,
    });

    await migrator.query(`SELECT set_config('vt.organization_id', $1, false)`, [
      created.organizationId,
    ]);
    const editadas = await migrator.query(
      `SELECT detail FROM audit_event WHERE organization_id = $1 AND event_type = 'OrganizationUpdated'`,
      [created.organizationId],
    );
    expect(editadas.rowCount, "editar la ficha deja su constancia").toBe(1);
    // Cuántos campos, no sus valores: la bitácora no lleva texto libre.
    expect(JSON.stringify(editadas.rows[0].detail)).not.toMatch(/CÑS|cooperativa-nuble-sur/);

    /*
     * La AUTORIDAD de la ficha (#388, migración 0113): nombre legal, tipo y
     * región los escribe sólo la administración, y la base lo exige con el
     * alcance de plataforma. Sin él, este PATCH da 500 sobre la base migrada.
     */
    const autoridad = await patch(SID_MARIA, {
      legalName: "Cooperativa Ñuble Sur Ltda.",
      kind: "universidad",
      region: "Ñuble",
    });
    expect(autoridad.status, await autoridad.clone().text()).toBe(200);
    const conAutoridad = await migrator.query(
      `SELECT legal_name, kind, region FROM organization WHERE id = $1`,
      [created.organizationId],
    );
    expect(conAutoridad.rows[0]).toEqual({
      legal_name: "Cooperativa Ñuble Sur Ltda.",
      kind: "universidad",
      region: "Ñuble",
    });

    /*
     * La COMUNA también es de autoridad desde #391 (I-32, migración 0115), y
     * la administración la cambia aquí. Hasta #391 esta ruta la ignoraba en
     * silencio con 200 aunque la pantalla de administración la mandaba.
     */
    const conComuna = await patch(SID_MARIA, { comunaCut: "16101" });
    expect(conComuna.status, await conComuna.clone().text()).toBe(200);
    const inventada = await patch(SID_MARIA, { comunaCut: "99999" });
    expect(inventada.status).toBe(400);
    expect(JSON.stringify(await inventada.json())).toMatch(/No existe ninguna comuna con el código 99999/);
    expect((await patch(SID_MARIA, { comunaCut: "161" })).status).toBe(400);
    const comuna = await migrator.query(`SELECT comuna_cut FROM organization WHERE id = $1`, [
      created.organizationId,
    ]);
    expect(comuna.rows[0].comuna_cut, "la inventada y la mal formada no tocaron la puesta").toBe("16101");
    const sinComuna = await patch(SID_MARIA, { comunaCut: null });
    expect(sinComuna.status).toBe(200);
    expect(
      (await migrator.query(`SELECT comuna_cut FROM organization WHERE id = $1`, [created.organizationId]))
        .rows[0].comuna_cut,
    ).toBeNull();
    await migrator.query(`DELETE FROM audit_event WHERE organization_id = $1`, [
      created.organizationId,
    ]);
    await migrator.query(`DELETE FROM organization WHERE id = $1`, [created.organizationId]);
    // `audit_event` lleva FORCE RLS: sin el inquilino de arriba el DELETE borra
    // cero filas sin error. Se cuenta lo que quedó.
    const resto = await migrator.query(
      `SELECT (SELECT count(*) FROM audit_event WHERE organization_id = $1)::int
            + (SELECT count(*) FROM organization WHERE id = $1)::int AS n`,
      [created.organizationId],
    );
    expect(resto.rows[0].n, "la limpieza dejó la organización o su bitácora").toBe(0);
  });

  /*
   * #469: el tipo `territorial` (0118) existe en la base y en el contrato, y el
   * alta lo rechazaba porque el API llevaba su propia lista de cuatro. Sin esta
   * alta, en producción nadie puede crear la organización que usa el canal.
   */
  it("(7b) alta de una organización territorial: 201 con su comuna; el tipo inventado sigue en 400", async () => {
    const malo = await post("/admin/organizations", SID_MARIA, {
      legalName: "Corporación Territorial de Prueba",
      kind: "comunidad",
    });
    expect(malo.status).toBe(400);
    expect(((await malo.json()) as { error: { message: string } }).error.message).toMatch(/territorial/);

    const res = await post("/admin/organizations", SID_MARIA, {
      legalName: "Corporación Territorial de Prueba",
      kind: "territorial",
      comunaCut: "16101",
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const creada = (await res.json()) as { organizationId: string; kind: string };
    expect(creada.kind).toBe("territorial");
    const fila = await migrator.query(`SELECT kind, comuna_cut FROM organization WHERE id = $1`, [
      creada.organizationId,
    ]);
    expect(fila.rows[0]).toEqual({ kind: "territorial", comuna_cut: "16101" });

    await migrator.query(`SELECT set_config('vt.organization_id', $1, false)`, [creada.organizationId]);
    await migrator.query(`DELETE FROM audit_event WHERE organization_id = $1`, [creada.organizationId]);
    await migrator.query(`DELETE FROM organization WHERE id = $1`, [creada.organizationId]);
    const resto = await migrator.query(
      `SELECT (SELECT count(*) FROM audit_event WHERE organization_id = $1)::int
            + (SELECT count(*) FROM organization WHERE id = $1)::int AS n`,
      [creada.organizationId],
    );
    expect(resto.rows[0].n, "la limpieza dejó la organización o su bitácora").toBe(0);
  });
});
