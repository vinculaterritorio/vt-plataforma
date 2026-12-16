/**
 * M07 Oleada B · B5 — puente D24-a (ancla por invitación) y D24-b (proyecto).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { execFileSync } from "node:child_process";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRI = "5f000000-0000-4000-8000-00000000b501";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b502";

const CHAL = "b1360000-0000-4000-8000-00000000b511";
const CAP = "b1360000-0000-4000-8000-00000000b512";
const CAND = "b1360000-0000-4000-8000-00000000b513";
const INV = "b1360000-0000-4000-8000-00000000b514";

/** Fixture cross-tenant con FORCE RLS: sólo el superusuario del contenedor. */
const sqlComoPostgres = (sql: string) => {
  execFileSync(
    "docker",
    ["exec", "-i", "vt_postgres", "psql", "-U", "postgres", "-d", "vt", "-v", "ON_ERROR_STOP=1"],
    { input: sql, encoding: "utf8" },
  );
};

describe("M07 B5: puente invitada y proyecto colaborativo", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let opportunityId = "";
  let projectId = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  beforeAll(async () => {
    process.env.VT_ARNES_DE_PRUEBAS = "true";
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_AGRI, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });

    sqlComoPostgres(`
      INSERT INTO challenge (
        id, organization_id, created_by, title, objective, scope,
        status, visibility, reviewed_by, reviewed_at, submitted_at, sent_to_matching_at, version)
      VALUES (
        '${CHAL}', '${ORG_AGRICOLA_LAS_VEGAS}', '${RODRIGO_VT_IDENTITY}',
        'Desafío B5 HTTP', 'objetivo suficiente para HTTP B5',
        'alcance de prueba B5 HTTP', 'published', 'ecosystem',
        '${MARIA_VT_IDENTITY}', now(), now(), now(), 1)
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO capability (
        id, organization_id, subject_type, title, validation_status, visibility, created_by)
      VALUES (
        '${CAP}', '${ORG_UNACH}', 'organizacion', 'Capacidad B5 HTTP',
        'declarada', 'ecosistema', '${MARIA_VT_IDENTITY}')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO match_candidate (
        id, organization_id, challenge_id, capability_id, origin, rationale,
        status, shortlisted_by, shortlisted_at, desafio_en_matching, created_by)
      VALUES (
        '${CAND}', '${ORG_AGRICOLA_LAS_VEGAS}', '${CHAL}', '${CAP}', 'manual',
        'Fundamento suficiente shortlist B5 HTTP.',
        'en_shortlist', '${MARIA_VT_IDENTITY}', now(), true, '${MARIA_VT_IDENTITY}')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO collaboration_invitation (
        id, organization_id, candidate_id, candidate_invitable, status,
        sent_by, sent_at, expires_at, invited_organization_id, challenge_id, capability_id)
      VALUES (
        '${INV}', '${ORG_AGRICOLA_LAS_VEGAS}', '${CAND}', true, 'enviada',
        '${RODRIGO_VT_IDENTITY}', now(), now() + interval '30 days',
        '${ORG_UNACH}', '${CHAL}', '${CAP}')
      ON CONFLICT (id) DO NOTHING;
    `);
  }, 90_000);

  afterAll(async () => {
    sqlComoPostgres(`
      ${opportunityId ? `DELETE FROM internship_opportunity WHERE id = '${opportunityId}';` : ""}
      ${projectId ? `DELETE FROM project_organization WHERE project_id = '${projectId}'; DELETE FROM project WHERE id = '${projectId}';` : ""}
      DELETE FROM collaboration_invitation WHERE id = '${INV}';
      DELETE FROM match_candidate WHERE id = '${CAND}';
      DELETE FROM capability WHERE id = '${CAP}';
      DELETE FROM challenge WHERE id = '${CHAL}';
    `);
    await app?.close();
    await closePool();
  });

  it("invitada ancla tesis (201); práctica como invitada (400); ajena (400)", async () => {
    const tesis = await pedir("/internships/opportunities", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        kind: "tesis",
        title: `Tesis B5 ${Date.now().toString(36)}`,
        vacancies: 1,
        subjectType: "challenge",
        subjectId: CHAL,
      }),
    });
    expect(tesis.status, await tesis.clone().text()).toBe(201);
    opportunityId = ((await tesis.json()) as { id: string }).id;

    const practica = await pedir("/internships/opportunities", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: "Práctica no permitida a invitada",
        vacancies: 1,
        subjectType: "challenge",
        subjectId: CHAL,
      }),
    });
    expect(practica.status).toBe(400);

    // Sesión UBB no registrada → 401; usamos AGRI creando ancla a desafío inexistente/ajeno.
    const ajena = await pedir("/internships/opportunities", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        kind: "tesis",
        title: "Ancla a desafío de otra",
        vacancies: 1,
        subjectType: "challenge",
        subjectId: "00000000-0000-4000-8000-000000009999",
      }),
    });
    expect(ajena.status).toBe(400);
    void ORG_UBB;
  }, 60_000);

  it("propone proyecto colaborativo y suma contraparte", async () => {
    const res = await pedir("/internships/actions/propose-collaborative-project", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        title: `Proyecto B5 ${Date.now().toString(36)}`,
        challengeId: CHAL,
        partnerOrganizationId: ORG_UNACH,
        partnerRole: "colaboradora",
      }),
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const body = (await res.json()) as {
      id: string;
      partnerOrganizationId: string;
      aviso: string;
    };
    projectId = body.id;
    expect(body.partnerOrganizationId).toBe(ORG_UNACH);
    expect(body.aviso.toLowerCase()).toMatch(/proyecto/);
  }, 60_000);
});
