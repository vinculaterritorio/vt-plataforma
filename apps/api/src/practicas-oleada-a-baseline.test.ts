/**
 * Medición B-1..B-4 de la Oleada A (ANTES / DESPUÉS).
 *
 * No afirma el código «deseado»: registra el status HTTP real.
 * El wrapper de evidencia pega la salida; las pruebas nuevas de
 * `practicas-puente-http.test.ts` y las ampliaciones de `practicas-http.test.ts`
 * son las que ponen rojo si se rompe la regla.
 *
 * Fixture: las postulaciones se siembran por SQL porque apply está cerrado
 * (I-30 / D1). Frase literal: ciclo no alcanzable en producción hasta la
 * decisión D1 / I-30.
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
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000b201";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b202";

const enDias = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe("M07 Oleada A · medición B-1..B-4 (baseline)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let personaDeMaria = "";
  let desafioAjeno = "";
  const titulos: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  /** Fixture: apply cerrado (D1/I-30). */
  const sembrarPostulacion = async (oportunidadId: string): Promise<string> =>
    (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO internship_application
           (opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [oportunidadId, personaDeMaria, ORG_UNACH, MARIA_VT_IDENTITY, "Fixture Oleada A baseline."],
      )
    ).rows[0]!.id;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, URL_MIGRADOR);

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });

    const maria = (
      await migrador.sinTenant<{ persona: string }>(
        `SELECT p.id AS persona FROM vt_identity vi JOIN person p ON p.id = vi.person_id WHERE vi.id = $1`,
        [MARIA_VT_IDENTITY],
      )
    ).rows[0];
    personaDeMaria = maria!.persona;

    desafioAjeno = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO challenge (organization_id, created_by, title, status, visibility)
         VALUES ($1, $2, $3, 'draft', 'private') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `VT-M07-BASE-desafio-ajeno-${Date.now()}`],
      )
    ).rows[0]!.id;
  });

  afterAll(async () => {
    await migrador.query(
      `DELETE FROM internship_checkpoint WHERE assignment_id IN (
         SELECT s.id FROM internship_assignment s
           JOIN internship_application a ON a.id = s.application_id
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE o.title LIKE 'VT-M07-BASE-%')`,
    );
    await migrador.query(
      `DELETE FROM internship_assignment WHERE application_id IN (
         SELECT a.id FROM internship_application a
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE o.title LIKE 'VT-M07-BASE-%')`,
    );
    await migrador.query(`DELETE FROM internship_opportunity WHERE title LIKE 'VT-M07-BASE-%'`);
    await migrador.query(`DELETE FROM challenge WHERE title LIKE 'VT-M07-BASE-%'`);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("B-1: POST oportunidad con subjectId de desafío ajeno", async () => {
    const titulo = `VT-M07-BASE-B1-${Date.now()}`;
    titulos.push(titulo);
    const res = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: titulo,
        subjectType: "challenge",
        subjectId: desafioAjeno,
      }),
    });
    // ANTES era 201. Tras Oleada A / D13 debe ser 400 (trinquete duro).
    console.log(`B-1 status=${res.status}`);
    expect(res.status).toBe(400);
  });

  it("B-4: assignment con tutor de otra organización", async () => {
    const titulo = `VT-M07-BASE-B4-${Date.now()}`;
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: titulo }),
      })
    ).json()) as { id: string };
    await pedir(`/internships/opportunities/${o.id}/actions/publish`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: enDias(30) }),
    });
    const appId = await sembrarPostulacion(o.id);
    await pedir(`/internships/applications/${appId}/actions/select`, SID_AGRICOLA, {
      method: "POST",
      body: "{}",
    });
    const res = await pedir(`/internships/applications/${appId}/assignment`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        startsOn: enDias(1),
        tutorMembershipId: MEMBERSHIP_MARIA_UNACH,
      }),
    });
    // ANTES era 201. Tras Oleada A el tutor ajeno debe ser 400.
    console.log(`B-4 status=${res.status}`);
    expect(res.status).toBe(400);
  });

  it("B-2: checkpoint sobre asignación completada", async () => {
    const titulo = `VT-M07-BASE-B2-${Date.now()}`;
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: titulo }),
      })
    ).json()) as { id: string };
    await pedir(`/internships/opportunities/${o.id}/actions/publish`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: enDias(30) }),
    });
    const appId = await sembrarPostulacion(o.id);
    await pedir(`/internships/applications/${appId}/actions/select`, SID_AGRICOLA, {
      method: "POST",
      body: "{}",
    });
    const a = (await (
      await pedir(`/internships/applications/${appId}/assignment`, SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ startsOn: enDias(1) }),
      })
    ).json()) as { id: string };
    await pedir(`/internships/assignments/${a.id}/actions/close`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        status: "completada",
        note: "Cierre para medir checkpoint post-cierre en baseline.",
      }),
    });
    const res = await pedir(`/internships/assignments/${a.id}/checkpoints`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        occurredOn: enDias(2),
        kind: "seguimiento",
        summary: "Intentar seguimiento después del cierre de la práctica.",
      }),
    });
    // ANTES era 201. Tras Oleada A el checkpoint post-cierre debe ser 409.
    console.log(`B-2 status=${res.status}`);
    expect(res.status).toBe(409);
  });

  it("B-3: cierre desde la universidad (API sin cambio por D7)", async () => {
    const titulo = `VT-M07-BASE-B3-${Date.now()}`;
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: titulo }),
      })
    ).json()) as { id: string };
    await pedir(`/internships/opportunities/${o.id}/actions/publish`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: enDias(30) }),
    });
    const appId = await sembrarPostulacion(o.id);
    await pedir(`/internships/applications/${appId}/actions/select`, SID_AGRICOLA, {
      method: "POST",
      body: "{}",
    });
    const a = (await (
      await pedir(`/internships/applications/${appId}/assignment`, SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ startsOn: enDias(1) }),
      })
    ).json()) as { id: string };
    const res = await pedir(`/internships/assignments/${a.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        status: "completada",
        note: "La universidad cierra la práctica publicada por la empresa.",
      }),
    });
    console.log(`B-3 status=${res.status} (D7: UI restringe; API se mantiene)`);
    expect(res.status).toBe(200);
  });
});
