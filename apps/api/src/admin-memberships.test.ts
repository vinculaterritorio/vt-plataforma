/**
 * R-2 — mantenedor de membresías: tests HTTP reales (Nest efímera + fetch,
 * patrón app.test.ts; cero expect(true)). Corpus C1 Ñuble/Biobío (roles.md §3).
 *
 * QUIÉN ADMINISTRA AQUÍ — #342 (L-196, decisión del dueño del 07-10-2026).
 * Hasta #342 María administraba las membresías de la UnACh por ser su gestora
 * institucional (PROPUESTA R-2). Ningún rol de organización lo hace ya: María
 * las administra en este fichero porque administra la PLATAFORMA —se la sienta
 * en `platform_admin` en `beforeAll`— y tiene la UnACh como contexto. Lo que
 * este fichero mide es el mantenedor (alta, revocar, reactivar, auditoría,
 * aislamiento). Que un rol de organización NO puede, operación por operación,
 * lo mide `administrar-es-de-plataforma-http.test.ts`; aquí queda el caso (2b).
 *
 * LIMPIEZA: la membresía creada por el test (Carla ×
 * gestor_institucional × UnACh) se ELIMINA en afterAll como vt_migrator
 * (membership NO tiene RLS ni FK entrante desde audit_event) para que la suite
 * sea re-ejecutable — el runtime jamás borra membresías (0005: sin DELETE).
 * Los audit_event Membership* que el test genera se QUEDAN: la auditoría es
 * append-only por diseño (VT-SEC-AUD-001) y no se limpia evidencia.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool, withTx, withTenantContext } from "@vt/auth";
import { AppModule } from "./app.module";
import { enOrganizacion } from "./pruebas/en-organizacion";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  ORG_UNACH,
  ORG_UBB,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_CARLA_UBB,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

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

describe("R-2: /admin/memberships (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  /** id de la membresía creada por el test — se limpia en afterAll. */
  let createdMembershipId: string | undefined;
  /** Una sola conexión: el candado de `platform_admin` es de sesión (#149). */
  let migrador: Pool;
  let restaurarAdmins: (() => Promise<void>) | undefined;

  const SID_MARIA = "aaaa1111-2222-4333-8444-555555550001";
  const SID_RODRIGO = "aaaa1111-2222-4333-8444-555555550002";
  const SID_CARLA = "aaaa1111-2222-4333-8444-555555550003";
  /** Carla con SU contexto: gestora institucional de la UBB, sin capacidad de plataforma. */
  const SID_CARLA_UBB = "aaaa1111-2222-4333-8444-555555550004";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    sessionService = app.get(SessionService);

    // #342: administra la plataforma María, y sólo ella. Carla y Rodrigo no.
    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarAdmins = await aislarPlatformAdmin(migrador, [MARIA_VT_IDENTITY]);

    // María con contexto UnACh. Su rol ahí es gestor_institucional, pero lo que
    // la deja administrar es la capacidad de plataforma (L-196), no el rol.
    await sessionService.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    // Rodrigo con contexto Agrícola (representante_empresarial → NO administra).
    await sessionService.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    // Carla sin contexto: solo para listar SUS contextos activables.
    await sessionService.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });
    // Y Carla con el suyo: gestora institucional de la UBB. Es el rol que
    // administraba hasta #342; no administra la plataforma.
    await sessionService.registerFixture(SID_CARLA_UBB, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    try {
      // Limpieza declarada: DELETE como vt_migrator (fuera del runtime; los
      // audit_event permanecen — append-only). Hace la suite re-ejecutable.
      // Con el inquilino de UnACh (0073, #254): sin él este DELETE borraba CERO
      // filas en silencio y la siguiente corrida chocaba con un 409.
      await enOrganizacion(
        migrador,
        ORG_UNACH,
        `DELETE FROM membership WHERE vt_identity_id = $1 AND organization_id = $2`,
        [CARLA_VT_IDENTITY, ORG_UNACH],
      );
    } finally {
      try {
        await restaurarAdmins?.();
      } finally {
        await migrador?.end();
        await app.close();
        await closePool();
      }
    }
  });

  const post = (path: string, sid: string, body?: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
  const get = (path: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${path}`, { headers: { cookie: `vt_sid=${sid}` } });

  it("(1) representante_empresarial → GET /admin/memberships 403 VT_AUTH_FORBIDDEN sin PII", async () => {
    const res = await get("/admin/memberships", SID_RODRIGO);
    expect(res.status).toBe(403);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_AUTH_FORBIDDEN");
    // Leer la lista es `membership.view` desde #342, y el representante sigue
    // sin tenerla. El mensaje no lo manda a un gestor —en su empresa no lo hay
    // (#333), y un gestor tampoco administra ya—: lo manda a la plataforma.
    expect(body.error.message).toBe(
      "Tu rol no permite consultar quiénes integran la organización: pídeselo a quien administra la plataforma.",
    );
    // Sin PII ni internals en el error.
    expect(JSON.stringify(body)).not.toMatch(/Rodrigo|Pérez|@|membership_id|SELECT/i);
  });

  /*
   * #342 (L-196). El rol que este fichero ejercitaba como «el que administra»
   * ya no administra. Carla es gestora institucional de la UBB y no administra
   * la plataforma: lee la lista de su organización, y no puede dar, revocar ni
   * reactivar en ella.
   */
  it("(2b) gestora institucional sin capacidad de plataforma: lee su lista, y administrar es 403", async () => {
    const lista = await get("/admin/memberships", SID_CARLA_UBB);
    expect(lista.status).toBe(200);
    const filas = (await lista.json()) as any[];
    expect(filas.map((m) => m.membershipId)).toContain(MEMBERSHIP_CARLA_UBB);

    const mensaje =
      "Las membresías de una organización las administra la administración de la plataforma, " +
      "no la propia organización. Si hay que dar, cambiar o retirar un acceso, " +
      "pídeselo a quien administra la plataforma.";
    for (const res of [
      await post("/admin/memberships", SID_CARLA_UBB, {
        vtIdentityId: RODRIGO_VT_IDENTITY,
        role: "gestor_institucional",
      }),
      await post(`/admin/memberships/${MEMBERSHIP_CARLA_UBB}/actions/revoke`, SID_CARLA_UBB),
      await post(`/admin/memberships/${MEMBERSHIP_CARLA_UBB}/actions/reactivate`, SID_CARLA_UBB),
      await get("/admin/persons?q=car", SID_CARLA_UBB),
    ]) {
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(body.error.message).toBe(mensaje);
    }
    // Y la lista de la UBB sigue igual: nadie entró ni salió.
    const despues = (await (await get("/admin/memberships", SID_CARLA_UBB)).json()) as any[];
    expect(despues).toEqual(filas);
  });

  it("(2) María, que administra la plataforma, con contexto UnACh → GET 200 con su propia fila (shape del contrato)", async () => {
    const res = await get("/admin/memberships", SID_MARIA);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any[];
    expect(Array.isArray(body)).toBe(true);
    const own = body.find((m) => m.membershipId === MEMBERSHIP_MARIA_UNACH);
    expect(own).toBeTruthy();
    expect(own.fullName).toBe("María Fuentes");
    expect(own.role).toBe("gestor_institucional");
    expect(own.status).toBe("active");
    expect(own.personId).toBe("00000000-0000-4000-8000-000000000021");
    expect(own.validFrom).toBeTruthy();
    // Aislamiento: NINGUNA membresía de otra org (Rodrigo/Agrícola) se filtra.
    expect(body.map((m) => m.membershipId)).not.toContain(MEMBERSHIP_RODRIGO_AGRICOLA);
  });

  // #333 (0085): en la UnACh, una universidad, el rol es gestor_institucional.
  // Hasta el 07-10-2026 este alta era de representante_empresarial, que ahí
  // el API ya rechaza con 400 (rol-y-tipo-de-organizacion-http.test.ts, C1).
  it("(3) POST alta de Carla como gestor_institucional en UnACh → 201 + MembershipCreated en PG", async () => {
    const res = await post("/admin/memberships", SID_MARIA, {
      vtIdentityId: CARLA_VT_IDENTITY,
      role: "gestor_institucional",
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    createdMembershipId = body.membershipId;
    expect(body.fullName).toBe("Carla Muñoz");
    expect(body.role).toBe("gestor_institucional");
    expect(body.status).toBe("active");

    // Evidencia en PG (SELECT bajo tenant UnACh — audit_event tiene RLS).
    const events = await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_UNACH } as any,
        async (t) =>
          (await t.query(
            `SELECT event_type, subject_type, detail FROM audit_event
              WHERE subject_type = 'membership' AND subject_id = $1
              ORDER BY id ASC`,
            [createdMembershipId],
          )) as any[],
      ),
    );
    expect(events.length).toBe(1);
    expect(events[0].event_type).toBe("MembershipCreated");
    expect(events[0].detail.membershipId).toBe(createdMembershipId);
    expect(events[0].detail.organizationId).toBe(ORG_UNACH);
    expect(events[0].detail.targetIdentityId).toBe(CARLA_VT_IDENTITY);
    // detail SOLO IDs: sin nombres, emails ni texto libre (privacidad.md §2.2).
    expect(JSON.stringify(events[0].detail)).not.toMatch(/Carla|Muñoz|@/);

    // Ahora Carla VE el contexto UnACh como activable.
    const ctxRes = await get("/contexts", SID_CARLA);
    expect(ctxRes.status).toBe(200);
    const ctxs = (await ctxRes.json()) as any[];
    expect(ctxs.map((c) => c.membershipId)).toContain(createdMembershipId);
  });

  it("(3b) POST repetido con la activa existente → 409 VT_CONFLICT", async () => {
    const res = await post("/admin/memberships", SID_MARIA, {
      vtIdentityId: CARLA_VT_IDENTITY,
      role: "gestor_institucional",
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_CONFLICT");
  });

  it("(4) revoke de esa membresía → 200 + MembershipRevoked + desaparece de /contexts de Carla", async () => {
    const res = await post(`/admin/memberships/${createdMembershipId}/actions/revoke`, SID_MARIA);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.status).toBe("revoked");

    const events = await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_UNACH } as any,
        async (t) =>
          (await t.query(
            `SELECT event_type FROM audit_event
              WHERE subject_type = 'membership' AND subject_id = $1 ORDER BY id ASC`,
            [createdMembershipId],
          )) as any[],
      ),
    );
    expect(events.map((e: any) => e.event_type)).toEqual([
      "MembershipCreated",
      "MembershipRevoked",
    ]);

    // Revocada → ya NO aparece en los contextos activables de Carla.
    const ctxRes = await get("/contexts", SID_CARLA);
    expect(ctxRes.status).toBe(200);
    const ctxs = (await ctxRes.json()) as any[];
    expect(ctxs.map((c) => c.membershipId)).not.toContain(createdMembershipId);
    // Pero SÍ sigue visible (status=revoked) en el mantenedor de María.
    const adminList = (await (await get("/admin/memberships", SID_MARIA)).json()) as any[];
    const row = adminList.find((m) => m.membershipId === createdMembershipId);
    expect(row?.status).toBe("revoked");
  });

  /*
   * #252: con los triggers de la 0064, revocar daba 500 (violaban la RLS de
   * audit_event) y, donde no fallaban, dejaban una SEGUNDA fila por cambio sin
   * actor. La auditoría de membresía es de la aplicación: una fila por cambio,
   * con quien lo hizo y su correlación.
   */
  it("(4b) reactivar esa membresía → 200 + exactamente 1 fila por cambio, todas con actor", async () => {
    const res = await post(`/admin/memberships/${createdMembershipId}/actions/reactivate`, SID_MARIA);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.status).toBe("active");

    const events = await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_UNACH } as any,
        async (t) =>
          (await t.query(
            `SELECT event_type, actor_identity, organization_id, correlation_id
               FROM audit_event
              WHERE subject_type = 'membership' AND subject_id = $1 ORDER BY id ASC`,
            [createdMembershipId],
          )) as any[],
      ),
    );
    expect(events.map((e: any) => e.event_type)).toEqual([
      "MembershipCreated",
      "MembershipRevoked",
      "MembershipReactivated",
    ]);
    for (const e of events) {
      expect(e.actor_identity).toBe(MARIA_VT_IDENTITY);
      expect(e.organization_id).toBe(ORG_UNACH);
      expect(e.correlation_id).toBeTruthy();
    }
  });

  // #252, la otra ruta que daba 500: el alta sobre una revocada del mismo rol
  // REACTIVA la misma fila (UPDATE sin inquilino fijado, dentro de withTx).
  it("(4c) POST alta sobre la revocada → 200, misma fila reactivada, 1 fila de auditoría por cambio", async () => {
    const rev = await post(`/admin/memberships/${createdMembershipId}/actions/revoke`, SID_MARIA);
    expect(rev.status).toBe(200);

    const res = await post("/admin/memberships", SID_MARIA, {
      vtIdentityId: CARLA_VT_IDENTITY,
      role: "gestor_institucional",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.membershipId).toBe(createdMembershipId);
    expect(body.status).toBe("active");

    const events = await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_UNACH } as any,
        async (t) =>
          (await t.query(
            `SELECT event_type, actor_identity FROM audit_event
              WHERE subject_type = 'membership' AND subject_id = $1 ORDER BY id ASC`,
            [createdMembershipId],
          )) as any[],
      ),
    );
    expect(events.map((e: any) => e.event_type)).toEqual([
      "MembershipCreated",
      "MembershipRevoked",
      "MembershipReactivated",
      "MembershipRevoked",
      "MembershipReactivated",
    ]);
    expect(events.every((e: any) => e.actor_identity === MARIA_VT_IDENTITY)).toBe(true);
  });

  it("(5) revocar la PROPIA membresía del contexto activo → 409 VT_CONFLICT", async () => {
    const res = await post(`/admin/memberships/${MEMBERSHIP_MARIA_UNACH}/actions/revoke`, SID_MARIA);
    expect(res.status).toBe(409);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_CONFLICT");
    // La membresía sigue activa en PG (el 409 no mutó nada).
    const adminList = (await (await get("/admin/memberships", SID_MARIA)).json()) as any[];
    expect(adminList.find((m) => m.membershipId === MEMBERSHIP_MARIA_UNACH)?.status).toBe("active");
  });

  it("(6) membresía de OTRA organización por id → 404 indistinguible", async () => {
    const res = await post(
      `/admin/memberships/${MEMBERSHIP_RODRIGO_AGRICOLA}/actions/revoke`,
      SID_MARIA,
    );
    expect(res.status).toBe(404);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VT_NOT_FOUND");
    // Mismo mensaje que un id inexistente: no se revela que la membresía existe.
    const ghost = await post(
      `/admin/memberships/00000000-0000-4000-8000-0000000000ff/actions/revoke`,
      SID_MARIA,
    );
    expect(ghost.status).toBe(404);
    expect(((await ghost.json()) as any).error.message).toBe(body.error.message);
  });

  it("(extra) GET /admin/persons: sin q → 400; q='car' → Carla con vtIdentityId (PROPUESTA CB3-2)", async () => {
    const noQ = await get("/admin/persons", SID_MARIA);
    expect(noQ.status).toBe(400);
    expect(((await noQ.json()) as any).error.code).toBe("VT_VALIDATION_FAILED");

    const res = await get("/admin/persons?q=car", SID_MARIA);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any[];
    expect(body.length).toBeLessThanOrEqual(10);
    const carla = body.find((p) => p.vtIdentityId === CARLA_VT_IDENTITY);
    expect(carla?.fullName).toBe("Carla Muñoz");
  });

  it("(extra) GET /admin/persons dice CUÁNTAS hay, no sólo las que caben", async () => {
    /*
     * El tope era 10 y era MUDO. Diez de diez y diez de veintiuna se leen
     * exactamente igual: quien busca a alguien y no lo ve concluye que no
     * está dado de alta, y da de alta a un duplicado.
     *
     * Es el mismo defecto que `GET /needs` tuvo hasta el 06-09-2026 y la misma
     * cura —`X-Total-Count`, no un `{items, total}` que cambiaría la forma del
     * cuerpo—, para no inventar una tercera manera de paginar mientras esa
     * decisión sigue parqueada.
     *
     * `q=ar` casa con «Carla Muñoz» y «María Fuentes»: dos bastan para
     * distinguir LA PÁGINA del TOTAL sin tener que sembrar once personas.
     */
    const res = await get("/admin/persons?q=ar&limit=1", SID_MARIA);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any[];
    expect(body.length, "el límite pedido manda sobre el cuerpo").toBe(1);
    expect(
      Number(res.headers.get("X-Total-Count")),
      "sin esta cabecera, una página llena y una lista completa se leen igual",
    ).toBeGreaterThanOrEqual(2);
  });
});
