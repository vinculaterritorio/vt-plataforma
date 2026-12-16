/**
 * M07 Oleada B · B4 — cobertura HTTP real (D23).
 * Mock; sin nombres en el contexto al modelo; nunca nota/firma; 503 sin proveedor.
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
import {
  sinIdentidades,
  ultimoContextoAlModeloEnPrueba,
} from "./modules/internships/informes-ia.service";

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
    process.env.VT_ARNES_DE_PRUEBAS = "true";
    process.env.AI_PROVIDER = "mock";
    delete process.env.AI_KILL_SWITCH;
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
    delete process.env.AI_KILL_SWITCH;
    reiniciarAsistente();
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

  it("sinIdentidades quita persona y organización del texto hacia el modelo", () => {
    const { texto: limpio } = sinIdentidades(
      "María González de UnACh avanzó con Agrícola Las Vegas Ltda. en el laboratorio.",
      {
        persona: "Camila Soto Rojas",
        organizacion: "Agrícola Las Vegas Ltda.",
        organizacionPedidora: "Universidad Adventista de Chile",
        aliasesOrg: { UnACh: "pedidora", Agrícola: "acogida", Agricola: "acogida" },
      },
    );
    expect(limpio).not.toMatch(/María González/i);
    expect(limpio).not.toMatch(/UnACh/i);
    expect(limpio).not.toMatch(/Las Vegas/i);
    expect(limpio).not.toMatch(/Camila|María/i);
    // Tercera persona ≠ estudiante: marcador tipado, no [persona].
    expect(limpio).toMatch(/\[persona:\d+\]/);
    expect(limpio).not.toMatch(/(?:^|[^\d:])\[persona\](?!\s*:)/);
    expect(limpio).toMatch(/\[organización:pedidora\]/);
    expect(limpio).toMatch(/\[organización\]/);
    // No deja «[organización] [persona] Ltda.» por tokenizar el resto del nombre.
    expect(limpio).not.toMatch(/\[organización\]\s*\[persona\]/i);
  });

  async function prepararAsignacionConSeguimiento(nombreEnSeguimiento: string) {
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
        fullName: "Camila Soto Rojas",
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
        title: "Práctica profesional en laboratorio de suelos",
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
        summary: nombreEnSeguimiento,
      }),
    });
  }

  it("propone borrador con mock; sin nombres en el payload; nunca nota ni firma; exige revisión", async () => {
    process.env.AI_PROVIDER = "mock";
    delete process.env.AI_KILL_SWITCH;
    reiniciarAsistente();

    await prepararAsignacionConSeguimiento(
      "María González de UnACh avanzó el plan de trabajo con Agrícola.",
    );

    // D23: sin aceptar, la propuesta no se guarda.
    const propuesta = await pedir(
      `/internships/assignments/${assignmentId}/reports/actions/draft-with-ai`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({ templateId }),
      },
    );
    expect(propuesta.status, await propuesta.clone().text()).toBe(200);
    const prop = (await propuesta.json()) as {
      report: null;
      sections: { code: string; draft: string }[];
      propuesta: boolean;
      aviso: string;
      provider: string;
    };
    expect(prop.report).toBeNull();
    expect(prop.propuesta).toBe(true);
    expect(prop.sections.length).toBeGreaterThanOrEqual(1);
    expect(prop.aviso.toLowerCase()).toMatch(/acept|descart/);
    expect(prop.provider).toBe("mock");
    // Prosa usable: sin prompt, sin corchetes de anonimización, sin ISO ni meta.
    for (const s of prop.sections) {
      expect(s.draft, s.code).not.toMatch(/Secciones pedidas/i);
      expect(s.draft.includes("[") || s.draft.includes("]"), s.code).toBe(false);
      expect(s.draft, s.code).not.toMatch(/sin datos personales/i);
      expect(s.draft, s.code).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(s.draft, s.code).not.toMatch(/^-\s+[a-z0-9_-]+\s*:/im);
      expect(s.draft.length).toBeGreaterThan(40);
    }

    const ctxModelo = ultimoContextoAlModeloEnPrueba();
    expect(ctxModelo, "debe haberse capturado el contexto al modelo").toBeTruthy();
    expect(ctxModelo!).not.toMatch(/María González/i);
    expect(ctxModelo!).not.toMatch(/\bUnACh\b/i);
    expect(ctxModelo!).toMatch(/\[persona\]|\[organización\]|Seguimientos \(sin nombres\)/);

    const draft = await pedir(
      `/internships/assignments/${assignmentId}/reports/actions/draft-with-ai`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({ templateId, aceptar: true }),
      },
    );
    expect(draft.status, await draft.clone().text()).toBe(200);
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

    const firmaSinRevision = await pedir(
      `/internships/reports/${reportId}/actions/sign`,
      SID_UNACH,
      { method: "POST", body: "{}" },
    );
    expect([400, 409]).toContain(firmaSinRevision.status);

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

  it("sin proveedor / kill switch → 503 VT_AI_PROVIDER_UNAVAILABLE", async () => {
    // Nueva asignación mínima reutilizando plantilla si existe, o crea otra.
    if (!templateId || !assignmentId) {
      process.env.AI_PROVIDER = "mock";
      delete process.env.AI_KILL_SWITCH;
      reiniciarAsistente();
      await prepararAsignacionConSeguimiento("Avance sin nombres propios en este caso.");
    }

    process.env.AI_KILL_SWITCH = "true";
    reiniciarAsistente();
    try {
      const caido = await pedir(
        `/internships/assignments/${assignmentId}/reports/actions/draft-with-ai`,
        SID_UNACH,
        {
          method: "POST",
          body: JSON.stringify({ templateId }),
        },
      );
      expect(caido.status).toBe(503);
      const err = (await caido.json()) as { error?: { code?: string } };
      expect(err.error?.code).toBe("VT_AI_PROVIDER_UNAVAILABLE");
    } finally {
      delete process.env.AI_KILL_SWITCH;
      process.env.AI_PROVIDER = "mock";
      reiniciarAsistente();
    }
  }, 90_000);
});
