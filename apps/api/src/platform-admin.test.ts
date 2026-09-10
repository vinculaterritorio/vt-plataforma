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

describe("C-16: platform_admin (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  let migrator: Pool;
  let priorPlatformAdmins: string[] = [];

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
      connectionString: process.env.DATABASE_MIGRATION_URL,
      max: 1,
    });
    await migrator.query("SELECT pg_advisory_lock(909001)");
    try {
      const prior = await migrator.query("SELECT vt_identity_id FROM platform_admin");
      priorPlatformAdmins = prior.rows.map((r: { vt_identity_id: string }) => String(r.vt_identity_id));
      await migrator.query("DELETE FROM platform_admin");
      await migrator.query(
        "INSERT INTO platform_admin (vt_identity_id, granted_at) VALUES ($1, now())",
        [MARIA_VT_IDENTITY],
      );
    } finally {
      await migrator.query("SELECT pg_advisory_unlock(909001)");
    }
  });

  afterAll(async () => {
    try {
      await migrator.query(`UPDATE person SET deactivated_at = NULL WHERE id = $1`, [PERSON_CARLA]);
      await migrator.query("DELETE FROM platform_admin");
      for (const id of priorPlatformAdmins) {
        await migrator.query(
          "INSERT INTO platform_admin (vt_identity_id, granted_at) VALUES ($1, now()) ON CONFLICT (vt_identity_id) DO NOTHING",
          [id],
        );
      }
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

  it("anónimo GET/PATCH/DELETE por id → 401 VT_AUTH_REQUIRED", async () => {
    const fake = "00000000-0000-4000-8000-000000000099";
    for (const [method, path] of [
      ["GET", `/admin/organizations/${fake}`],
      ["PATCH", `/admin/organizations/${fake}`],
      ["DELETE", `/admin/organizations/${fake}`],
    ] as const) {
      const res = await fetch(`${baseUrl}/api/v1${path}`, {
        method,
        headers: method === "PATCH" ? { "content-type": "application/json" } : undefined,
        body: method === "PATCH" ? JSON.stringify({ description: "x" }) : undefined,
      });
      expect(res.status, method).toBe(401);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe("VT_AUTH_REQUIRED");
    }
  });

  it("(2) María con grant → session.platformAdmin y lista de orgs", async () => {
    const session = await (await get("/session", SID_MARIA)).json();
    expect(session.platformAdmin).toBe(true);

    const res = await get("/admin/organizations?take=100", SID_MARIA);
    expect(res.status).toBe(200);
    const listed = (await res.json()) as { organizations: { id: string }[]; total: number };
    expect(listed.organizations.map((o) => o.id)).toContain(ORG_UNACH);
    expect(listed.organizations.map((o) => o.id)).toContain(ORG_AGRICOLA_LAS_VEGAS);
    expect(typeof listed.total).toBe("number");
  });

  it("platform admin sin membresía lista organizaciones (C-16 JIT)", async () => {
    await sessionService.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
    });
    try {
      const res = await get("/admin/organizations?take=100", SID_MARIA);
      expect(res.status).toBe(200);
      const listed = (await res.json()) as { organizations: unknown[]; total: number };
      expect(Array.isArray(listed.organizations)).toBe(true);
      expect(typeof listed.total).toBe("number");
    } finally {
      await sessionService.registerFixture(SID_MARIA, {
        identityId: MARIA_VT_IDENTITY,
        displayName: "María Fuentes",
        organizationId: ORG_UNACH,
        membershipId: "00000000-0000-4000-8000-000000000011",
        role: "gestor_institucional",
      });
    }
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
    const token = `${Date.now().toString(36)}${Math.random().toString(36)}`.replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase();
    const name = `Org ${token}`;
    const abbreviation = token.slice(0, 4);
    const body = {
      name,
      kind: "empresa" as const,
      abbreviation,
      region: "Ñuble",
    };

    const denied = await post("/admin/organizations", SID_RODRIGO, body);
    expect(denied.status).toBe(403);

    const bad = await post("/admin/organizations", SID_MARIA, { ...body, kind: "gore" });
    expect(bad.status).toBe(400);
    const badJson = (await bad.json()) as { error: { code: string } };
    expect(badJson.error.code).toBe("VT_VALIDATION_FAILED");
    expect(JSON.stringify(badJson)).not.toMatch(/gore|super_admin/i);
    const leftover = await migrator.query(`SELECT 1 FROM organization WHERE name = $1`, [name]);
    expect(leftover.rowCount).toBe(0);

    const res = await post("/admin/organizations", SID_MARIA, body);
    expect(res.status).toBe(201);
    const created = (await res.json()) as {
      id: string;
      name: string;
      kind: string;
      abbreviation: string;
      region: string;
      createdAt: string;
    };
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(created.name).toBe(name);
    expect(created.kind).toBe("empresa");
    expect(created.abbreviation).toBe(abbreviation);
    expect(created.region).toBe("Ñuble");
    expect(Number.isFinite(Date.parse(created.createdAt))).toBe(true);

    const listed = (await (await get("/admin/organizations?take=100", SID_MARIA)).json()) as {
      organizations: { id: string }[];
      total: number;
    };
    expect(listed.organizations.map((o) => o.id)).toContain(created.id);

    const pg = await migrator.query(
      `SELECT legal_name, kind FROM organization WHERE id = $1`,
      [created.id],
    );
    expect(pg.rows[0]?.legal_name).toBe(name);
    expect(pg.rows[0]?.kind).toBe("empresa");
    const members = await migrator.query(
      `SELECT count(*)::int AS n FROM membership WHERE organization_id = $1`,
      [created.id],
    );
    expect(members.rows[0]?.n).toBe(0);

    await migrator.query("BEGIN");
    await migrator.query(`SELECT set_config('vt.organization_id', $1, true)`, [created.id]);
    await migrator.query(`DELETE FROM audit_event WHERE organization_id = $1`, [created.id]);
    await migrator.query(`DELETE FROM organization WHERE id = $1`, [created.id]);
    await migrator.query("COMMIT");
  });

  it("(8) CBR2-1: gestor con membresía no se auto-otorga", async () => {
    await sessionService.registerFixture(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: "00000000-0000-4000-8000-000000000011",
      role: "gestor_institucional",
    });
    await migrator.query(
      `DELETE FROM membership
        WHERE vt_identity_id = $1 AND organization_id = $2
          AND role = 'representante_empresarial'`,
      [MARIA_VT_IDENTITY, ORG_AGRICOLA_LAS_VEGAS],
    );
    const res = await post("/admin/memberships", SID_MARIA, {
      vtIdentityId: MARIA_VT_IDENTITY,
      role: "representante_empresarial",
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("VT_CONFLICT");
  });

  it("(9) C-16 act-as: platform admin puede auto-asignarse un rol de catálogo", async () => {
    const token = `${Date.now().toString(36)}${Math.random().toString(36)}`
      .replace(/[^a-z0-9]/gi, "")
      .slice(-8)
      .toUpperCase();
    const createdRes = await post("/admin/organizations", SID_MARIA, {
      name: `Org ${token}`,
      kind: "empresa",
      abbreviation: token.slice(0, 4),
      region: "Ñuble",
    });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as { id: string };
    const SID_ACTAS = "bbbb1111-2222-4333-8444-555555550009";
    await sessionService.registerFixture(SID_ACTAS, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: created.id,
    });
    try {
      const granted = await post("/admin/memberships", SID_ACTAS, {
        vtIdentityId: MARIA_VT_IDENTITY,
        role: "representante_empresarial",
      });
      expect(granted.status).toBe(201);
      const row = (await granted.json()) as { membershipId: string; role: string; status: string };
      expect(row.role).toBe("representante_empresarial");
      expect(row.status).toBe("active");
      expect(row.membershipId).toMatch(/^[0-9a-f-]{36}$/i);

      const activated = await post("/contexts/actions/activate", SID_ACTAS, {
        membershipId: row.membershipId,
      });
      expect(activated.status).toBe(200);
      const session = (await activated.json()) as {
        activeContext: { membershipId: string; role: string } | null;
      };
      expect(session.activeContext?.membershipId).toBe(row.membershipId);
      expect(session.activeContext?.role).toBe("representante_empresarial");

      const createdNeed = await post("/needs", SID_ACTAS, {
        title: "Pérdidas postcosecha en Chillán",
        description: "Borrador privado de la empresa. Guardar no publica.",
      });
      expect(createdNeed.status).toBe(201);
      const need = (await createdNeed.json()) as {
        id: string;
        status: string;
        visibility: string;
      };
      expect(need.status).toBe("draft");
      expect(need.visibility).toBe("private");
      expect(JSON.stringify(need)).not.toMatch(/organizationId/i);

      const listed = await get("/needs", SID_ACTAS);
      expect(listed.status).toBe(200);
      const mine = (await listed.json()) as { id: string }[];
      expect(mine.map((n) => n.id)).toContain(need.id);

      const alien = await get(`/needs/${need.id}`, SID_RODRIGO);
      expect(alien.status).toBe(404);
    } finally {
      await migrator.query("BEGIN");
      await migrator.query("SELECT set_config('vt.organization_id', $1, true)", [created.id]);
      await migrator.query("DELETE FROM need WHERE organization_id = $1", [created.id]);
      await migrator.query("DELETE FROM audit_event WHERE organization_id = $1", [created.id]);
      await migrator.query("DELETE FROM membership WHERE organization_id = $1", [created.id]);
      await migrator.query("DELETE FROM organization WHERE id = $1", [created.id]);
      await migrator.query("COMMIT");
    }
  });
});
