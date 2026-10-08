/**
 * Personas: el correo se ve, y a quien entró sin organización se le puede dar una.
 *
 * HTTP real + PG real, el patrón de la casa. Inserta SU PROPIA persona —una que
 * acaba de registrarse con Google y no pertenece a ninguna parte— y limpia sólo
 * lo que insertó.
 *
 * Lo que estos casos protegen, en una frase cada uno: que el correo que dio el
 * proveedor llegue hasta la pantalla; que quien no administra la plataforma no
 * pueda ni mirar ni asignar; que asignar dos veces no plante dos membresías; y
 * que asignar una organización nueva no se lleve por delante las que ya había.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool, withTx, withTenantContext } from "@vt/auth";
import { AppModule } from "./app.module";
import { comoIdentidad, enOrganizacion } from "./pruebas/en-organizacion";
import {
  ORG_UNACH,
  ORG_UBB,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** La recién llegada. Ids propios de este archivo para no pisar el corpus. */
const PERSON_NUEVA = "00000000-0000-4000-8000-0000000009a1";
const IDENTIDAD_NUEVA = "00000000-0000-4000-8000-0000000009a2";
const CORREO_NUEVA = "maria.gonzalez@ejemplo.cl";
const SUB_NUEVA = "google-oauth2|nueva-sin-organizacion";
/** Una organización que no existe, para el caso del identificador inventado. */
const ORG_FANTASMA = "00000000-0000-4000-8000-0000000009ff";

describe("Personas: correo visible y asignación de organización (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrator: Pool;

  const SID_MARIA = "cccc1111-2222-4333-8444-5555555509a1";
  const SID_RODRIGO = "cccc1111-2222-4333-8444-5555555509a2";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    const sessionService = app.get(SessionService);

    // María administra la plataforma; Rodrigo no. Los dos con sesión real.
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

    migrator = new Pool({ connectionString: URL_MIGRADOR, max: 1 });

    await migrator.query("SELECT pg_advisory_lock(909002)");
    try {
      await migrator.query(
        `INSERT INTO platform_admin (vt_identity_id, granted_at) VALUES ($1, now())
         ON CONFLICT DO NOTHING`,
        [MARIA_VT_IDENTITY],
      );
    } finally {
      await migrator.query("SELECT pg_advisory_unlock(909002)");
    }

    // La persona que acaba de entrar con Google: identidad y correo, cero
    // membresías. Es el estado que esta pantalla tenía que saber resolver.
    await limpiar();
    await migrator.query(
      `INSERT INTO person (id, full_name) VALUES ($1, 'María González')`,
      [PERSON_NUEVA],
    );
    await migrator.query(
      `INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`,
      [IDENTIDAD_NUEVA, PERSON_NUEVA],
    );
    await migrator.query(
      `INSERT INTO authentication_identity (vt_identity_id, provider, subject, email, email_verified)
       VALUES ($1, 'google', $2, $3, true)`,
      [IDENTIDAD_NUEVA, SUB_NUEVA, CORREO_NUEVA],
    );
  });

  async function limpiar() {
    await migrator.query(`DELETE FROM audit_event WHERE subject_id IN (
        SELECT id FROM membership WHERE vt_identity_id = $1)`, [IDENTIDAD_NUEVA])
      .catch(() => undefined);
    // Una vez por organización (0073, #254): membership se borra sólo con el
    // inquilino de su organización; sin él, cero filas y sin error, y la
    // siguiente corrida encontraría la asignación ya hecha. Y desde la 0075
    // (#263) tampoco se LEE sin autoridad: las organizaciones de la persona se
    // buscan con su identidad.
    const orgs = await comoIdentidad<{ organization_id: string }>(
      migrator,
      IDENTIDAD_NUEVA,
      `SELECT DISTINCT organization_id FROM membership WHERE vt_identity_id = $1`,
      [IDENTIDAD_NUEVA],
    );
    for (const { organization_id } of orgs.rows) {
      await enOrganizacion(
        migrator,
        organization_id,
        `DELETE FROM membership WHERE vt_identity_id = $1 AND organization_id = $2`,
        [IDENTIDAD_NUEVA, organization_id],
      );
    }
    await migrator.query(`DELETE FROM authentication_identity WHERE vt_identity_id = $1`, [
      IDENTIDAD_NUEVA,
    ]);
    await migrator.query(`DELETE FROM vt_identity WHERE id = $1`, [IDENTIDAD_NUEVA]);
    await migrator.query(`DELETE FROM person WHERE id = $1`, [PERSON_NUEVA]);
  }

  afterAll(async () => {
    try {
      await limpiar();
      await migrator.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [
        MARIA_VT_IDENTITY,
      ]);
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

  type Persona = {
    personId: string;
    fullName: string;
    email: string | null;
    memberships: { organizationId: string; organizationName: string; organizationKind: string; role: string }[];
  };
  const directorio = async (sid: string): Promise<Persona[]> =>
    (await (await get("/admin/persons/directory", sid)).json()) as Persona[];

  // ─────────────────────────────────────────────────────────── el correo
  it("(1) el correo que dio Google llega al directorio, sin duplicarlo en person", async () => {
    const yo = (await directorio(SID_MARIA)).find((p) => p.personId === PERSON_NUEVA);
    expect(yo, "la persona recién registrada no aparece en el directorio").toBeDefined();
    expect(yo!.email).toBe(CORREO_NUEVA);

    // Y no se ha copiado a `person`: la fuente sigue siendo el mecanismo de
    // acceso. Si alguien añade una columna paralela, este caso se entera.
    const cols = await migrator.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'person' AND column_name = 'email'`,
    );
    expect(cols.rows.length, "el correo se duplicó en person").toBe(0);
  });

  it("(2) quien administra la plataforma ve nombre y correo juntos", async () => {
    const res = await get("/admin/persons/directory", SID_MARIA);
    expect(res.status).toBe(200);
    const yo = (await res.json() as Persona[]).find((p) => p.personId === PERSON_NUEVA)!;
    expect(yo.fullName).toBe("María González");
    expect(yo.email).toBe(CORREO_NUEVA);
  });

  it("(3) sin organización se dice con una lista vacía, no con un marcador inventado", async () => {
    const yo = (await directorio(SID_MARIA)).find((p) => p.personId === PERSON_NUEVA)!;
    expect(yo.memberships).toEqual([]);
  });

  // ────────────────────────────────────────────────────────── la asignación
  it("(4) se le asigna una organización existente y (5) la membresía queda escrita", async () => {
    const res = await post(`/admin/persons/${PERSON_NUEVA}/actions/assign-organization`, SID_MARIA, {
      organizationId: ORG_UBB,
      role: "gestor_institucional",
    });
    const body = (await res.json()) as { resultado: string; organizationId: string; membershipId: string };
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.resultado).toBe("creada");
    expect(body.organizationId).toBe(ORG_UBB);

    const filas = await comoIdentidad(
      migrator,
      IDENTIDAD_NUEVA,
      `SELECT organization_id, role, status FROM membership WHERE vt_identity_id = $1`,
      [IDENTIDAD_NUEVA],
    );
    expect(filas.rows.length).toBe(1);
    expect(filas.rows[0].organization_id).toBe(ORG_UBB);
    expect(filas.rows[0].status).toBe("active");

    // Y la pantalla lo refleja: organización, tipo y rol resueltos.
    const yo = (await directorio(SID_MARIA)).find((p) => p.personId === PERSON_NUEVA)!;
    expect(yo.memberships.length).toBe(1);
    expect(yo.memberships[0].organizationId).toBe(ORG_UBB);
    expect(yo.memberships[0].organizationKind).toBeTruthy();
    expect(yo.memberships[0].role).toBe("gestor_institucional");
  });

  it("(6) repetir la misma asignación no planta una segunda fila", async () => {
    const res = await post(`/admin/persons/${PERSON_NUEVA}/actions/assign-organization`, SID_MARIA, {
      organizationId: ORG_UBB,
      role: "gestor_institucional",
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { resultado: string }).resultado).toBe("ya_existia");

    const filas = await comoIdentidad(
      migrator,
      IDENTIDAD_NUEVA,
      `SELECT count(*)::int AS n FROM membership
        WHERE vt_identity_id = $1 AND organization_id = $2 AND role = 'gestor_institucional'`,
      [IDENTIDAD_NUEVA, ORG_UBB],
    );
    expect(filas.rows[0].n).toBe(1);
  });

  it("(10) asignar otra organización SUMA: la anterior sigue ahí", async () => {
    // #333 (0085): a la UnACh, una universidad, se entra como gestor
    // institucional. Con representante_empresarial la asignación es 400.
    const res = await post(`/admin/persons/${PERSON_NUEVA}/actions/assign-organization`, SID_MARIA, {
      organizationId: ORG_UNACH,
      role: "gestor_institucional",
    });
    expect(res.status).toBe(200);

    const filas = await comoIdentidad(
      migrator,
      IDENTIDAD_NUEVA,
      `SELECT organization_id FROM membership
        WHERE vt_identity_id = $1 AND status = 'active' ORDER BY organization_id`,
      [IDENTIDAD_NUEVA],
    );
    const orgs = filas.rows.map((r: { organization_id: string }) => r.organization_id);
    expect(orgs).toContain(ORG_UBB);
    expect(orgs).toContain(ORG_UNACH);
    expect(orgs.length).toBe(2);
  });

  // ──────────────────────────────────────────────────────── la autorización
  it("(7) quien no administra la plataforma no lista ni asigna: 403 las dos veces", async () => {
    const lista = await get("/admin/persons/directory", SID_RODRIGO);
    expect(lista.status).toBe(403);

    const asignar = await post(
      `/admin/persons/${PERSON_NUEVA}/actions/assign-organization`,
      SID_RODRIGO,
      { organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "representante_empresarial" },
    );
    expect(asignar.status).toBe(403);

    // (9) El 403 no es un oráculo: ni nombres, ni correos, ni identificadores
    // de nadie. Es la misma regla que ya protege el resto del panel.
    const cuerpo = JSON.stringify(await asignar.json());
    expect(cuerpo).not.toMatch(/González|ejemplo\.cl|@/);

    // Y no ha escrito nada en la organización de Rodrigo por el camino. Con
    // la identidad (0075): sin ella este cero sería vacío, no una medida.
    const filas = await comoIdentidad(
      migrator,
      IDENTIDAD_NUEVA,
      `SELECT count(*)::int AS n FROM membership
        WHERE vt_identity_id = $1 AND organization_id = $2`,
      [IDENTIDAD_NUEVA, ORG_AGRICOLA_LAS_VEGAS],
    );
    expect(filas.rows[0].n).toBe(0);
  });

  it("(8) una organización que no existe se rechaza con 404, no con un 500", async () => {
    const res = await post(`/admin/persons/${PERSON_NUEVA}/actions/assign-organization`, SID_MARIA, {
      organizationId: ORG_FANTASMA,
      role: "gestor_institucional",
    });
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("VT_NOT_FOUND");
  });

  it("(8b) un rol fuera del catálogo se rechaza antes de tocar la base", async () => {
    const res = await post(`/admin/persons/${PERSON_NUEVA}/actions/assign-organization`, SID_MARIA, {
      organizationId: ORG_UBB,
      role: "superadministrador",
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      "VT_VALIDATION_FAILED",
    );
  });

  it("(8c) una persona que no existe se rechaza con 404", async () => {
    const res = await post(
      `/admin/persons/00000000-0000-4000-8000-0000000009fe/actions/assign-organization`,
      SID_MARIA,
      { organizationId: ORG_UBB, role: "gestor_institucional" },
    );
    expect(res.status).toBe(404);
  });

  it("(9b) la operación queda auditada en la organización afectada, y sin PII", async () => {
    /*
     * La consulta va BAJO EL TENANT de la organización afectada, no con el
     * migrador a pelo: `audit_event` lleva FORCE ROW LEVEL SECURITY, así que
     * sin contexto devuelve cero filas aunque el evento esté escrito —y una
     * prueba que lee cero y concluye «no se auditó» acusa al código de un
     * defecto que es suyo—. Mismo patrón que `admin-memberships.test.ts`.
     */
    const eventos = (await withTx((tx) =>
      withTenantContext(
        tx,
        { organizationId: ORG_UBB } as never,
        async (t) =>
          (await t.query(
            `SELECT ae.event_type, ae.organization_id, ae.detail::text AS detalle
               FROM audit_event ae
               JOIN membership m ON ae.subject_id = m.id
              WHERE m.vt_identity_id = $1 AND m.organization_id = $2
              ORDER BY ae.id DESC LIMIT 1`,
            [IDENTIDAD_NUEVA, ORG_UBB],
          )) as unknown as { event_type: string; organization_id: string; detalle: string }[],
      ),
    )) as { event_type: string; organization_id: string; detalle: string }[];

    expect(eventos.length, "no se registró el evento de la asignación").toBe(1);
    expect(eventos[0].event_type).toBe("MembershipCreated");
    expect(eventos[0].organization_id).toBe(ORG_UBB);
    // Identificadores sí; nombre y correo no (data/privacidad.md §2).
    expect(eventos[0].detalle).not.toMatch(/González|ejemplo\.cl/);
  });
});
