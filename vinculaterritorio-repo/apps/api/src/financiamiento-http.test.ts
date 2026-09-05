/**
 * M13 de punta a punta con PostgreSQL real.
 *
 * Lo que aquí se mide y no se puede medir con un doble: que los dos vocabularios
 * son disjuntos **en la base**, no sólo en una lista de TypeScript. Si alguien
 * borrara la validación del servicio, el CHECK seguiría rechazándolo — y eso se
 * comprueba atacando la tabla directamente al final.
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

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000e001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000e002";
const FUNDAMENTO = "Tiene inicio de actividades y experiencia previa en el instrumento.";

interface PreEvaluacion {
  id: string;
  outcome: string;
  origin: string;
  binding: boolean;
}
interface Postulacion {
  id: string;
  status: string;
  officialResult: string | null;
  resultSourceUrl: string | null;
}

describe("M13: financiamiento por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  // Los datos de tenant de este archivo son TODOS de UnACh: el proyecto, sus
  // pre-evaluaciones y sus postulaciones. Agrícola sólo entra por HTTP, para
  // comprobar que no ve nada, y nunca escribe. Por eso el tenant por defecto es
  // ORG_UNACH y no hace falta ningún `comoOrg`. El catálogo (funding_source,
  // funding_instrument, funding_call) no lleva organization_id ni RLS: va por
  // `sinTenant`.
  let migrador: MigradorConTenant;
  let convocatoria = "";
  let proyecto = "";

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
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // El catálogo lo mantiene plataforma: se siembra como migrador. Estas tres
    // tablas no tienen organization_id ni RLS, así que van sin tenant.
    const s = (
      await migrador.sinTenant(
        `INSERT INTO funding_source (name, kind, official_url, verified_on)
         VALUES ('CORFO test', 'estado', 'https://www.corfo.cl', CURRENT_DATE) RETURNING id`,
      )
    ).rows[0] as { id: string };
    const i = (
      await migrador.sinTenant(
        `INSERT INTO funding_instrument (source_id, name, official_url, verified_on)
         VALUES ($1, 'Voucher de Innovacion', 'https://www.corfo.cl/voucher', CURRENT_DATE)
         RETURNING id`,
        [s.id],
      )
    ).rows[0] as { id: string };
    const c = (
      await migrador.sinTenant(
        `INSERT INTO funding_call (instrument_id, name, opens_on, closes_on, official_url, verified_on)
         VALUES ($1, 'Voucher 2026 segunda apertura', CURRENT_DATE - 10, CURRENT_DATE + 30,
                 'https://www.corfo.cl/voucher/2026-2', CURRENT_DATE)
         RETURNING id`,
        [i.id],
      )
    ).rows[0] as { id: string };
    convocatoria = c.id;

    const p = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Proyecto financiable') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    proyecto = p.id;
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM funding_application WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.query(`DELETE FROM funding_prescreen WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoria]);
    await migrador.sinTenant(`DELETE FROM funding_instrument WHERE name = 'Voucher de Innovacion'`);
    await migrador.sinTenant(`DELETE FROM funding_source WHERE name = 'CORFO test'`);
    await migrador.query(`DELETE FROM project WHERE id = $1`, [proyecto]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("el catálogo se ve desde cualquier organización, con su fuente (RF-003, RF-004)", async () => {
    for (const sid of [SID_UNACH, SID_AGRICOLA]) {
      const res = await pedir("/funding/calls?open=true", sid);
      expect(res.status).toBe(200);
      const filas = (await res.json()) as { id: string; officialUrl: string; verifiedOn: string }[];
      const nuestra = filas.find((f) => f.id === convocatoria)!;
      expect(nuestra, "una convocatoria es información común").toBeTruthy();
      expect(nuestra.officialUrl).toMatch(/^https:\/\//);
      expect(nuestra.verifiedOn, "sin fecha de verificación sería un rumor").toBeTruthy();
    }
  });

  it("P0 RF-006: una pre-evaluación no puede decir «aprobado», y se explica", async () => {
    const res = await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "ia",
        outcome: "aprobado",
        rationale: FUNDAMENTO,
      }),
    });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message, "quien lo lee tiene que entender la regla").toMatch(
      /no es una decisión/i,
    );
  });

  it("la que sí vale sale marcada como no vinculante (RF-006)", async () => {
    const res = await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "ia",
        outcome: "probable",
        rationale: FUNDAMENTO,
        criteria: [
          { label: "Inicio de actividades", status: "cumplido" },
          { label: "Carta de compromiso", status: "faltante" },
          { label: "Tamaño de empresa", status: "dudoso" },
        ],
      }),
    });
    expect(res.status).toBe(201);
    const p = (await res.json()) as PreEvaluacion;
    expect(p.binding, "el dato mismo lo dice, no sólo la pantalla").toBe(false);
    expect(p.origin).toBe("ia");

    const criterios = (await (
      await pedir(`/funding/prescreens/${p.id}/criteria`, SID_UNACH)
    ).json()) as { status: string }[];
    expect(criterios.map((c) => c.status).sort()).toEqual(["cumplido", "dudoso", "faltante"]);
  });

  it("P0 RF-011: un resultado oficial sin fuente verificable no se registra", async () => {
    const app1 = (await (
      await pedir(`/funding/calls/${convocatoria}/applications`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ title: "Postulación Voucher", projectId: proyecto }),
      })
    ).json()) as Postulacion;
    expect(app1.status).toBe("preparacion");

    // Antes de presentar no hay resultado posible.
    expect(
      (
        await pedir(`/funding/applications/${app1.id}/actions/record-result`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({
            result: "adjudicado",
            sourceUrl: "https://www.corfo.cl/r",
            verifiedOn: "2026-09-05",
          }),
        })
      ).status,
    ).toBe(409);

    await pedir(`/funding/applications/${app1.id}/actions/submit`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ submittedOn: "2026-09-01", reference: "FOLIO-123" }),
    });

    const sinFuente = await pedir(
      `/funding/applications/${app1.id}/actions/record-result`,
      SID_UNACH,
      { method: "POST", body: JSON.stringify({ result: "adjudicado" }) },
    );
    expect(sinFuente.status).toBe(400);
    expect(((await sinFuente.json()) as any).error.message).toMatch(/fuente|correo/i);

    const conFuente = await pedir(
      `/funding/applications/${app1.id}/actions/record-result`,
      SID_UNACH,
      {
        method: "POST",
        body: JSON.stringify({
          result: "adjudicado",
          sourceUrl: "https://www.corfo.cl/resultados/2026-2",
          verifiedOn: "2026-09-05",
        }),
      },
    );
    expect(conFuente.status).toBe(200);
    const cerrada = (await conFuente.json()) as Postulacion;
    expect(cerrada.officialResult).toBe("adjudicado");
    expect(cerrada.resultSourceUrl).toMatch(/^https:\/\//);
  });

  it("y la BASE lo rechazaría igual aunque el servicio fallara", async () => {
    // Es el punto entero del diseño: el control no depende de que nadie olvide
    // una validación. Se ataca la tabla directamente.
    await expect(
      migrador.query(
        `INSERT INTO funding_prescreen
           (organization_id, call_id, subject_type, subject_id, origin, outcome, rationale)
         VALUES ($1, $2, 'project', $3, 'ia', 'adjudicado', $4)`,
        [ORG_UNACH, convocatoria, proyecto, FUNDAMENTO],
      ),
      "una pre-evaluación no puede escribir la palabra de una decisión",
    ).rejects.toThrow(/funding_prescreen_outcome_check|check constraint/i);

    await expect(
      migrador.query(
        `UPDATE funding_application SET official_result = 'adjudicado',
                result_source_url = NULL, result_verified_on = NULL
          WHERE organization_id = $1`,
        [ORG_UNACH],
      ),
      "no hay resultado oficial sin fuente",
    ).rejects.toThrow(/resultado_verificado|check constraint/i);
  });

  it("un proyecto que no se ve no se pre-evalúa (RF-005)", async () => {
    // El proyecto EXISTE y es de UnACh; desde Agrícola no se ve.
    const res = await pedir(`/funding/calls/${convocatoria}/prescreens`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        subjectType: "project",
        subjectId: proyecto,
        origin: "manual",
        outcome: "probable",
        rationale: FUNDAMENTO,
      }),
    });
    expect(res.status).toBe(404);
  });

  it("la pre-evaluación de otra organización no se ve (RLS)", async () => {
    const lista = (await (await pedir("/funding/prescreens", SID_AGRICOLA)).json()) as PreEvaluacion[];
    expect(lista.length).toBe(0);
  });

  it("las postulaciones de un proyecto se listan por proyecto (M05 RF-011)", async () => {
    const lista = (await (
      await pedir(`/funding/applications?projectId=${proyecto}`, SID_UNACH)
    ).json()) as Postulacion[];
    expect(lista.length).toBeGreaterThan(0);
  });
});
