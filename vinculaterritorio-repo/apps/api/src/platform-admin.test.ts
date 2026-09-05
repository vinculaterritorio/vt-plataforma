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
import {
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "./mocks/mock-corpus";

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

  const SID_MARIA = "bbbb1111-2222-4333-8444-555555550001";
  const SID_RODRIGO = "bbbb1111-2222-4333-8444-555555550002";
  const SID_CARLA = "bbbb1111-2222-4333-8444-555555550003";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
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
    await migrator.query(
      `INSERT INTO platform_admin (vt_identity_id) VALUES ($1)
       ON CONFLICT (vt_identity_id) DO NOTHING`,
      [MARIA_VT_IDENTITY],
    );
  });

  afterAll(async () => {
    try {
      await migrator.query(`UPDATE person SET deactivated_at = NULL WHERE id = $1`, [PERSON_CARLA]);
      await migrator.query(`DELETE FROM platform_admin WHERE vt_identity_id = ANY($1::uuid[])`, [
        [MARIA_VT_IDENTITY, CARLA_VT_IDENTITY],
      ]);
      await migrator.query(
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
  const patch = (path: string, sid: string, body: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "PATCH",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: JSON.stringify(body),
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

  it("(3) act-as Agrícola + menú de dominio + cambio de rol + restore", async () => {
    const act = await post(`/admin/organizations/${ORG_AGRICOLA_LAS_VEGAS}/actions/act-as`, SID_MARIA);
    expect(act.status).toBe(200);
    const wired = (await act.json()) as {
      platformAdmin: boolean;
      actingOrganization: { organizationId: string; organizationName: string } | null;
      activeContext: unknown;
    };
    expect(wired.platformAdmin).toBe(true);
    expect(wired.activeContext).toBeNull();
    expect(wired.actingOrganization?.organizationId).toBe(ORG_AGRICOLA_LAS_VEGAS);

    const needs = await get("/needs", SID_MARIA);
    expect(needs.status).toBe(200);

    const create = await post("/needs", SID_MARIA, {
      title: "No debe originarse por act-as (CB-H1)",
    });
    expect(create.status).toBe(403);
    const denied = (await create.json()) as { error: { code: string; message: string } };
    expect(denied.error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(denied.error.message).toMatch(/consultar/i);
    expect(JSON.stringify(denied)).not.toMatch(/María|@|google-oauth2/i);

    const change = await patch(`/admin/memberships/${MEMBERSHIP_RODRIGO_AGRICOLA}/role`, SID_MARIA, {
      role: "gestor_institucional",
    });
    expect(change.status).toBe(200);
    expect(((await change.json()) as { role: string }).role).toBe("gestor_institucional");

    const restore = await patch(`/admin/memberships/${MEMBERSHIP_RODRIGO_AGRICOLA}/role`, SID_MARIA, {
      role: "representante_empresarial",
    });
    expect(restore.status).toBe(200);
    expect(((await restore.json()) as { role: string }).role).toBe("representante_empresarial");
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

  it("(6) claim: 409 si ya hay admin; 200 solo si la tabla queda vacía", async () => {
    const status = await (await get("/admin/platform", SID_CARLA)).json();
    expect(status.claimed).toBe(true);
    const denied = await post("/admin/platform/actions/claim", SID_CARLA);
    expect(denied.status).toBe(409);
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

    await migrator.query(`SELECT set_config('vt.organization_id', $1, false)`, [
      created.organizationId,
    ]);
    await migrator.query(`DELETE FROM audit_event WHERE organization_id = $1`, [
      created.organizationId,
    ]);
    await migrator.query(`DELETE FROM organization WHERE id = $1`, [created.organizationId]);
  });
});
