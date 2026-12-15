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
/** Prefijo que pasa el filtro SDLC (`^[a-z0-9][a-z0-9-]*[a-z0-9] `). */
const MARCA = `b2-post-${Date.now().toString(36)} `;

describe("M07 B2: postulación institucional por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let programId = "";
  let enrollmentId = "";
  let opportunityId = "";
  const enrollmentIds: string[] = [];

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

    const carrera = await pedir("/internships/programs", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ name: `${MARCA}carrera`, level: "profesional" }),
    });
    expect(carrera.status).toBe(201);
    programId = ((await carrera.json()) as { id: string }).id;

    const opp = await pedir("/internships/opportunities", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: `${MARCA}opp`,
        vacancies: 1,
      }),
    });
    expect(opp.status).toBe(201);
    opportunityId = ((await opp.json()) as { id: string }).id;
    const pub = await pedir(`/internships/opportunities/${opportunityId}/actions/publish`, SID_AGRI, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: "2030-12-31" }),
    });
    expect(pub.status).toBe(200);
  });

  afterAll(async () => {
    // Limpieza bajo el inquilino de la universidad (FORCE RLS).
    const comoUni = (sql: string, params: unknown[] = []) =>
      migrador.comoOrg(ORG_UNACH, sql, params);
    const comoAgri = (sql: string, params: unknown[] = []) =>
      migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, sql, params);
    await comoUni(
      `DELETE FROM internship_application WHERE applicant_person_id IN (
         SELECT id FROM person WHERE full_name LIKE $1
            OR full_name LIKE 'Estudiante B2 %'
            OR full_name LIKE 'Sin consentimiento %')`,
      [`${MARCA}%`],
    );
    if (opportunityId) {
      await comoAgri(`DELETE FROM internship_application WHERE opportunity_id = $1`, [
        opportunityId,
      ]);
      await comoAgri(`DELETE FROM internship_opportunity_program WHERE opportunity_id = $1`, [
        opportunityId,
      ]);
      await comoAgri(`DELETE FROM internship_opportunity WHERE id = $1`, [opportunityId]);
    }
    await comoUni(
      `DELETE FROM student_enrollment WHERE person_id IN (
         SELECT id FROM person WHERE full_name LIKE $1
            OR full_name LIKE 'Estudiante B2 %'
            OR full_name LIKE 'Sin consentimiento %')`,
      [`${MARCA}%`],
    );
    if (programId) {
      await comoUni(`DELETE FROM academic_program WHERE id = $1`, [programId]);
    }
    // person no tiene RLS.
    await migrador.sinTenant(
      `DELETE FROM person WHERE full_name LIKE $1
          OR full_name LIKE 'Estudiante B2 %'
          OR full_name LIKE 'Sin consentimiento %'`,
      [`${MARCA}%`],
    );
    await app?.close();
    await closePool();
  });

  it("DESPUÉS: universidad con consentimiento postula 201 (ANTES 403)", async () => {
    const alta = await pedir("/internships/students", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fullName: `${MARCA}estudiante`,
        programId,
        period: "2027-1",
        consentConfirmed: true,
      }),
    });
    expect(alta.status).toBe(201);
    enrollmentId = ((await alta.json()) as { id: string }).id;
    enrollmentIds.push(enrollmentId);

    const lista = await pedir("/internships/students", SID_UNACH);
    expect(lista.status).toBe(200);
    const filas = (await lista.json()) as { id: string }[];
    expect(filas.some((f) => f.id === enrollmentId)).toBe(true);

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

  it("sin consentimiento (retirada) da 409; record-consent vuelve a disponible", async () => {
    const alta = await pedir("/internships/students", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fullName: `${MARCA}sin-consent`,
        programId,
        period: "2027-2",
        consentConfirmed: true,
      }),
    });
    expect(alta.status).toBe(201);
    const id = ((await alta.json()) as { id: string }).id;
    enrollmentIds.push(id);
    await pedir(`/internships/students/${id}/actions/withdraw`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    const post = await pedir(`/internships/opportunities/${opportunityId}/applications`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ enrollmentId: id, motivation: "sin consentimiento" }),
    });
    expect([409, 403]).toContain(post.status);

    const reconsent = await pedir(`/internships/students/${id}/actions/record-consent`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    expect(reconsent.status).toBe(200);
    const cuerpo = (await reconsent.json()) as { status: string; consentRecordedAt: string | null };
    expect(cuerpo.status).toBe("disponible");
    expect(cuerpo.consentRecordedAt).toBeTruthy();
  });
});
