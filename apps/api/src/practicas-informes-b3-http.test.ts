/**
 * M07 Oleada B · B3 — cobertura HTTP real (no smoke).
 * D20 nota univ. 1,0–7,0 · D21 vigente inmutable / nueva versión · D22 asistencia · aislamiento.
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
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRI = "5f000000-0000-4000-8000-00000000b301";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b302";
const SID_UBB = "5f000000-0000-4000-8000-00000000b303";

describe("M07 B3: plantillas e informes por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let templateId = "";
  let templateV2Id = "";
  let criterionId = "";
  let opportunityId = "";
  let enrollmentId = "";
  let applicationId = "";
  let assignmentId = "";
  let reportId = "";
  let programId = "";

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
    for (const tid of [templateV2Id, templateId]) {
      if (!tid) continue;
      await migrador.sinTenant(`DELETE FROM internship_rubric_criterion WHERE template_id = $1`, [
        tid,
      ]);
      await migrador.sinTenant(`DELETE FROM internship_report_template WHERE id = $1`, [tid]);
    }
    if (programId) {
      await migrador.sinTenant(`DELETE FROM academic_program WHERE id = $1`, [programId]);
    }
    await app?.close();
    await closePool();
  });

  it("universidad crea y publica plantilla; editar vigente falla; nueva versión; empresa 403", async () => {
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
        criteria: [{ code: "desempeno", label: "Desempeño general", weight: 100 }],
      }),
    });
    expect(creada.status).toBe(201);
    const body = (await creada.json()) as { id: string; status: string; code: string };
    templateId = body.id;
    expect(body.status).toBe("borrador");

    // Cobertura de forma: listado con filas (no vacío) y PATCH en borrador.
    const listaPropia = await pedir("/internships/templates", SID_UNACH);
    expect(listaPropia.status).toBe(200);
    expect(
      ((await listaPropia.json()) as { id: string }[]).some((t) => t.id === templateId),
    ).toBe(true);
    const patchBorrador = await pedir(`/internships/templates/${templateId}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ title: "Informe final B3 HTTP (editado)" }),
    });
    expect(patchBorrador.status, await patchBorrador.clone().text()).toBe(200);

    const crits = await pedir(`/internships/templates/${templateId}/criteria`, SID_UNACH);
    expect(crits.status).toBe(200);
    const lista = (await crits.json()) as { id: string }[];
    expect(lista.length).toBeGreaterThanOrEqual(1);
    criterionId = lista[0]!.id;

    const pub = await pedir(`/internships/templates/${templateId}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    expect(pub.status, await pub.clone().text()).toBe(200);
    expect(((await pub.json()) as { status: string }).status).toBe("vigente");

    // D21: publicada no se edita.
    const patchVigente = await pedir(`/internships/templates/${templateId}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ title: "Hack" }),
    });
    expect(patchVigente.status).toBe(409);

    // D21: nueva versión en borrador.
    const v2 = await pedir(
      `/internships/templates/${templateId}/actions/new-version`,
      SID_UNACH,
      { method: "POST", body: "{}" },
    );
    expect(v2.status, await v2.clone().text()).toBe(201);
    const v2body = (await v2.json()) as { id: string; status: string; version: number };
    templateV2Id = v2body.id;
    expect(v2body.status).toBe("borrador");
    expect(v2body.version).toBeGreaterThan(1);
    expect(v2body.id).not.toBe(templateId);
  });

  it("aislamiento: UBB no ve plantilla de UnACh (ni borrador ni vigente)", async () => {
    expect(templateId).toBeTruthy();
    const lista = await pedir("/internships/templates", SID_UBB);
    expect(lista.status).toBe(200);
    const items = (await lista.json()) as { id: string }[];
    expect(items.some((t) => t.id === templateId)).toBe(false);
    if (templateV2Id) {
      expect(items.some((t) => t.id === templateV2Id)).toBe(false);
    }
    const directa = await pedir(`/internships/templates/${templateId}`, SID_UBB);
    expect([403, 404]).toContain(directa.status);
  });

  it("ciclo informe: nota fuera de rango y empresa la pone fallan; univ firma con 1,0–7,0", async () => {
    expect(templateId).toBeTruthy();

    const carrera = await pedir("/internships/programs", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        name: `Carrera B3 ${Date.now().toString(36)}`,
        level: "profesional",
      }),
    });
    expect(carrera.status).toBe(201);
    programId = ((await carrera.json()) as { id: string }).id;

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
    expect(asg.status).toBe(201);
    assignmentId = ((await asg.json()) as { id: string }).id;

    // D20: fuera de rango.
    for (const bad of [0.5, 7.5, 0, 8]) {
      const malo = await pedir(`/internships/assignments/${assignmentId}/reports`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({
          templateId,
          periodLabel: `bad-${bad}`,
          content: { resumen: "x" },
          attendedHours: 10,
          finalGrade: bad,
        }),
      });
      expect(malo.status, `nota ${bad}`).toBe(400);
    }

    // Borrador sin nota aún (empresa no puede poner nota oficial).
    const borrador = await pedir(`/internships/assignments/${assignmentId}/reports`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        templateId,
        periodLabel: "final",
        content: { resumen: "La práctica cumplió los objetivos.", asistencia: "140 h" },
        attendedHours: 140,
        scores: [{ criterionId, score: 6.2, comment: "Buen desempeño" }],
      }),
    });
    expect(borrador.status, await borrador.clone().text()).toBe(201);
    const rep = (await borrador.json()) as { id: string; status: string };
    reportId = rep.id;

    const listadoInformes = await pedir(
      `/internships/assignments/${assignmentId}/reports`,
      SID_UNACH,
    );
    expect(listadoInformes.status).toBe(200);
    expect(
      ((await listadoInformes.json()) as { id: string }[]).some((r) => r.id === reportId),
    ).toBe(true);
    const scores = await pedir(`/internships/reports/${reportId}/scores`, SID_UNACH);
    expect(scores.status).toBe(200);
    expect(((await scores.json()) as unknown[]).length).toBeGreaterThanOrEqual(1);

    // D20: la empresa no pone la nota. Si no es autora del informe → 404;
    // si lo fuera, el servicio responde 400 («la registra la universidad»).
    const empresaNota = await pedir(`/internships/reports/${reportId}`, SID_AGRI, {
      method: "PATCH",
      body: JSON.stringify({ finalGrade: 5.0 }),
    });
    expect([400, 404]).toContain(empresaNota.status);

    const empresaCreaConNota = await pedir(
      `/internships/assignments/${assignmentId}/reports`,
      SID_AGRI,
      {
        method: "POST",
        body: JSON.stringify({
          templateId,
          periodLabel: "empresa-nota",
          content: { resumen: "intento de nota" },
          attendedHours: 10,
          finalGrade: 5.0,
        }),
      },
    );
    expect(
      [400, 403].includes(empresaCreaConNota.status),
      `empresa+nota → ${empresaCreaConNota.status} ${await empresaCreaConNota.clone().text()}`,
    ).toBe(true);

    const conNota = await pedir(`/internships/reports/${reportId}`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({
        content: { resumen: "La práctica cumplió los objetivos.", asistencia: "140 h" },
        attendedHours: 140,
        finalGrade: 6.2,
      }),
    });
    expect(conNota.status).toBe(200);
    expect(((await conNota.json()) as { finalGrade: number }).finalGrade).toBe(6.2);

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
  }, 120_000);
});
