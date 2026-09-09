import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  ORG_ST_NUBLE,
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
  const SID_REGIONAL = "cccc1111-2222-4333-8444-555555550004";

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

    await sessionService.registerFixture(SID_REGIONAL, {
      identityId: MARIA_VT_IDENTITY, displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE, membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
    migrator = new Pool({
      connectionString: process.env.DATABASE_MIGRATION_URL,
      max: 1,
    });
    await migrator.query("SELECT pg_advisory_lock(909001)");
    try {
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
      if (createdChallengeId) {
        await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [ORG_AGRICOLA_LAS_VEGAS]);
        await migrator.query("DELETE FROM challenge WHERE id = $1", [createdChallengeId]);
      }
      if (createdNeedId) {
        await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [ORG_AGRICOLA_LAS_VEGAS]);
        await migrator.query("DELETE FROM challenge WHERE need_id = $1", [createdNeedId]);
        await migrator.query("DELETE FROM need WHERE id = $1", [createdNeedId]);
      }
      if (managedMembershipId) {
        await migrator.query("DELETE FROM membership WHERE id = $1", [managedMembershipId]);
      }
      await migrator.query("UPDATE person SET deactivated_at = NULL WHERE id = $1", [PERSON_CARLA]);
    } finally {
      await migrator?.end();
      await app?.close();
      await closePool();
    }
  });

  const send = async (method: string, path: string, sid?: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(sid ? { cookie: `vt_sid=${sid}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    await validateResponse(method, path, response);
    return response;
  };

  const ok = (status: number, allowed: number[]) => {
    expect(status, `HTTP esperado ${allowed.join("|")}`).toBeOneOf(allowed);
  };

  const document = parse(readFileSync(resolve(__dirname, "../../../../specs/001-vs01/contracts/openapi.yaml"), "utf8"));
  const dereference = (schema: any): any => schema?.$ref
    ? schema.$ref.slice(2).split("/").reduce((value: any, key: string) => value[key], document) : schema;
  const validateSchema = (value: any, raw: any, label: string): void => {
    const schema = dereference(raw);
    if (!schema || (value === null && schema.nullable)) return;
    if (schema.enum) expect(schema.enum, label).toContain(value);
    if (schema.type === "object") {
      expect(value, label).toBeTypeOf("object");
      expect(value, label).not.toBeNull();
      expect(Array.isArray(value), label).toBe(false);
      for (const key of schema.required ?? []) expect(value, `${label}.${key}`).toHaveProperty(key);
      for (const [key, child] of Object.entries(schema.properties ?? {})) {
        if (key in value) validateSchema(value[key], child, `${label}.${key}`);
      }
    } else if (schema.type === "array") {
      expect(Array.isArray(value), label).toBe(true);
      value.forEach((item: any, i: number) => validateSchema(item, schema.items, `${label}[${i}]`));
    } else if (schema.type === "integer") {
      expect(Number.isInteger(value), label).toBe(true);
    } else if (schema.type) expect(typeof value, label).toBe(schema.type);
    if (schema.format === "uuid") expect(value, label).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    if (schema.format === "date-time") expect(Number.isFinite(Date.parse(value)), label).toBe(true);
  };
  const validateResponse = async (method: string, path: string, response: Response) => {
    const route = Object.keys(document.paths).find((template) =>
      new RegExp(`^${template.replace(/\{[^}]+\}/g, "[^/]+")}$`).test(path.split("?")[0]));
    expect(route, `${method} ${path} in OpenAPI`).toBeDefined();
    const operation = document.paths[route!][method.toLowerCase()];
    expect(operation, `${method} ${route}`).toBeDefined();
    const declared = dereference(operation.responses[String(response.status)]);
    const label = `${method} ${route} HTTP ${response.status}`;
    if (response.status < 300) expect(declared, `${label} documented status`).toBeDefined();
    if (response.headers.get("content-type")?.includes("application/json")) {
      const body = await response.clone().json();
      const schema = declared?.content?.["application/json"]?.schema;
      if (schema) validateSchema(body, schema, label);
      else if (response.status >= 400) validateSchema(body, document.components.schemas.Error, label);
      else expect(body, `${label} nonempty body`).not.toEqual({});
    }
  };
  const operations = Object.entries(document.paths).flatMap(([path, methods]: [string, any]) =>
    Object.keys(methods).filter((method) => ["get", "post", "patch", "put", "delete"].includes(method))
      .map((method) => ({ method: method.toUpperCase(), path })));
  const publicPaths = ["/health", "/auth/providers", "/auth/login", "/auth/callback", "/auth/logout"];
  it.each(operations.filter(({ path }) => !publicPaths.includes(path)))(
    "$method $path rechaza anónimo con error VT no vacío", async ({ method, path }) => {
      const concrete = path.replace(/\{subjectType\}/g, "need").replace(/\{[^}]+\}/g, NEED_MIEL_AGRICOLA);
      const response = await send(method, concrete);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code: "VT_AUTH_REQUIRED" } });
    });
  it.each([["gestor_institucional", SID_MARIA], ["gestor_regional", SID_REGIONAL]])(
    "%s no origina needs y no accede al tenant empresarial", async (_role, sid) => {
      const denied = await send("POST", "/needs", sid, { title: "Debe rechazarse" });
      expect(denied.status).toBe(403);
      expect(await denied.json()).toMatchObject({ error: { code: "VT_AUTH_FORBIDDEN" } });
      const foreign = await send("GET", `/needs/${NEED_MIEL_AGRICOLA}`, sid);
      expect(foreign.status).toBe(404);
      expect(await foreign.json()).toMatchObject({ error: { code: "VT_NOT_FOUND" } });
    });
  it("representante empresarial no administra membresías ni plataforma", async () => {
    for (const path of ["/admin/memberships", "/admin/organizations", "/admin/persons/directory"]) {
      const response = await send("GET", path, SID_RODRIGO);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: { code: "VT_AUTH_FORBIDDEN" } });
    }
  });

  it("recorre todos los endpoints del contrato con estados esperados", async () => {
    // Session/Auth
    const health = await send("GET", "/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: "healthy", database: "connected" });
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

    const ai = await send("POST", `/needs/${NEED_MIEL_AGRICOLA}/actions/structure-with-ai`, SID_RODRIGO);
    ok(ai.status, [200, 503]);
    const aiBody = await ai.json();
    if (ai.status === 503) {
      expect(aiBody).toMatchObject({ error: { code: "VT_AI_PROVIDER_UNAVAILABLE" } });
      console.warn("BLOQUEO EXTERNO IA: HTTP 503 VT_AI_PROVIDER_UNAVAILABLE; proveedor no acreditado");
    } else {
      expect(aiBody.suggestions).toBeInstanceOf(Array);
      expect(aiBody.suggestions.length).toBeGreaterThan(0);
    }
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
    await validateResponse("POST", `/needs/${NEED_MIEL_AGRICOLA}/documents`, upload);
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
    const token = `${Date.now().toString(36)}${Math.random().toString(36)}`.replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase();
    const createdOrg = await send("POST", "/admin/organizations", SID_MARIA, {
      name: `Org ${token}`,
      kind: "empresa",
      abbreviation: token.slice(0, 4),
      region: "Ñuble",
    });
    ok(createdOrg.status, [201]);
    const org = (await createdOrg.json()) as { id: string };
    ok((await send("GET", `/admin/organizations/${org.id}`, SID_MARIA)).status, [200]);
    ok((await send("PATCH", `/admin/organizations/${org.id}`, SID_MARIA, { description: "smoke" })).status, [200]);
    ok((await send("DELETE", `/admin/organizations/${org.id}`, SID_MARIA)).status, [405]);
    ok((await send("POST", `/admin/organizations/${org.id}/actions/act-as`, SID_MARIA)).status, [200]);

    // Persons directory and disable/enable
    ok((await send("GET", "/admin/persons/directory", SID_MARIA)).status, [200]);
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/deactivate`, SID_MARIA)).status, [200, 409]);
    ok((await send("POST", `/admin/persons/${PERSON_CARLA}/actions/reactivate`, SID_MARIA)).status, [200, 409]);

    // Indicators and audit
    ok((await send("GET", "/indicators/snapshot", SID_RODRIGO)).status, [200]);
    ok((await send("GET", `/audit/need/${createdNeedId}`, SID_RODRIGO)).status, [200]);

    // cleanup org created in test
    await migrator.query("SELECT set_config('vt.organization_id', $1, false)", [org.id]);
    await migrator.query("DELETE FROM audit_event WHERE organization_id = $1", [org.id]);
    await migrator.query("DELETE FROM organization WHERE id = $1", [org.id]);
  });
});
