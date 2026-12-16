/**
 * M07 Oleada B · B4 — borrador de informe con IA (D23).
 * Mock en suites; nunca nota ni firma desde el modelo.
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
import { reiniciarAsistente } from "./modules/ai";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRI = "5f000000-0000-4000-8000-00000000b401";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b402";

describe("M07 B4: borrador de informe con IA", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let templateId = "";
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
    // Limpia un fallo de configuración cacheado si una corrida previa intentó
    // mock con NODE_ENV≠test (p. ej. shell con `.env` exportado).
    process.env.VT_ARNES_DE_PRUEBAS = "true";
    reiniciarAsistente();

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
    await migrador.sinTenant(
      `DELETE FROM ai_interaction WHERE purpose = 'AI-06' AND requested_by = ANY($1::uuid[])`,
      [[MARIA_VT_IDENTITY, RODRIGO_VT_IDENTITY]],
    );
    await app?.close();
    await closePool();
  });

  it("propone borrador con mock; no pone nota ni firma; exige revisión humana", async () => {
    const tpl = await pedir("/internships/templates", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        code: `b4-${Date.now().toString(36)}`,
        title: "Informe B4 IA",
        audience: "universidad",
        reportKind: "final",
        sections: [
          { code: "resumen", title: "Resumen" },
          { code: "asistencia", title: "Asistencia" },
        ],
        criteria: [{ code: "desempeno", label: "Desempeño general", weight: 100 }],
      }),
    });
    expect(tpl.status).toBe(201);
    templateId = ((await tpl.json()) as { id: string }).id;
    const pub = await pedir(`/internships/templates/${templateId}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    expect(pub.status).toBe(200);

    const carrera = await pedir("/internships/programs", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        name: `Carrera B4 ${Date.now().toString(36)}`,
        level: "profesional",
      }),
    });
    const programId = ((await carrera.json()) as { id: string }).id;

    const est = await pedir("/internships/students", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        fullName: "Estudiante Borrador IA",
        programId,
        period: "2027-1",
        consentConfirmed: true,
      }),
    });
    enrollmentId = ((await est.json()) as { id: string }).id;

    const opp = await pedir("/internships/opportunities", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: "Práctica B4 IA",
        vacancies: 1,
        hostArea: "Lab",
      }),
    });
    opportunityId = ((await opp.json()) as { id: string }).id;
    const closeOn = new Date();
    closeOn.setDate(closeOn.getDate() + 30);
    await pedir(`/internships/opportunities/${opportunityId}/actions/publish`, SID_AGRI, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: closeOn.toISOString().slice(0, 10) }),
    });

    const postula = await pedir(
      `/internships/opportunities/${opportunityId}/applications`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({
          enrollmentId,
          motivation: "Motivación suficiente para el borrador con IA de B4.",
        }),
      },
    );
    applicationId = ((await postula.json()) as { id: string }[])[0]!.id;
    await pedir(`/internships/applications/${applicationId}/actions/select`, SID_AGRI, {
      method: "POST",
      body: "{}",
    });
    const asg = await pedir(`/internships/applications/${applicationId}/assignment`, SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        startsOn: new Date().toISOString().slice(0, 10),
        tutorMembershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      }),
    });
    assignmentId = ((await asg.json()) as { id: string }).id;

    await pedir(`/internships/assignments/${assignmentId}/checkpoints`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        occurredOn: new Date().toISOString().slice(0, 10),
        kind: "seguimiento",
        summary: "Se observó avance en el plan de trabajo del laboratorio.",
      }),
    });

    const draft = await pedir(
      `/internships/assignments/${assignmentId}/reports/actions/draft-with-ai`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({ templateId }),
      },
    );
    expect(draft.status).toBe(200);
    const body = (await draft.json()) as {
      report: {
        id: string;
        status: string;
        aiAssisted: boolean;
        humanReviewed: boolean;
        finalGrade: number | null;
        signedAt: string | null;
        content: Record<string, string>;
      };
      sections: { code: string; draft: string }[];
      aviso: string;
      provider: string;
    };
    reportId = body.report.id;
    expect(body.report.status).toBe("borrador");
    expect(body.report.aiAssisted).toBe(true);
    expect(body.report.humanReviewed).toBe(false);
    expect(body.report.finalGrade).toBeNull();
    expect(body.report.signedAt).toBeNull();
    expect(body.sections.length).toBeGreaterThanOrEqual(1);
    expect(body.aviso.toLowerCase()).toMatch(/rev[ií]s/);
    expect(body.provider).toBe("mock");

    // Firmar sin revisar → 409 (CHECK / servicio).
    const firmaSinRevision = await pedir(
      `/internships/reports/${reportId}/actions/sign`,
      SID_UNACH,
      { method: "POST", body: "{}" },
    );
    expect([400, 409]).toContain(firmaSinRevision.status);

    // Revisar (PATCH marca human_reviewed) + nota + firmar.
    const edit = await pedir(`/internships/reports/${reportId}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({
        content: { ...body.report.content, resumen: "Texto revisado por la persona." },
        finalGrade: 6.0,
        attendedHours: 100,
      }),
    });
    expect(edit.status).toBe(200);
    expect(((await edit.json()) as { humanReviewed: boolean }).humanReviewed).toBe(true);

    const firma = await pedir(`/internships/reports/${reportId}/actions/sign`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    expect(firma.status).toBe(200);
    expect(((await firma.json()) as { status: string }).status).toBe("firmado");
  }, 120_000);
});
