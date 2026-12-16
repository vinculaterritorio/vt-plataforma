/**
 * M07 Oleada B · B3 — plantillas e informes por HTTP.
 * D20 nota univ., D21 vigente inmutable, D22 asistencia en informe.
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
const SID_AGRI = "5f000000-0000-4000-8000-00000000b301";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b302";

describe("M07 B3: plantillas e informes por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let templateId = "";
  let criterionId = "";
  let opportunityId = "";
  let enrollmentId = "";
  let applicationId = "";
  let assignmentId = "";
  let reportId = "";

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
  }, 60_000);

  afterAll(async () => {
    if (reportId) {
      await migrador.sinTenant(`DELETE FROM internship_report_score WHERE report_id = $1`, [
        reportId,
      ]);
      await migrador.sinTenant(`DELETE FROM internship_report WHERE id = $1`, [reportId]);
    }
    if (assignmentId) {
      await migrador.sinTenant(`DELETE FROM internship_checkpoint WHERE assignment_id = $1`, [
        assignmentId,
      ]);
      await migrador.sinTenant(`DELETE FROM internship_assignment WHERE id = $1`, [assignmentId]);
    }
    if (applicationId) {
      await migrador.sinTenant(`DELETE FROM internship_application WHERE id = $1`, [
        applicationId,
      ]);
    }
    if (opportunityId) {
      await migrador.sinTenant(`DELETE FROM internship_opportunity WHERE id = $1`, [
        opportunityId,
      ]);
    }
    if (enrollmentId) {
      await migrador.sinTenant(`DELETE FROM student_enrollment WHERE id = $1`, [enrollmentId]);
    }
    if (templateId) {
      await migrador.sinTenant(`DELETE FROM internship_rubric_criterion WHERE template_id = $1`, [
        templateId,
      ]);
      await migrador.sinTenant(`DELETE FROM internship_report_template WHERE id = $1`, [
        templateId,
      ]);
    }
    await app?.close();
    await closePool();
  });

  it("DESPUÉS: GET /internships/templates responde 200", async () => {
    const res = await pedir("/internships/templates", SID_UNACH);
    expect(res.status).toBe(200);
  });

  it("universidad crea y publica plantilla; empresa no puede crear", async () => {
    const empresa = await pedir("/internships/templates", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        code: "ilegal",
        title: "No debe",
        audience: "empresa",
        reportKind: "final",
        sections: [{ code: "x", title: "X" }],
      }),
    });
    expect(empresa.status).toBe(403);

    const creada = await pedir("/internships/templates", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        code: `b3-${Date.now().toString(36)}`,
        title: "Informe final B3 HTTP",
        audience: "universidad",
        reportKind: "final",
        sections: [
          { code: "resumen", title: "Resumen" },
          { code: "asistencia", title: "Asistencia" },
        ],
        includesAttendance: true,
        criteria: [
          { code: "desempeno", label: "Desempeño general", weight: 100 },
        ],
      }),
    });
    expect(creada.status).toBe(201);
    const body = (await creada.json()) as { id: string; status: string };
    templateId = body.id;
    expect(body.status).toBe("borrador");

    const crits = await pedir(`/internships/templates/${templateId}/criteria`, SID_UNACH);
    expect(crits.status).toBe(200);
    const lista = (await crits.json()) as { id: string }[];
    expect(lista.length).toBeGreaterThanOrEqual(1);
    criterionId = lista[0]!.id;

    const pub = await pedir(`/internships/templates/${templateId}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    if (pub.status !== 200) {
      const cuerpo = await pub.text();
      throw new Error(`publicar plantilla → ${pub.status}: ${cuerpo}`);
    }
    expect(((await pub.json()) as { status: string }).status).toBe("vigente");

    const patchVigente = await pedir(`/internships/templates/${templateId}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ title: "Hack" }),
    });
    expect(patchVigente.status).toBe(409);
  });

  it("ciclo informe: univ. crea con nota y firma; empresa acusa recibo", async () => {
    expect(templateId).toBeTruthy();

    const carrera = await pedir("/internships/programs", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        name: `Carrera B3 ${Date.now().toString(36)}`,
        level: "profesional",
      }),
    });
    expect(carrera.status).toBe(201);
    const programId = ((await carrera.json()) as { id: string }).id;

    const est = await pedir("/internships/students", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fullName: "Estudiante Informe B3",
        programId,
        period: "2027-1",
        consentConfirmed: true,
      }),
    });
    expect(est.status).toBe(201);
    enrollmentId = ((await est.json()) as { id: string }).id;

    const opp = await pedir("/internships/opportunities", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: "Práctica informe B3",
        vacancies: 1,
        hostArea: "Packing",
      }),
    });
    expect(opp.status).toBe(201);
    opportunityId = ((await opp.json()) as { id: string }).id;

    const closeOn = new Date();
    closeOn.setDate(closeOn.getDate() + 30);
    const pubOpp = await pedir(
      `/internships/opportunities/${opportunityId}/actions/publish`,
      SID_AGRI,
      {
        method: "POST",
        body: JSON.stringify({ applicationsCloseOn: closeOn.toISOString().slice(0, 10) }),
      },
    );
    expect(pubOpp.status).toBe(200);

    const postula = await pedir(
      `/internships/opportunities/${opportunityId}/applications`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({
          enrollmentId,
          motivation: "Motivación suficiente para el informe B3 de prueba.",
        }),
      },
    );
    expect(postula.status).toBe(201);
    const apps = (await postula.json()) as { id: string }[];
    applicationId = apps[0]!.id;

    const sel = await pedir(
      `/internships/applications/${applicationId}/actions/select`,
      SID_AGRI,
      { method: "POST", body: "{}" },
    );
    expect(sel.status).toBe(200);

    const asg = await pedir(`/internships/applications/${applicationId}/assignment`, SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        startsOn: new Date().toISOString().slice(0, 10),
        tutorMembershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      }),
    });
    expect(asg.status).toBe(201);
    assignmentId = ((await asg.json()) as { id: string }).id;

    const informe = await pedir(`/internships/assignments/${assignmentId}/reports`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        templateId,
        periodLabel: "final",
        content: { resumen: "La práctica cumplió los objetivos." },
        attendedHours: 140,
        finalGrade: 6.2,
        scores: [{ criterionId, score: 6.2, comment: "Buen desempeño" }],
      }),
    });
    expect(informe.status).toBe(201);
    const rep = (await informe.json()) as {
      id: string;
      status: string;
      finalGrade: number;
      attendedHours: number;
    };
    reportId = rep.id;
    expect(rep.status).toBe("borrador");
    expect(rep.finalGrade).toBe(6.2);
    expect(rep.attendedHours).toBe(140);

    const firma = await pedir(`/internships/reports/${reportId}/actions/sign`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    expect(firma.status).toBe(200);
    expect(((await firma.json()) as { status: string }).status).toBe("firmado");

    const recibo = await pedir(`/internships/reports/${reportId}/actions/receive`, SID_AGRI, {
      method: "POST",
      body: "{}",
    });
    expect(recibo.status).toBe(200);
    expect(((await recibo.json()) as { status: string }).status).toBe("recibido");
  }, 90_000);
});
