/**
 * T-QA2 — Suite de aceptación POR SPEC (S-001..S-009, specs/001-vs01/spec.md).
 * Patrón app.test.ts: app Nest efímera + fetch global + SELECT PG (sin
 * supertest — P-21). Corpus C1 Ñuble/Biobío (data/roles.md §3); cero dato
 * sintético colombiano; cero roles admin/member; cero expect(true).
 *
 * BD COMPARTIDA (vt :55432, en uso por el dueño):
 *  - Fixtures propios marcados con RUN único y rastreados por id exacto.
 *  - Limpieza en afterAll como vt_migrator FILTRANDO por esos ids. R2-F1:
 *    need/challenge/audit_event tienen FORCE RLS también para vt_migrator →
 *    set_config('vt.organization_id') DENTRO de la transacción de limpieza.
 *  - Los audit_event generados QUEDAN: append-only (VT-SEC-AUD-001).
 *  - Ningún conteo global: aserciones por IDs del seed (51/52) o por RUN.
 *
 * Cero it.fails: S-002 JIT cubierto. (C-14/S-005: need.create solo industria.)
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool, getPool, withTx, withTenantContext, type Tx } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import { enOrganizacion } from "./pruebas/en-organizacion";
import { afirmarSinResiduos } from "./pruebas/sin-residuos";
import { resolveOrProvisionIdentity } from "./db/identity.repository";
import {
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_MARIA_ANDES_REVOKED,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  NEED_FRAMBUESA_UNACH,
  NEED_MIEL_AGRICOLA,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

/** Marcador único de esta corrida: identifica las filas propias (minúsculas → filtro q=). */
/**
 * La limpieza conecta como vt_migrator. Estaba codificada a mano y SIN
 * contrasena, asi que moria en "SASL: client password must be a string" en
 * cuanto el servidor pedia SCRAM -que es lo que hace el Postgres del
 * docker-compose para conexiones de host-. El fallo salia en el `finally`, no
 * en las aserciones, asi que tumbaba un test que por lo demas pasaba.
 *
 * Sale del entorno: test-setup.ts ya exige DATABASE_MIGRATION_URL y aborta sin
 * ella, y asi la cadena vive en un solo sitio.
 *
 * Y ya no se conecta a pelo: ser dueno de las tablas NO basta. ADR-043 exige
 * FORCE ROW LEVEL SECURITY, asi que la politica alcanza tambien a vt_migrator.
 * Sobre la base de desarrollo eso no se notaba —docker-compose arranca Postgres
 * con POSTGRES_USER: vt_migrator y la imagen oficial lo hace SUPERUSUARIO, que
 * evade RLS—, pero sobre una base construida como manda el ADR un SELECT sin
 * tenant devuelve CERO FILAS y no un error. Ver `pruebas/migrador-con-tenant.ts`.
 */
const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const RUN = `qa-spec-${Date.now().toString(36)}`;

type Row = Record<string, unknown>;

/** Extrae rows de QueryResult o array (defensiva — tx.query ahora retorna QueryResult). */
const rows = (r: unknown): Row[] => {
  if (Array.isArray(r)) return r as Row[];
  if (r && typeof r === 'object' && 'rows' in r) return (r as any).rows;
  return [];
};

/** SELECT bajo tenant (vt_app + RLS): la misma vía que usan los servicios. */
const pgTenant = <T>(organizationId: string, fn: (t: Tx) => Promise<T>): Promise<T> =>
  withTx((tx) => withTenantContext(tx, { organizationId } as unknown as RequestContext, fn));

describe("T-QA2: aceptación por spec S-001..S-009 (HTTP real + PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  /**
   * Conexion de fixtures (vt_migrator) CON el tenant puesto en cada consulta.
   *
   * Tenant por defecto: Agricola Las Vegas. Es la organizacion de Rodrigo, que
   * es quien crea todas las filas de esta corrida —las needs de S-005/S-006/
   * S-007, el challenge de S-007 y las interacciones de IA de S-006—. La unica
   * excepcion es el intento fallido de S-005 bajo UnACh, que se limpia con
   * `.comoOrg(ORG_UNACH, ...)` si el 403 no se cumpliera.
   */
  let migrador: MigradorConTenant;

  // Filas creadas por ESTA corrida → limpieza exacta en afterAll.
  const createdNeeds: { id: string; orgId: string }[] = [];
  const createdChallenges: { id: string; orgId: string }[] = [];
  /** need de S-006 (IA): S-008 verifica su historial completo. */
  let needIaId: string;

  // Sesiones fixture (mismo mecanismo que app.test.ts; el login OIDC real ya
  // está cubierto por aceptacion.qa.test.ts — aquí se acepta por spec).
  const SID_MARIA_UNACH = "beefbeef-0001-4000-8000-000000000001"; // gestor_institucional
  const SID_RODRIGO = "beefbeef-0002-4000-8000-000000000002"; // representante_empresarial
  const SID_CARLA = "beefbeef-0003-4000-8000-000000000003"; // gestor_institucional UBB
  const SID_MARIA_S003A = "beefbeef-0004-4000-8000-000000000004"; // S-003 revocada
  const SID_MARIA_S003B = "beefbeef-0005-4000-8000-000000000005"; // S-003 activate+audit

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    sessionService = app.get(SessionService);

    await sessionService.registerFixture(SID_MARIA_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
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
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    /*
     * S-003: sesiones SIN contexto inicial. Sin `membershipId` y sin
     * `organizationId`, y las dos cosas juntas o ninguna.
     *
     * `origin/main` traía aquí un `membershipId` —uno inventado
     * (…099) en la primera y el real en la segunda— rotulado «H-009 FIX:
     * registrar con ANY membershipId para que SessionService no sea null». Eso
     * choca de frente con el CHECK `vt_session_contexto_coherente` de la
     * migración 0004: `(active_membership_id IS NULL) = (organization_id IS
     * NULL)`. El contexto activo es coherente o no existe; nunca media
     * membresía. Medido el 08-09-2026: `new row for relation "vt_session"
     * violates check constraint "vt_session_contexto_coherente"`, y con él caía
     * el `beforeAll` entero y las 9 specs con él.
     *
     * El parche no hace falta aquí. Resolvía que `resolveIdentity` de main
     * pudiera devolver null; nuestro `context.controller.ts` no lo usa: busca la
     * membresía dentro de la identidad de la sesión con `membresiasVigentes`.
     *
     * Y sin contexto es lo que las propias pruebas exigen: la de más abajo
     * afirma `expect(session.activeContext).toBeNull()` — «el estado anterior
     * (ninguno) persiste» tras un activate rechazado con 403.
     */
    await sessionService.registerFixture(SID_MARIA_S003A, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
    });
    await sessionService.registerFixture(SID_MARIA_S003B, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
    });

    // H-009 FIX: Insertar identity + membership para que resolveIdentity + findActiveMembership funcionen
    const pool = getPool();
    const fixtureClient = await pool.connect();
    try {
      // 1-2. La identidad de María es del corpus C1 (db/seed-dev.sql: identidad
      // …031 → persona …021). Hasta el 19-10 aquí se insertaba una persona con
      // el id de la IDENTIDAD («María Fuentes (Fixture)», ON CONFLICT DO
      // NOTHING): como la identidad ya existe, esa persona nacía huérfana, nadie
      // la borraba y tumbaba VT-SEC-SDLC-001 tras cada corrida (#404). Se exige
      // el corpus en vez de sembrar una copia.
      const identidad = await fixtureClient.query<{ person_id: string }>(
        `SELECT person_id FROM vt_identity WHERE id = $1`,
        [MARIA_VT_IDENTITY],
      );
      expect(identidad.rows, "precondición: la identidad de María es la del corpus C1").toHaveLength(1);
      // 3. Insertar membership (requerido para findActiveMembership). Con el
      // inquilino de ST Ñuble: desde 0073 (#254) membership se escribe sólo en
      // la organización del contexto, y WITH CHECK rechaza la fila sin él.
      await enOrganizacion(
        pool,
        ORG_ST_NUBLE,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status, valid_from, valid_until)
         VALUES ($1, $2, $3, $4, 'active', now(), NULL)
         ON CONFLICT (id) DO NOTHING`,
        [MEMBERSHIP_MARIA_ST_NUBLE, MARIA_VT_IDENTITY, ORG_ST_NUBLE, 'gestor_regional'],
      );
      // 4. Insertar sesión en BD (H-009 FIX: setContext requiere que la sesión exista en BD)
      await fixtureClient.query(
        `INSERT INTO session (sid, vt_identity_id, expires_at)
         VALUES ($1, $2, now() + interval '8 hours')
         ON CONFLICT (sid) DO NOTHING`,
        [SID_MARIA_S003B, MARIA_VT_IDENTITY],
      );
    } finally {
      fixtureClient.release();
    }
  });

  afterAll(async () => {
    // Limpieza EXACTA por ids propios, como vt_migrator. R2-F1: FORCE RLS
    // aplica también al owner → set_config del tenant DENTRO de la transacción.
    // audit_event NO se toca (append-only). Nada ajeno se borra: id = ANY(mis ids).
    const orgs = new Set([...createdNeeds, ...createdChallenges].map((r) => r.orgId));
    try {
      for (const orgId of orgs) {
        const chIds = createdChallenges.filter((c) => c.orgId === orgId).map((c) => c.id);
        const needIds = createdNeeds.filter((n) => n.orgId === orgId).map((n) => n.id);
        // El challenge primero: `challenge.need_id` referencia a la need.
        if (chIds.length > 0) {
          await migrador.comoOrg(orgId, "DELETE FROM challenge WHERE id = ANY($1::uuid[])", [chIds]);
        }
        if (needIds.length > 0) {
          await migrador.comoOrg(orgId, "DELETE FROM need WHERE id = ANY($1::uuid[])", [needIds]);
        }
      }
      /*
       * El residuo que dejaban las corridas anteriores a #404: la persona
       * huérfana con el id de la identidad de María. Sólo si sigue huérfana y
       * con ese nombre: no es del corpus (la de María es …021) ni la usa nadie.
       */
      await migrador.sinTenant(
        `DELETE FROM person WHERE id = $1 AND full_name = 'María Fuentes (Fixture)'
            AND NOT EXISTS (SELECT 1 FROM vt_identity WHERE person_id = $1)`,
        [MARIA_VT_IDENTITY],
      );
      await afirmarSinResiduos(migrador, "spec-acceptance", { personas: [MARIA_VT_IDENTITY] });
    } finally {
      await migrador.end();
    }
    await app.close();
    await closePool();
  });

  const get = (path: string, sid?: string, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      headers: sid ? { cookie: `vt_sid=${sid}`, ...headers } : headers,
      redirect: "manual",
    });
  const post = (path: string, sid: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...headers },
      body: body === undefined ? null : JSON.stringify(body),
    });
  const patch = (path: string, sid: string, body: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "PATCH",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  // ────────────────────────────────────────────────────────── S-001
  describe("S-001 — Autenticación y sesión", () => {
    it("S-001/VT-SEC-API-001: request sin cookie → 401 VT_AUTH_REQUIRED", async () => {
      const res = await get("/needs");
      expect(res.status).toBe(401);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_AUTH_REQUIRED");
    });

    it("S-001: cookie vt_sid inválida (sesión inexistente) → 401 VT_AUTH_REQUIRED", async () => {
      const res = await get("/session", "00000000-dead-4000-8000-000000000000");
      expect(res.status).toBe(401);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_AUTH_REQUIRED");
    });

    it("S-001: GET /auth/providers no exige sesión y no expone secretos", async () => {
      const res = await get("/auth/providers");
      expect(res.status).toBe(200);
      const body = (await res.json()) as { mode?: string; jitProvisioning?: boolean };
      expect(["google", "mock"]).toContain(body.mode);
      const raw = JSON.stringify(body).toLowerCase();
      expect(raw).not.toMatch(/gocspx|client_secret|gemini/);
    });

    it("S-001/VT-US-0001: login fallido (state inválido en callback) NO crea filas person/vt_identity", async () => {
      // person y vt_identity no tienen RLS (identity.repository.ts:14-15):
      // el conteo como vt_app es legítimo y estable ante RLS.
      const before = await getPool().query(
        "SELECT (SELECT count(*)::int FROM person) AS p, (SELECT count(*)::int FROM vt_identity) AS vi",
      );

      // 302 y no 401: el callback es una NAVEGACIÓN, no una llamada de API. Un
      // envelope JSON aquí lo lee una persona en la pestaña del navegador, con
      // código interno y correlationId incluidos. Vuelve a `/login` con el
      // motivo, que es donde se comunica un acceso fallido (ADR-070).
      const cb = await get(`/auth/callback?code=codigo-falso&state=${RUN}-state-inexistente`);
      expect(cb.status).toBe(302); // state inválido o caducado (CSRF)
      expect(cb.headers.get("location")).toContain("reason=VT_AUTH_STATE_INVALID");
      expect(cb.headers.get("location")).toContain("/login");

      const cbSinParams = await get("/auth/callback");
      expect(cbSinParams.status).toBe(302); // faltan code o state
      expect(cbSinParams.headers.get("location")).toContain("reason=VT_AUTH_PROVIDER_ERROR");

      // Guarda del caso reportado el 16-09-2026: entrar a esta URL enseñaba
      //   {"error":{"code":"VT_VALIDATION_FAILED","message":"Falta información
      //    del proveedor de identidad...","correlationId":"dc2c17c9-…"}}
      // en la pestaña del navegador. Ni el código interno ni el correlationId
      // son para una persona (CLAUDE.md). El cuerpo tiene que venir vacío.
      const cuerpoSinParams = await cbSinParams.text();
      expect(cuerpoSinParams).not.toContain("VT_VALIDATION_FAILED");
      expect(cuerpoSinParams).not.toContain("correlationId");

      const after = await getPool().query(
        "SELECT (SELECT count(*)::int FROM person) AS p, (SELECT count(*)::int FROM vt_identity) AS vi",
      );
      expect(after.rows[0].p).toBe(before.rows[0].p);
      expect(after.rows[0].vi).toBe(before.rows[0].vi);
    });
  });

  // ────────────────────────────────────────────────────────── S-002
  describe("S-002 — Identidad canónica y vinculación", () => {
    it("S-002/VT-IAM-RF-001 — JIT crea person+vt_identity+authentication_identity; cero merge por email (ADR-045)", async () => {
      const prev = process.env.AUTH_ALLOW_JIT_PROVISIONING;
      process.env.AUTH_ALLOW_JIT_PROVISIONING = "true";
      const subjectA = `${RUN}-t10-a`;
      const subjectB = `${RUN}-t10-b`;
      const email = `jit-${RUN}@invalid.test`;

      try {
        const first = await resolveOrProvisionIdentity(`google-oauth2|${subjectA}`, {
          email,
          name: "Persona JIT A",
          emailVerified: true,
        });
        expect(first?.displayName).toBe("Persona JIT A");

        const again = await resolveOrProvisionIdentity(`google-oauth2|${subjectA}`, {
          email: "otro@invalid.test",
          name: "No debe cambiar",
        });
        expect(again?.vtIdentityId).toBe(first?.vtIdentityId);
        expect(again?.displayName).toBe("Persona JIT A");

        const other = await resolveOrProvisionIdentity(`google-oauth2|${subjectB}`, {
          email,
          name: "Persona JIT B",
        });
        expect(other?.vtIdentityId).not.toBe(first?.vtIdentityId);

        const rows = await getPool().query(
          `SELECT provider, subject FROM authentication_identity
            WHERE provider = 'google-oauth2' AND subject IN ($1, $2)
            ORDER BY subject`,
          [subjectA, subjectB],
        );
        expect(rows.rows).toHaveLength(2);
      } finally {
        // `.sinTenant()`: person, vt_identity y authentication_identity NO
        // llevan datos de tenant y no tienen RLS (identity.repository.ts:14-15,
        // verificado en pg_class: relrowsecurity = f). Fijarles un tenant no
        // cambiaria nada, pero decir cual es una mentira: no tienen.
        await migrador.sinTenant(
          `DELETE FROM authentication_identity
            WHERE provider = 'google-oauth2' AND subject IN ($1, $2)`,
          [subjectA, subjectB],
        );
        await migrador.sinTenant(
          `DELETE FROM vt_identity WHERE id IN (
             SELECT vi.id FROM vt_identity vi
             JOIN person p ON p.id = vi.person_id
             WHERE p.full_name IN ('Persona JIT A', 'Persona JIT B')
               AND NOT EXISTS (SELECT 1 FROM authentication_identity ai WHERE ai.vt_identity_id = vi.id)
           )`,
        );
        await migrador.sinTenant(
          `DELETE FROM person WHERE full_name IN ('Persona JIT A', 'Persona JIT B')
             AND NOT EXISTS (SELECT 1 FROM vt_identity vi WHERE vi.person_id = person.id)`,
        );
        if (prev === undefined) delete process.env.AUTH_ALLOW_JIT_PROVISIONING;
        else process.env.AUTH_ALLOW_JIT_PROVISIONING = prev;
      }
    });
  });

  // ────────────────────────────────────────────────────────── S-003
  describe("S-003 — Contexto activo (ADR-026)", () => {
    it("S-003/VT-UX-CTX-002: activate de membresía AJENA → 403 VT_CONTEXT_INVALID y el contexto anterior persiste", async () => {
      // Rodrigo intenta activar la membresía de María en UnACh.
      const res = await post("/contexts/actions/activate", SID_RODRIGO, {
        membershipId: MEMBERSHIP_MARIA_UNACH,
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_CONTEXT_INVALID");

      // Su contexto Agrícola sigue intacto (no se degradó ni conmutó).
      const session = (await (await get("/session", SID_RODRIGO)).json()) as any;
      expect(session.activeContext.organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);
      expect(session.activeContext.membershipId).toBe(MEMBERSHIP_RODRIGO_AGRICOLA);
    });

    it("S-003/VT-IAM-RF-011: activate de membresía REVOCADA → 403 y la sesión queda sin contexto", async () => {
      const res = await post("/contexts/actions/activate", SID_MARIA_S003A, {
        membershipId: MEMBERSHIP_MARIA_ANDES_REVOKED,
      });
      expect(res.status).toBe(403);
      expect(((await res.json()) as any).error.code).toBe("VT_CONTEXT_INVALID");

      const session = (await (await get("/session", SID_MARIA_S003A)).json()) as any;
      expect(session.activeContext).toBeNull(); // el estado anterior (ninguno) persiste
    });

    it("S-003/ADR-026: organizationId del body se IGNORA; ContextSwitched queda auditado EN PG; el contexto persiste entre requests", async () => {
      // Línea base ANTES del efecto (BD compartida: solo delta por id).
      const beforeRows = rows(await pgTenant(ORG_ST_NUBLE, async (t) =>
        t.query("SELECT COALESCE(MAX(id), 0) AS max_id FROM audit_event"),
      ));
      const maxId = Number(beforeRows[0].max_id);

      const res = await post("/contexts/actions/activate", SID_MARIA_S003B, {
        membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
        organizationId: "org-atacante", // ADR-026: jamás autoridad del cliente
      });
      expect(res.status).toBe(200);
      const session = (await res.json()) as any;
      expect(session.activeContext.organizationId).toBe(ORG_ST_NUBLE); // derivado server-side
      expect(session.activeContext.role).toBe("gestor_regional");

      // Evidencia en PG (RLS bajo tenant ST): ContextSwitched, detail solo IDs.
      const events = rows(await pgTenant(ORG_ST_NUBLE, async (t) =>
        t.query(
          `SELECT event_type, subject_type, subject_id, detail FROM audit_event
            WHERE id > $1 AND subject_type = 'membership' AND subject_id = $2`,
          [maxId, MEMBERSHIP_MARIA_ST_NUBLE],
        ),
      ));
      expect(events.length).toBeGreaterThanOrEqual(1);
      for (const ev of events) {
        expect(ev.event_type).toBe("ContextSwitched");
        expect((ev.detail as Row).subjectId).toBe(MEMBERSHIP_MARIA_ST_NUBLE);
        // detail sin PII ni texto libre (privacidad.md §2.2).
        expect(JSON.stringify(ev.detail)).not.toMatch(/María|Fuentes|@|Ñuble/i);
      }

      // Persistencia entre requests + recálculo de permisos: bajo ST no se ve
      // ninguna need del seed de UnACh/Agrícola (51/52).
      // Activar ROTA el sid —cierra la fijación de sesión— y el endpoint devuelve la
      // cookie nueva. Seguir con la vieja mide una sesión ya revocada, no la
      // persistencia del contexto, que es lo que este bloque dice comprobar.
      const cookies = (
        typeof res.headers.getSetCookie === "function"
          ? res.headers.getSetCookie()
          : [res.headers.get("set-cookie") ?? ""]
      ).join("; ");
      const rotado = /vt_sid=([a-f0-9-]+)/i.exec(cookies)?.[1];
      expect(rotado, "el activate no devolvió cookie nueva").toBeTruthy();
      expect(rotado).not.toBe(SID_MARIA_S003B);

      const session2 = (await (await get("/session", rotado!)).json()) as any;
      expect(session2.activeContext.organizationId).toBe(ORG_ST_NUBLE);
      const needs = (await (await get("/needs", rotado!)).json()) as { id: string }[];
      expect(needs.some((n) => n.id === NEED_FRAMBUESA_UNACH)).toBe(false);
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(false);
    });
  });

  // ────────────────────────────────────────────────────────── S-004
  describe("S-004 — Inicio / lista por tenant (VT-SEC-TEN-001)", () => {
    /*
     * SE PIDE LA LISTA ENTERA Y SE COMPRUEBA QUE LO ES.
     *
     * Estos dos casos preguntaban `GET /needs` a secas, y eso los ataba al TOPE
     * POR DEFECTO del listado, que son 100 con `ORDER BY updated_at DESC`. Las
     * necesidades del corpus —la 51 y la 52— son las más VIEJAS de su tenant, o
     * sea las últimas de esa ordenación: en cuanto el resto de la suite crea más
     * de cien en Agrícola, la 52 se cae de la primera página y este caso dice
     * «Rodrigo no ve su propia necesidad», que se lee como una rotura de
     * aislamiento entre tenants cuando es un corte de paginación.
     *
     * Medido en la puerta del 07-09-2026: `expected false to be true`. Y es el
     * mismo defecto que el 06-09 tumbó la necesidad de la miel en la pantalla,
     * el día que Agrícola pasó de cien.
     *
     * Se piden 200 —el tope duro, `TOPE_DEL_LISTADO`— y se AFIRMA contra
     * `X-Total-Count` que lo devuelto es todo. Así, el día que un tenant pase de
     * 200, esto falla diciendo exactamente eso y no otra cosa.
     */
    const listaCompleta = async (sid: string) => {
      const res = await get("/needs?limit=200", sid);
      expect(res.status).toBe(200);
      const total = Number(res.headers.get("x-total-count"));
      const needs = (await res.json()) as { id: string }[];
      expect(
        needs.length,
        `el tenant tiene ${total} necesidades y el listado trajo ${needs.length}: ` +
          "esta comprobación necesita la lista entera, no la primera página",
      ).toBe(total);
      return needs;
    };

    it("S-004/VT-US-0004: María (UnACh) ve la need 51 del seed y JAMÁS la 52 de Agrícola", async () => {
      const needs = await listaCompleta(SID_MARIA_UNACH);
      expect(needs.some((n) => n.id === NEED_FRAMBUESA_UNACH)).toBe(true);
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(false);
    });

    it("S-004: Rodrigo (Agrícola) ve la need 52 del seed y JAMÁS la 51 de UnACh", async () => {
      const needs = await listaCompleta(SID_RODRIGO);
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(true);
      expect(needs.some((n) => n.id === NEED_FRAMBUESA_UNACH)).toBe(false);
    });

    it("S-004: Carla (UBB, tercer tenant) no ve NINGUNA need del seed 51/52 (cross-tenant por ID, no conteo global)", async () => {
      const res = await get("/needs", SID_CARLA);
      expect(res.status).toBe(200);
      const needs = (await res.json()) as { id: string }[];
      expect(needs.some((n) => n.id === NEED_FRAMBUESA_UNACH)).toBe(false);
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(false);
    });
  });

  // ────────────────────────────────────────────────────────── S-005
  describe("S-005 — Necesidad en borrador (VT-M03-RF-001)", () => {
    let rodrigoNeedId: string;

    it("S-005/Q-E1/C1 Brief L35: representante_empresarial (Rodrigo/Agrícola) INGRESA la necesidad → 201 draft+private", async () => {
      const res = await post("/needs", SID_RODRIGO, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `[${RUN}] Frío de campo para arándano en Bulnes`,
        description: `Texto original ${RUN}: falta cadena de frío en origen para el arándano de Bulnes.`,
        territory: "Bulnes",
      });
      expect(res.status).toBe(201);
      const need = (await res.json()) as any;
      rodrigoNeedId = need.id;
      createdNeeds.push({ id: need.id, orgId: ORG_AGRICOLA_LAS_VEGAS });
      expect(need.status).toBe("draft");
      expect(need.visibility).toBe("private"); // VT-SEC-DAT-001: privada por defecto
      expect(need.originalText).toBe(`Texto original ${RUN}: falta cadena de frío en origen para el arándano de Bulnes.`);
    });

    /**
     * Destil C-14 (L-064/L-065; C1 Brief L35-37; Q-E1; roles.md §1): el
     * INGRESO de la necesidad es de la industria (representante_empresarial);
     * la universidad ESTRUCTURA (WF-06/07). Enforcement: módulo R-1b
     * (need.create → SOLO representante_empresarial). Estructurar (PATCH /
     * apply-suggestion) sigue permitido a cualquier membresía activa de la org.
     */
    it("S-005/destil C-14 (R-1b): gestor_institucional NO puede INGRESAR una necesidad → POST /needs 403", async () => {
      const res = await post("/needs", SID_MARIA_UNACH, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `[${RUN}] Ingreso indebido por gestor_institucional (C-14)`,
        description: "El ingreso territorial es de la industria; la universidad estructura.",
      });
      // Si (indebidamente) se creara, se rastrea para limpieza ANTES de afirmar.
      if (res.status === 201) {
        const body = (await res.json()) as any;
        createdNeeds.push({ id: body.id, orgId: ORG_UNACH });
      }
      expect(res.status).toBe(403);
      expect(((await res.json()) as any).error.code).toBe("VT_AUTH_FORBIDDEN");

      // Evidencia física: ninguna fila con ese título quedó en UnACh.
      const filas = rows(await pgTenant(ORG_UNACH, async (t) =>
        t.query("SELECT id FROM need WHERE title = $1", [`[${RUN}] Ingreso indebido por gestor_institucional (C-14)`]),
      ));
      expect(filas).toHaveLength(0);
    });

    it("S-005/VT-TST-VS01-013 (ADR-026): organizationId del body se IGNORA en POST /needs — la fila queda en la org del contexto", async () => {
      const res = await post("/needs", SID_RODRIGO, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `[${RUN}] Need con organizationId atacante`,
        description: "Debe quedar en Agrícola Las Vegas, no en UBB.",
        organizationId: ORG_UBB, // se ignora
      });
      expect(res.status).toBe(201);
      const need = (await res.json()) as any;
      createdNeeds.push({ id: need.id, orgId: ORG_AGRICOLA_LAS_VEGAS });

      // Evidencia física: la fila existe bajo Agrícola…
      const enAgricola = rows(await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT organization_id FROM need WHERE id = $1", [need.id]),
      ));
      expect(enAgricola).toHaveLength(1);
      expect(enAgricola[0].organization_id).toBe(ORG_AGRICOLA_LAS_VEGAS);
      // …y NO existe bajo UBB (RLS).
      const enUbb = (await pgTenant(ORG_UBB, async (t) =>
        t.query("SELECT id FROM need WHERE id = $1", [need.id]),
      ));
      expect(enUbb).toHaveLength(0);
    });

    it("S-005/VT-AI-01-001: PATCH del borrador NO toca original_text ni visibility (guardar ≠ publicar)", async () => {
      const res = await patch(`/needs/${rodrigoNeedId}`, SID_RODRIGO, {
        title: `[${RUN}] Frío de campo (editado)`,
        description: "Descripción editada por la persona.",
        visibility: "public", // no es campo del guardado ordinario: se ignora
      });
      expect(res.status).toBe(200);
      const after = (await res.json()) as any;
      expect(after.title).toBe(`[${RUN}] Frío de campo (editado)`);
      expect(after.originalText).toBe(`Texto original ${RUN}: falta cadena de frío en origen para el arándano de Bulnes.`);
      expect(after.visibility).toBe("private");
    });
  });

  // ────────────────────────────────────────────────────────── S-006
  describe("S-006 — Asistencia IA (AI-01, HITL)", () => {
    let iaNeedId: string;
    const ORIGINAL = `Marcador ${RUN}: las colmenas de Quillón pierden trazabilidad del origen floral.`;

    beforeAll(async () => {
      const res = await post("/needs", SID_RODRIGO, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `[${RUN}] Trazabilidad apícola (IA)`,
        description: ORIGINAL,
        territory: "Quillón",
      });
      expect(res.status).toBe(201);
      const need = (await res.json()) as any;
      iaNeedId = need.id;
      needIaId = need.id;
      createdNeeds.push({ id: iaNeedId, orgId: ORG_AGRICOLA_LAS_VEGAS });
    });

    it("S-006/VT-AI-01-001: las sugerencias derivan del contenido REAL de la need (sug-1 contiene el texto propio)", async () => {
      const res = await post(`/needs/${iaNeedId}/actions/structure-with-ai`, SID_RODRIGO);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { suggestions: { suggestionId: string; text: string }[] };
      const sug1 = body.suggestions.find((s) => s.suggestionId === "sug-1");
      expect(sug1?.text).toContain(RUN); // deriva de MI descripción, no plantilla en duro
      expect(sug1?.text).toContain("Quillón");
      const sug2 = body.suggestions.find((s) => s.suggestionId === "sug-2");
      expect(sug2?.text).toContain(`[${RUN}] Trazabilidad apícola (IA)`); // deriva del título real
    });

    it("S-006/VT-AI-ARCH-003 (VT-TST-VS01-008): IA caída → 503 VT_AI_PROVIDER_UNAVAILABLE y el guardado SIGUE funcionando", async () => {
      const down = await post(`/needs/${iaNeedId}/actions/structure-with-ai`, SID_RODRIGO, undefined, {
        "x-demo-ia-caida": "1",
      });
      expect(down.status).toBe(503);
      expect(((await down.json()) as any).error.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");

      // Ruta manual intacta: guardar el borrador funciona con IA caída.
      const saved = await patch(`/needs/${iaNeedId}`, SID_RODRIGO, {
        title: `[${RUN}] Trazabilidad apícola (IA, guardada sin IA)`,
      });
      expect(saved.status).toBe(200);
    });

    it("VT-M12-RF-004/005: las dos llamadas quedan registradas, y la caída SIN consumo", async () => {
      // Proveedor y modelo ya se anotaban en el historial. El consumo no, y sin
      // él el registro no responde a lo único que un registro de consumo debe
      // responder: si conviene seguir usando este proveedor.
      //
      // Los dos tests anteriores hicieron una llamada buena y una caída. Aquí se
      // comprueba que las dos dejaron fila, y que la de la caída tiene los
      // tokens en NULL —«no lo sabemos»— y no en cero.
      //
      // La consulta va CON tenant. `ai_interaction` declara ENABLE + FORCE ROW
      // LEVEL SECURITY (0022_registro_de_ia.sql), asi que la politica
      // `organization_id = vt_current_org()` alcanza tambien a vt_migrator, su
      // dueno. Sin `vt.organization_id` fijado el SELECT no da error: devuelve
      // CERO FILAS, y el sintoma es `ok` indefinido tres lineas mas abajo.
      // El tenant es Agricola Las Vegas porque la need de S-006 la creo Rodrigo.
      const { rows } = await migrador.query(
        `SELECT outcome, provider, total_tokens, latency_ms, purpose, agent_code, prompt_version
           FROM ai_interaction
          WHERE subject_id = $1
          ORDER BY created_at ASC`,
        [iaNeedId],
      );
      const ok = rows.find((r) => r.outcome === "ok");
      const caida = rows.find((r) => r.outcome === "no_disponible");

      expect(ok, "la llamada buena tiene que dejar fila").toBeDefined();
      expect(ok!.provider).toBe("mock");
      expect(Number(ok!.latency_ms)).toBeGreaterThanOrEqual(0);

      // VT-M12-RF-003: qué agente atendió. Era el literal 'estructurar_necesidad',
      // que no cruzaba con el catálogo de ANX-09 ni con ninguna otra tabla; ahora
      // es el código del agente y `agent_code` lleva clave foránea a `ai_agent`
      // (migración 0024). Sin esto, «cuánto cuesta cada función de IA» no tiene
      // respuesta en una tabla que además no admite UPDATE.
      expect(ok!.purpose).toBe("AI-01");
      expect(ok!.agent_code).toBe("AI-01");
      expect(ok!.prompt_version).toBe("v2");

      expect(caida, "la caida tambien es una interaccion").toBeDefined();
      // NULL, no 0: el mock no consume y el proveedor caído no lo dijo.
      expect(caida!.total_tokens).toBeNull();
      expect(caida!.purpose, "una caída también dice qué función se pidió").toBe("AI-01");
    });

    it("S-006/UI-06 (VT-TST-VS01-007): apply applied_edited persiste el finalText; original_text byte a byte intacto; auditoría performed_by_ai=true con detail sin texto libre", async () => {
      const FINAL = `Síntesis editada por la persona antes de aplicar (${RUN}-editado).`;
      const res = await post(`/needs/${iaNeedId}/actions/apply-suggestion`, SID_RODRIGO, {
        suggestionId: "sug-1",
        finalText: FINAL,
        disposition: "applied_edited",
      });
      expect(res.status).toBe(200);
      const need = (await res.json()) as any;
      expect(need.description).toBe(FINAL); // el texto tal como quedó tras la edición
      expect(need.originalText).toBe(ORIGINAL); // wire

      // Byte a byte en PG (no solo el DTO).
      const fila = rows(await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT original_text, description FROM need WHERE id = $1", [iaNeedId]),
      ));
      expect(fila[0].original_text).toBe(ORIGINAL);
      expect(fila[0].description).toBe(FINAL);

      // Evento en PG: SuggestionAppliedWithEdits, performed_by_ai=false (lo
      // decide una persona: C-19, #299),
      // detail EXACTAMENTE {subjectId, suggestionId, disposition} — cero texto libre.
      const events = rows(await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query(
          `SELECT performed_by_ai, detail FROM audit_event
            WHERE subject_type = 'need' AND subject_id = $1 AND event_type = 'SuggestionAppliedWithEdits'`,
          [iaNeedId],
        ),
      ));
      expect(events).toHaveLength(1);
      expect(events[0].performed_by_ai).toBe(false);
      const detail = events[0].detail as Row;
      expect(Object.keys(detail).sort()).toEqual(["disposition", "subjectId", "suggestionId"]);
      expect(detail.disposition).toBe("applied_edited");
      expect(detail.suggestionId).toBe("sug-1");
      expect(JSON.stringify(detail)).not.toContain("editada"); // ni finalText
      expect(JSON.stringify(detail)).not.toContain("colmenas"); // ni original
    });
  });

  // ────────────────────────────────────────────────────────── S-007
  describe("S-007 — Conversión Need→Challenge (VT-M03-RF-002)", () => {
    let convNeedId: string;
    let challengeId: string;

    beforeAll(async () => {
      const res = await post("/needs", SID_RODRIGO, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `[${RUN}] Riego tecnificado en Ñiquén (conversión)`,
        description: "Borrador destinado a convertirse en desafío.",
        territory: "Ñiquén",
      });
      expect(res.status).toBe(201);
      convNeedId = ((await res.json()) as any).id;
      createdNeeds.push({ id: convNeedId, orgId: ORG_AGRICOLA_LAS_VEGAS });
    });

    it("S-007/VT-TST-VS01-009: convert transaccional — challenge con need_id, need.status=converted, 2 eventos, la need NO se borra", async () => {
      const res = await post(`/needs/${convNeedId}/actions/convert`, SID_RODRIGO, {
        title: `[${RUN}] Desafío riego Ñiquén`,
      });
      expect(res.status).toBe(201);
      const challenge = (await res.json()) as any;
      challengeId = challenge.id;
      createdChallenges.push({ id: challengeId, orgId: ORG_AGRICOLA_LAS_VEGAS });
      expect(challenge.needId).toBe(convNeedId); // vínculo trazable
      expect(challenge.status).toBe("draft");
      expect(challenge.visibility).toBe("private"); // nace no publicado

      // Evidencia física en PG bajo el tenant.
      const filas = rows(await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query(
          `SELECT (SELECT status FROM need WHERE id = $1) AS need_status,
                  (SELECT need_id FROM challenge WHERE id = $2) AS challenge_need_id`,
          [convNeedId, challengeId],
        ),
      ));
      expect(filas[0].need_status).toBe("converted");
      expect(filas[0].challenge_need_id).toBe(convNeedId);

      // Dos eventos de la conversión: ChallengeCreated + NeedConverted.
      const events = (await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query(
          `SELECT event_type FROM audit_event
            WHERE (subject_type = 'challenge' AND subject_id = $1)
               OR (subject_type = 'need' AND subject_id = $2 AND event_type = 'NeedConverted')`,
          [challengeId, convNeedId],
        ),
      ));
      expect(events.map((e) => e.event_type).sort()).toEqual(["ChallengeCreated", "NeedConverted"]);

      // La need original sigue existiendo y accesible (no se elimina).
      const needAfter = await get(`/needs/${convNeedId}`, SID_RODRIGO);
      expect(needAfter.status).toBe(200);
      expect(((await needAfter.json()) as any).status).toBe("converted");
    });

    it("S-007: repetir convert sobre la misma need → 409 VT_NEED_ALREADY_CONVERTED (y no nace un segundo desafío)", async () => {
      const res = await post(`/needs/${convNeedId}/actions/convert`, SID_RODRIGO, {});
      expect(res.status).toBe(409);
      expect(((await res.json()) as any).error.code).toBe("VT_NEED_ALREADY_CONVERTED");

      const challenges = rows(await pgTenant(ORG_AGRICOLA_LAS_VEGAS, async (t) =>
        t.query("SELECT id FROM challenge WHERE need_id = $1", [convNeedId]),
      ));
      expect(challenges).toHaveLength(1); // exactamente el de la primera conversión
    });

    // Usado por S-009 (filtro status=converted): convNeedId queda convertida.
    it("S-007 (traza para S-009): la need convertida sale del filtro draft", async () => {
      const drafts = (await (await get("/needs?status=draft", SID_RODRIGO)).json()) as { id: string }[];
      expect(drafts.some((n) => n.id === convNeedId)).toBe(false);
    });
  });

  // ────────────────────────────────────────────────────────── S-008
  describe("S-008 — Historial y auditoría (VT-SEC-AUD-001, WF-10)", () => {
    it("S-008/VT-US-0010: historial por objeto en orden cronológico; el primer evento es NeedCreated", async () => {
      // La need de S-006 acumuló: NeedCreated → NeedUpdated → SuggestionAppliedWithEdits.
      const res = await get(`/audit/need/${needIaId}`, SID_RODRIGO);
      expect(res.status).toBe(200);
      const events = (await res.json()) as { eventType: string; occurredAt: string; performedByAi: boolean }[];
      expect(events.length).toBeGreaterThanOrEqual(3);
      expect(events[0].eventType).toBe("NeedCreated");
      // Aplicar con edición es un acto de la persona (C-19, #299)…
      expect(events.some((e) => e.eventType === "SuggestionAppliedWithEdits" && !e.performedByAi)).toBe(true);
      // …y lo que SÍ hizo la IA es producir las sugerencias.
      expect(events.some((e) => e.eventType === "AiAssistanceRequested" && e.performedByAi)).toBe(true);
      const times = events.map((e) => new Date(e.occurredAt).getTime());
      expect([...times].sort((a, b) => a - b)).toEqual(times); // cronológico ascendente
    });

    it("S-008/D5 §2.2: el detail de TODOS los eventos de mis fixtures no contiene emails, nombres ni texto libre", async () => {
      for (const { id } of createdNeeds.filter((n) => n.orgId === ORG_AGRICOLA_LAS_VEGAS)) {
        const events = (await (await get(`/audit/need/${id}`, SID_RODRIGO)).json()) as {
          detail: Record<string, unknown>;
        }[];
        expect(events.length).toBeGreaterThanOrEqual(1);
        for (const ev of events) {
          const json = JSON.stringify(ev.detail);
          expect(json).not.toMatch(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i); // emails
          expect(json).not.toMatch(/María|Fuentes|Rodrigo|Pérez|Carla|Muñoz/i); // nombres
          expect(json).not.toContain(RUN); // títulos/descripciones propios (texto libre)
          expect(json).not.toMatch(/Bearer|token|secret|password/i);
        }
      }
    });

    it("S-008: el historial de un objeto de OTRA organización es inaccesible → 404 indistinguible", async () => {
      // Ya no cita VT-SEC-IAM-006 como fuente del código de respuesta: ese
      // requisito obliga a REGISTRAR auditoría suficiente y a que sea
      // «consultable por actores autorizados», y no fija ningún código HTTP.
      // La fuente del 404 es el contrato (openapi.yaml:227-246) más B3 §33.
      // `spec.md:59` dice «inaccesible», palabra que el 404 satisface igual que
      // una lista vacía, y con menos ambigüedad frente al objeto mismo.
      // María (UnACh) pide el historial de la need 52 de Agrícola: RLS no la ve.
      const res = await get(`/audit/need/${NEED_MIEL_AGRICOLA}`, SID_MARIA_UNACH);
      expect(res.status).toBe(404);
      expect(((await res.json()) as any).error.code).toBe("VT_NOT_FOUND");

      // Y el de una need creada por esta corrida en Agrícola: mismo 404.
      const propia = createdNeeds.find((n) => n.orgId === ORG_AGRICOLA_LAS_VEGAS)!;
      const res2 = await get(`/audit/need/${propia.id}`, SID_MARIA_UNACH);
      expect(res2.status).toBe(404);
      expect(((await res2.json()) as any).error.code).toBe("VT_NOT_FOUND");
    });
  });

  // ────────────────────────────────────────────────────────── S-009
  describe("S-009 — Aislamiento multi-tenant transversal (VT-SEC-TEN-001/004)", () => {
    it("S-009/B3 §33: need ajena por ID → 404 INDISTINGUIBLE de un id inexistente (mismo código y mensaje)", async () => {
      const ajena = await get(`/needs/${NEED_FRAMBUESA_UNACH}`, SID_RODRIGO); // existe, es de UnACh
      expect(ajena.status).toBe(404);
      const ajenaBody = (await ajena.json()) as any;

      const fantasma = await get("/needs/00000000-0000-4000-8000-0000000000ff", SID_RODRIGO); // no existe
      expect(fantasma.status).toBe(404);
      const fantasmaBody = (await fantasma.json()) as any;

      expect(ajenaBody.error.code).toBe(fantasmaBody.error.code);
      expect(ajenaBody.error.message).toBe(fantasmaBody.error.message); // indistinguibles
    });

    it("S-009: q= filtra por contenido dentro del tenant (solo filas propias con el marcador)", async () => {
      const res = await get(`/needs?q=${RUN}`, SID_RODRIGO);
      expect(res.status).toBe(200);
      const needs = (await res.json()) as { id: string; title: string; description: string }[];
      expect(needs.length).toBeGreaterThanOrEqual(3); // las creadas por esta corrida en Agrícola
      for (const n of needs) {
        expect(`${n.title} ${n.description}`).toContain(RUN);
      }
      expect(needs.some((n) => n.id === NEED_MIEL_AGRICOLA)).toBe(false); // el seed no lleva el marcador
    });

    it("S-009: status= filtra (converted incluye la convertida; draft no)", async () => {
      const convertedRes = await get("/needs?status=converted", SID_RODRIGO);
      expect(convertedRes.status).toBe(200);
      const converted = (await convertedRes.json()) as { id: string }[];
      const convNeed = createdNeeds.find((n) => n.orgId === ORG_AGRICOLA_LAS_VEGAS && converted.some((c) => c.id === n.id));
      expect(convNeed).toBeTruthy(); // la de S-007 aparece bajo converted
      const drafts = (await (await get("/needs?status=draft", SID_RODRIGO)).json()) as { id: string }[];
      expect(drafts.some((n) => n.id === convNeed!.id)).toBe(false);
    });

    it("S-009/CF3-3: status inválido → 400 VT_VALIDATION_FAILED (no lista vacía silenciosa)", async () => {
      const res = await get("/needs?status=colombiana", SID_RODRIGO);
      expect(res.status).toBe(400);
      expect(((await res.json()) as any).error.code).toBe("VT_VALIDATION_FAILED");
    });
  });

  // ────────────────────────────────────────────────────────── R-2 (contraste)
  describe("R-2 — contraste de roles en /admin/memberships (sin crear membresías)", () => {
    it("R-2: representante_empresarial (Rodrigo) → 403 VT_AUTH_FORBIDDEN en GET /admin/memberships", async () => {
      const res = await get("/admin/memberships", SID_RODRIGO);
      expect(res.status).toBe(403);
      const body = (await res.json()) as any;
      expect(body.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(JSON.stringify(body)).not.toMatch(/Rodrigo|Pérez|@/i); // sin PII en el error
    });

    it("R-2: gestora institucional (María/UnACh) lista SU organización — sin filas de Agrícola", async () => {
      const res = await get("/admin/memberships", SID_MARIA_UNACH);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { membershipId: string }[];
      expect(body.some((m) => m.membershipId === MEMBERSHIP_MARIA_UNACH)).toBe(true);
      expect(body.some((m) => m.membershipId === MEMBERSHIP_RODRIGO_AGRICOLA)).toBe(false);
    });
  });
});
