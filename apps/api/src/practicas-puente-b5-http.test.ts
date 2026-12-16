/**
 * M07 Oleada B · B5 — cobertura HTTP real (D24 + matriz D25).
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
  CARLA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  ORG_ST_NUBLE,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { execFileSync } from "node:child_process";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRI = "5f000000-0000-4000-8000-00000000b501";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b502";
const SID_UBB = "5f000000-0000-4000-8000-00000000b503";
const SID_ST = "5f000000-0000-4000-8000-00000000b504";

const CHAL = "b1360000-0000-4000-8000-00000000b511";
const CAP = "b1360000-0000-4000-8000-00000000b512";
const CAND = "b1360000-0000-4000-8000-00000000b513";
const INV = "b1360000-0000-4000-8000-00000000b514";

/** Misma base que la suite (vt en local; vt_ci en la puerta). */
const baseDePruebas = (): string => {
  const url = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL || "";
  const m = url.match(/\/([^/?]+)(?:\?|$)/);
  return m?.[1] || "vt";
};

const sqlComoPostgres = (sql: string) => {
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "vt_postgres",
      "psql",
      "-U",
      "postgres",
      "-d",
      baseDePruebas(),
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: sql, encoding: "utf8" },
  );
};

describe("M07 B5: puente invitada, proyecto colaborativo y D25", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let opportunityId = "";
  let opportunityMemoriaId = "";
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
    await svc.registerFixture(SID_UBB, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
    });
    await svc.registerFixture(SID_ST, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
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
      ON CONFLICT (id) DO UPDATE SET
        status = EXCLUDED.status,
        visibility = EXCLUDED.visibility,
        sent_to_matching_at = EXCLUDED.sent_to_matching_at;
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
      ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, desafio_en_matching = true;
      INSERT INTO collaboration_invitation (
        id, organization_id, candidate_id, candidate_invitable, status,
        sent_by, sent_at, expires_at, invited_organization_id, challenge_id, capability_id)
      VALUES (
        '${INV}', '${ORG_AGRICOLA_LAS_VEGAS}', '${CAND}', true, 'enviada',
        '${RODRIGO_VT_IDENTITY}', now(), now() + interval '30 days',
        '${ORG_UNACH}', '${CHAL}', '${CAP}')
      ON CONFLICT (id) DO UPDATE SET
        status = 'enviada',
        expires_at = now() + interval '30 days',
        invited_organization_id = EXCLUDED.invited_organization_id,
        challenge_id = EXCLUDED.challenge_id;
    `);
  }, 90_000);

  afterAll(async () => {
    sqlComoPostgres(`
      ${opportunityId ? `DELETE FROM internship_opportunity WHERE id = '${opportunityId}';` : ""}
      ${opportunityMemoriaId ? `DELETE FROM internship_opportunity WHERE id = '${opportunityMemoriaId}';` : ""}
      ${projectId ? `DELETE FROM project_organization WHERE project_id = '${projectId}'; DELETE FROM project WHERE id = '${projectId}';` : ""}
      DELETE FROM collaboration_invitation WHERE id = '${INV}';
      DELETE FROM match_candidate WHERE id = '${CAND}';
      DELETE FROM capability WHERE id = '${CAP}';
      DELETE FROM challenge WHERE id = '${CHAL}';
    `);
    await app?.close();
    await closePool();
  });

  it("D24-a: invitada ancla tesis y memoria (201); práctica (400); UBB ajena (400)", async () => {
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

    const memoria = await pedir("/internships/opportunities", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        kind: "memoria",
        title: `Memoria B5 ${Date.now().toString(36)}`,
        vacancies: 1,
        subjectType: "challenge",
        subjectId: CHAL,
      }),
    });
    expect(memoria.status, await memoria.clone().text()).toBe(201);
    opportunityMemoriaId = ((await memoria.json()) as { id: string }).id;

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

    const ajena = await pedir("/internships/opportunities", SID_UBB, {
      method: "POST",
      body: JSON.stringify({
        kind: "tesis",
        title: "UBB sin invitación",
        vacancies: 1,
        subjectType: "challenge",
        subjectId: CHAL,
      }),
    });
    expect(ajena.status).toBe(400);
  }, 60_000);

  it("D24-b: propone proyecto colaborativo; sin contraparte o consigo misma falla", async () => {
    const sinContra = await pedir(
      "/internships/actions/propose-collaborative-project",
      SID_AGRI,
      {
        method: "POST",
        body: JSON.stringify({ title: "Sin pareja", challengeId: CHAL }),
      },
    );
    expect(sinContra.status).toBe(400);

    const consigo = await pedir(
      "/internships/actions/propose-collaborative-project",
      SID_AGRI,
      {
        method: "POST",
        body: JSON.stringify({
          title: "Consigo",
          challengeId: CHAL,
          partnerOrganizationId: ORG_AGRICOLA_LAS_VEGAS,
        }),
      },
    );
    expect(consigo.status).toBe(400);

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

  it("D25 matriz: plantillas/estudiantes solo gestor univ.; ST solo lectura; empresa no administra oferta univ.", async () => {
    // Empresa → templates.manage 403
    const empTpl = await pedir("/internships/templates", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        code: "x",
        title: "No",
        audience: "empresa",
        reportKind: "final",
        sections: [{ code: "a", title: "A" }],
      }),
    });
    expect(empTpl.status).toBe(403);

    // ST (gestor_regional) → templates / students 403
    const stTpl = await pedir("/internships/templates", SID_ST, {
      method: "POST",
      body: JSON.stringify({
        code: "y",
        title: "No ST",
        audience: "universidad",
        reportKind: "final",
        sections: [{ code: "a", title: "A" }],
      }),
    });
    expect(stTpl.status).toBe(403);

    const stEst = await pedir("/internships/students", SID_ST, {
      method: "POST",
      body: JSON.stringify({
        fullName: "No debe",
        programId: "00000000-0000-4000-8000-000000009999",
        period: "2027-1",
        consentConfirmed: true,
      }),
    });
    expect(stEst.status).toBe(403);

    // ST puede ver oportunidades (lectura).
    const stLista = await pedir("/internships/opportunities", SID_ST);
    expect(stLista.status).toBe(200);

    // Universidad sí crea plantilla (gestor_institucional).
    const univ = await pedir("/internships/templates", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        code: `d25-${Date.now().toString(36)}`,
        title: "Plantilla D25",
        audience: "universidad",
        reportKind: "final",
        sections: [{ code: "r", title: "R" }],
      }),
    });
    expect(univ.status).toBe(201);
    const tid = ((await univ.json()) as { id: string }).id;
    await migrador.sinTenant(`DELETE FROM internship_report_template WHERE id = $1`, [tid]);
  }, 60_000);
});
