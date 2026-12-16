/**
 * #364 y B2 · D14 — quién postula a una práctica.
 *
 * #364: un cuerpo con `applicantPersonId` es 400. B2 reabre la ruta sólo para
 * universidades con `enrollmentId`. Empresa y operador siguen en 403.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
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
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { MENSAJE_POSTULACION_CERRADA } from "./modules/internships/internship.service";
import { asegurarInscripcionEstudiante } from "./pruebas/asegurar-inscripcion-estudiante";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRICOLA = "36400000-0000-4000-8000-000000000001";
const SID_UNACH = "36400000-0000-4000-8000-000000000002";
const SID_UBB = "36400000-0000-4000-8000-000000000003";
const SID_MARIA_ST = "36400000-0000-4000-8000-000000000004";

interface Persona {
  identidad: string;
  persona: string;
  nombre: string;
}
interface Postulacion {
  id: string;
  applicantName: string | null;
  applicantOrganizationName: string | null;
}
interface Fila {
  applicant_person_id: string;
  applicant_organization_id: string;
  registered_by: string;
}

describe("#364 y B2 · D14: universidad postula; empresa 403; sin nombre antes de seleccionar", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let maria: Persona;
  let carla: Persona;
  const oportunidades: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const postular = (oportunidad: string, sid: string, cuerpo: unknown) =>
    pedir(`/internships/opportunities/${oportunidad}/applications`, sid, {
      method: "POST",
      body: JSON.stringify(cuerpo),
    });
  const filasDe = async (oportunidad: string) =>
    (
      await migrador.query<Fila>(
        `SELECT applicant_person_id, applicant_organization_id, registered_by
           FROM internship_application WHERE opportunity_id = $1 ORDER BY created_at`,
        [oportunidad],
      )
    ).rows;

  const publicada = async (titulo: string) => {
    const o = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ kind: "practica", title: titulo }),
      })
    ).json()) as { id: string };
    await pedir(`/internships/opportunities/${o.id}/actions/publish`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: "2030-12-31" }),
    });
    oportunidades.push(o.id);
    return o.id;
  };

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
    await svc.registerFixture(SID_UBB, {
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
    });
    await svc.registerFixture(SID_MARIA_ST, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
    });

    const de = async (identidad: string): Promise<Persona> => {
      const fila = (
        await migrador.sinTenant<{ persona: string; nombre: string }>(
          `SELECT p.id AS persona, p.full_name AS nombre
             FROM vt_identity vi JOIN person p ON p.id = vi.person_id WHERE vi.id = $1`,
          [identidad],
        )
      ).rows[0];
      expect(fila).toBeTruthy();
      return { identidad, persona: fila!.persona, nombre: fila!.nombre };
    };
    maria = await de(MARIA_VT_IDENTITY);
    carla = await de(CARLA_VT_IDENTITY);
  }, 90_000);

  afterAll(async () => {
    if (oportunidades.length) {
      await migrador.query(`DELETE FROM internship_opportunity WHERE id = ANY($1::uuid[])`, [
        oportunidades,
      ]);
    }
    await migrador?.end();
    await app?.close();
    await closePool();
  });

  const sinCorrelacion = async (res: Response) => {
    const texto = await res.text();
    const { correlationId: _c, ...resto } =
      (JSON.parse(texto) as { error?: Record<string, unknown> }).error ?? {};
    return { estado: res.status, ...resto, texto };
  };
  const CERRADA = {
    estado: 403,
    code: "VT_AUTH_FORBIDDEN",
    message: MENSAJE_POSTULACION_CERRADA,
    details: [],
  };

  it("applicantPersonId en el cuerpo es 400 (#364), sin fila", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, applicantPersonId");
    const res = await postular(oportunidad, SID_UNACH, {
      enrollmentId: randomUUID(),
      applicantPersonId: carla.persona,
      motivation: "A nombre de otra.",
    });
    expect(res.status, await res.clone().text()).toBe(400);
    expect(await filasDe(oportunidad)).toEqual([]);
  });

  it("empresa y operador siguen en 403 (D14)", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, no universidad");
    for (const [que, sid] of [
      ["empresa", SID_AGRICOLA],
      ["Secretaría Técnica", SID_MARIA_ST],
    ] as const) {
      const { texto, ...r } = await sinCorrelacion(await postular(oportunidad, sid, {}));
      expect(r, `${que}: ${texto}`).toEqual(CERRADA);
    }
    expect(await filasDe(oportunidad)).toEqual([]);
  });

  it("universidad sin enrollmentId válido no escribe", async () => {
    const oportunidad = await publicada("ZQ-364 práctica, sin inscripción");
    const res = await postular(oportunidad, SID_UNACH, { motivation: "Quiero." });
    expect([400, 404, 409]).toContain(res.status);
    expect(await filasDe(oportunidad)).toEqual([]);
  });

  it("RF-009 por los dos lados: cada una ve la suya con nombre; quien publica, sin nombre hasta seleccionar", async () => {
    const oportunidad = await publicada("ZQ-314 práctica, cada una la suya");
    await asegurarInscripcionEstudiante(migrador, ORG_UNACH, maria.persona, maria.identidad);
    await asegurarInscripcionEstudiante(migrador, ORG_UBB, carla.persona, carla.identidad);

    const sembrar = async (org: string, persona: Persona) =>
      (
        await migrador.comoOrgEIdentidad<{ id: string }>(
          org,
          persona.identidad,
          `INSERT INTO internship_application
             (opportunity_id, applicant_person_id, applicant_organization_id, registered_by)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [oportunidad, persona.persona, org, persona.identidad],
        )
      ).rows[0]!.id;
    const deMaria = await sembrar(ORG_UNACH, maria);
    await sembrar(ORG_UBB, carla);

    const lista = async (sid: string) =>
      (await (await pedir(`/internships/opportunities/${oportunidad}/applications`, sid)).json()) as Postulacion[];
    expect((await lista(SID_UNACH)).map((p) => p.applicantName)).toEqual([maria.nombre]);
    expect((await lista(SID_UBB)).map((p) => p.applicantName)).toEqual([carla.nombre]);
    const antes = await lista(SID_AGRICOLA);
    expect(antes.map((p) => p.applicantName)).toEqual([null, null]);
    expect(antes.every((p) => p.applicantOrganizationName)).toBe(true);

    const elige = await pedir(`/internships/applications/${deMaria}/actions/select`, SID_AGRICOLA, {
      method: "POST",
      body: "{}",
    });
    expect(elige.status, await elige.clone().text()).toBe(200);
    const despues = await lista(SID_AGRICOLA);
    expect(despues.map((p) => p.applicantName).sort()).toEqual([maria.nombre, null].sort());
    expect(JSON.stringify(despues)).not.toContain(carla.nombre);
  });
});
