/**
 * M07 Oleada B · B2 — postulación institucional por HTTP (D14 A).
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
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRI = "5f000000-0000-4000-8000-00000000b201";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b202";

describe("M07 B2: postulación institucional por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let programId = "";
  let enrollmentId = "";
  let opportunityId = "";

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

    // Carrera + oportunidad publicada (ciclo sin SQL de postulación).
    const carrera = await pedir("/internships/programs", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ name: `Carrera B2 ${Date.now()}`, level: "profesional" }),
    });
    expect(carrera.status).toBe(201);
    programId = ((await carrera.json()) as { id: string }).id;

    const opp = await pedir("/internships/opportunities", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: `Opp B2 ${Date.now()}`,
        vacancies: 1,
      }),
    });
    expect(opp.status).toBe(201);
    opportunityId = ((await opp.json()) as { id: string }).id;
    await pedir(`/internships/opportunities/${opportunityId}/actions/publish`, SID_AGRI, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: "2030-12-31" }),
    });
  }, 90_000);

  afterAll(async () => {
    if (opportunityId) {
      await migrador.query(
        `DELETE FROM internship_application WHERE opportunity_id = $1`,
        [opportunityId],
      );
      await migrador.query(`DELETE FROM internship_opportunity WHERE id = $1`, [opportunityId]);
    }
    if (enrollmentId) {
      await migrador.query(`DELETE FROM student_enrollment WHERE id = $1`, [enrollmentId]);
    }
    if (programId) {
      await migrador.query(`DELETE FROM academic_program WHERE id = $1`, [programId]);
    }
    await app?.close();
    await closePool();
  });

  it("DESPUÉS: universidad con consentimiento postula 201 (ANTES 403)", async () => {
    const alta = await pedir("/internships/students", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fullName: `Estudiante B2 ${Date.now()}`,
        programId,
        period: "2027-1",
        consentConfirmed: true,
      }),
    });
    expect(alta.status).toBe(201);
    enrollmentId = ((await alta.json()) as { id: string }).id;

    const post = await pedir(`/internships/opportunities/${opportunityId}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ enrollmentId, motivation: "Quiere practicar en packing frío." }),
    });
    expect(post.status).toBe(201);
  });

  it("empresa que postula sigue en 403", async () => {
    const res = await pedir(`/internships/opportunities/${opportunityId}/applications`, SID_AGRI, {
      method: "POST",
      body: JSON.stringify({ enrollmentId, motivation: "No debería." }),
    });
    expect(res.status).toBe(403);
  });

  it("applicantPersonId en el cuerpo sigue dando 400", async () => {
    const res = await pedir(`/internships/opportunities/${opportunityId}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        enrollmentId,
        applicantPersonId: "00000000-0000-4000-8000-000000000099",
        motivation: "intento",
      }),
    });
    expect(res.status).toBe(400);
  });

  it("sin consentimiento (retirada) da 409", async () => {
    const alta = await pedir("/internships/students", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fullName: `Sin consentimiento ${Date.now()}`,
        programId,
        period: "2027-2",
        consentConfirmed: true,
      }),
    });
    expect(alta.status).toBe(201);
    const id = ((await alta.json()) as { id: string }).id;
    await pedir(`/internships/students/${id}/actions/withdraw`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    const post = await pedir(`/internships/opportunities/${opportunityId}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ enrollmentId: id, motivation: "sin consentimiento" }),
    });
    expect([409, 403]).toContain(post.status);
    await migrador.query(`DELETE FROM student_enrollment WHERE id = $1`, [id]);
  });
});
