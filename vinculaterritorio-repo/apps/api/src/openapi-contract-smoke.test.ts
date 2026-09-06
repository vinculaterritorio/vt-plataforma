import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  NEED_MIEL_AGRICOLA,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UNACH,
  RODRIGO_VT_IDENTITY,
} from "./mocks/mock-corpus";

const PERSON_CARLA = "00000000-0000-4000-8000-000000000023";

describe("OpenAPI contract smoke: endpoint por endpoint", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sessionService: SessionService;
  let migrator: Pool;

  const SID_MARIA = "cccc1111-2222-4333-8444-555555550001";
  const SID_RODRIGO = "cccc1111-2222-4333-8444-555555550002";
  const SID_CARLA = "cccc1111-2222-4333-8444-555555550003";

  let createdNeedId = "";
  let createdChallengeId = "";
  let createdDocId = "";
  let managedMembershipId = "";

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
    });

    migrator = new Pool({
      connectionString: "postgresql://vt_migrator@127.0.0.1:55432/vt_dev",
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
      if (createdChallengeId) {
        await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [ORG_AGRICOLA_LAS_VEGAS]);
        await migrator.query("DELETE FROM challenge WHERE id = $1", [createdChallengeId]);
      }
      if (createdNeedId) {
        await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [ORG_AGRICOLA_LAS_VEGAS]);
        await migrator.query("DELETE FROM need WHERE id = $1", [createdNeedId]);
      }
      if (managedMembershipId) {
        await migrator.query("DELETE FROM membership WHERE id = $1", [managedMembershipId]);
      }
      await migrator.query("UPDATE person SET deactivated_at = NULL WHERE id = $1", [PERSON_CARLA]);
    } finally {
      await migrator.end();
      await app.close();
      await closePool();
    }
  });

  const send = (method: string, path: string, sid?: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const ok = (status: number, allowed: number[]) => {
    expect(allowed.includes(status)).toBe(true);
  };

  it("recorre todos los endpoints del contrato con estados esperados", async () => {
    // Session/Auth
    ok((await send("GET", "/auth/providers")).status, [200]);
    ok((await send("GET", "/auth/login")).status, [302]);
    ok((await send("GET", "/auth/callback")).status, [400]);
    ok((await send("GET", "/auth/logout")).status, [302]);
    ok((await send("GET", "/auth/status", SID_RODRIGO)).status, [200]);
    ok((await send("GET", "/session", SID_RODRIGO)).status, [200]);

    // Context
    ok((await send("GET", "/contexts", SID_RODRIGO)).status, [200]);
    ok(
      (await send("POST", "/contexts/actions/activate", SID_RODRIGO, {
        membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      })).status,
      [200],
    );

    // Needs base and creation
    ok((await send("GET", "/needs", SID_RODRIGO)).status, [200]);
    const createdNeedRes = await send("POST", "/needs", SID_RODRIGO, {
      title: `Smoke contrato ${Date.now().toString(36)}`,
      description: "Cobertura endpoint a endpoint",
    });
    ok(createdNeedRes.status, [201]);
    createdNeedId = ((await createdNeedRes.json()) as { id: string }).id;

    ok((await send("GET", `/needs/${createdNeedId}`, SID_RODRIGO)).status, [200]);
    ok(
      (await send("PATCH", `/needs/${createdNeedId}`, SID_RODRIGO, {
        description: "Guardado progresivo",
      })).status,
      [200],
    );

    ok((await send("POST", `/needs/${NEED_MIEL_AGRICOLA}/actions/structure-with-ai`, SID_RODRIGO)).status, [200, 503]);
    ok(
      (await send("POST", `/needs/${createdNeedId}/actions/apply-suggestion`, SID_RODRIGO, {
        suggestionId: "sug-1",
        finalText: "Texto final aplicado por persona",
        disposition: "applied_edited",
      })).status,
      [200],
    );

    const convertRes = await send("POST", `/needs/${createdNeedId}/actions/convert`, SID_RODRIGO, {
      title: "Desafío de smoke contractual",
      objective: "Verificar endpoint /challenges",
    });
    ok(convertRes.status, [201]);
    createdChallengeId = ((await convertRes.json()) as { id: string }).id;

    // Documents
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(Buffer.from("smoke docs", "utf8"))], { type: "text/plain" }), "smoke.txt");
    const upload = await fetch(`${baseUrl}/api/v1/needs/${NEED_MIEL_AGRICOLA}/documents`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_RODRIGO}` },
      body: form,
    });
    ok(upload.status, [201]);
    createdDocId = ((await upload.json()) as { id: string }).id;

    ok((await send("GET", `/needs/${NEED_MIEL_AGRICOLA}/documents`, SID_RODRIGO)).status, [200]);
    ok((await send("GET", `/needs/${NEED_MIEL_AGRICOLA}/documents/${createdDocId}/content`, SID_RODRIGO)).status, [200]);

    // Challenges
    ok((await send("GET", "/challenges", SID_RODRIGO)).status, [200]);
    ok((await send("GET", `/challenges/${createdChallengeId}`, SID_RODRIGO)).status, [200]);
    ok((await send("PATCH", `/challenges/${createdChallengeId}`, SID_RODRIGO, { title: "Challenge actualizado" })).status, [200]);

    // Admin memberships and persons (org-admin)
    ok((await send("GET", "/admin/memberships", SID_MARIA)).status, [200]);
    const createMembership = await send("POST", "/admin/memberships", SID_MARIA, {
      vtIdentityId: CARLA_VT_IDENTITY,
      role: "representante_empresarial",
    });
    ok(createMembership.status, [200, 201, 409]);
    if (createMembership.status === 200 || createMembership.status === 201) {
      managedMembershipId = ((await createMembership.json()) as { membershipId: string }).membershipId;
    } else {
      const list = (await (await send("GET", "/admin/memberships", SID_MARIA)).json()) as Array<{
        membershipId: string;
        vtIdentityId: string;
      }>;
      managedMembershipId = list.find((m) => m.vtIdentityId === CARLA_VT_IDENTITY)?.membershipId ?? "";
    }

    ok((await send("POST", `/admin/memberships/${managedMembershipId}/actions/revoke`, SID_MARIA)).status, [200, 409]);
    ok((await send("POST", `/admin/memberships/${managedMembershipId}/actions/reactivate`, SID_MARIA)).status, [200, 409]);
    ok((await send("PATCH", `/admin/memberships/${managedMembershipId}/role`, SID_MARIA, { role: "representante_empresarial" })).status, [200, 409]);

    ok((await send("GET", "/admin/persons?q=ca", SID_MARIA)).status, [200]);

    // Platform-admin
    ok((await send("GET", "/admin/platform", SID_MARIA)).status, [200]);
    ok((await send("POST", "/admin/platform/actions/claim", SID_MARIA)).status, [200, 409]);

    ok((await send("GET", "/admin/organizations", SID_MARIA)).status, [200]);
    const createdOrg = await send("POST", "/admin/organizations", SID_MARIA, {
      legalName: `Org Smoke ${Date.now().toString(36)}`,
      kind: "empresa",
    });
    ok(createdOrg.status, [201]);
    const org = (await createdOrg.json()) as { organizationId: string };
    ok((await send("POST", `/admin/organizations/${org.organizationId}/actions/act-as`, SID_MARIA)).status, [200]);

    // Persons directory and disable/enable
    ok((await send("GET", "/admin/persons/directory", SID_MARIA)).status, [200]);
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/deactivate`, SID_MARIA)).status, [200, 409]);
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/reactivate`, SID_MARIA)).status, [200, 409]);

    // Indicators and audit
    ok((await send("GET", "/indicators/snapshot", SID_RODRIGO)).status, [200]);
    ok((await send("GET", `/audit/need/${createdNeedId}`, SID_RODRIGO)).status, [200]);

    // cleanup org created in test
    await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [org.organizationId]);
    await migrator.query("DELETE FROM audit_event WHERE organization_id = $1", [org.organizationId]);
    await migrator.query("DELETE FROM organization WHERE id = $1", [org.organizationId]);
  });
});
