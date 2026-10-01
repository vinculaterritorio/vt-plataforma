/**
 * VT-M13-RF-005 dice «matching con empresas, proyectos o desafíos» —tres
 * sujetos— y hasta hoy sólo se había ejercido UNO.
 *
 * `TIPOS_DE_SUJETO` lleva `project`, `challenge` y `organization` desde la
 * migración 0018, y las dos suites que tocan pre-evaluaciones
 * (`financiamiento-http.test.ts` y `funding.service.test.ts`) mandan
 * `subjectType: "project"` en las diez llamadas que hacen. Los otros dos
 * caminos estaban escritos y nunca se ejecutaron: `TABLA_DE_SUJETO` los mapea a
 * las tablas `challenge` y `organization`, y esas dos tablas NO se comportan
 * igual —una está bajo RLS de tenant y la otra no (ADR-045)—, así que la
 * comprobación de visibilidad del sujeto tenía dos ramas sin medir.
 *
 * Lo que se mide aquí, y por los dos lados en cada caso:
 *
 *  1. Una pre-evaluación de un DESAFÍO queda colgada de ese desafío: se guarda
 *     con `subject_type='challenge'` y el `subject_id` del desafío, y la lista
 *     filtrada por ese par la devuelve. El lado que debe fallar: filtrando por
 *     el proyecto no sale, y filtrando por el mismo id con el tipo cambiado
 *     tampoco. Un filtro que ignorara `subject_type` pasaría el primer lado.
 *  2. Lo mismo para una ORGANIZACIÓN.
 *  3. Un desafío de OTRA organización no se puede pre-evaluar: 404. Es la rama
 *     que la comprobación de visibilidad existe para cubrir, y sin ella una
 *     organización podría dejar filas colgadas de un sujeto que no puede ver.
 *
 * Se comprueba además contra PostgreSQL —no sólo contra la respuesta del API—
 * porque lo que importa es de qué sujeto quedó colgada la fila, y eso vive en
 * la tabla.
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
const SID_UNACH = "5f000000-0000-4000-8000-00000000f001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000f002";
const FUNDAMENTO = "Tiene inicio de actividades y experiencia previa en el instrumento.";
const MARCA = "M13-SUJETOS";

interface PreEvaluacion {
  id: string;
  subjectType: string;
  subjectId: string;
  binding: boolean;
}

describe("M13 RF-005: los tres sujetos, no sólo el proyecto", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let convocatoria = "";
  let proyecto = "";
  let desafio = "";
  let desafioAjeno = "";

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const preEvaluar = (sid: string, cuerpo: Record<string, unknown>) =>
    pedir(`/funding/calls/${convocatoria}/prescreens`, sid, {
      method: "POST",
      body: JSON.stringify({ origin: "manual", outcome: "probable", rationale: FUNDAMENTO, ...cuerpo }),
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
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

    // El catálogo no lleva organization_id ni RLS: va sin tenant.
    const s = (
      await migrador.sinTenant(
        `INSERT INTO funding_source (name, kind, official_url, verified_on)
         VALUES ('${MARCA} CORFO', 'estado', 'https://www.corfo.cl', CURRENT_DATE) RETURNING id`,
      )
    ).rows[0] as { id: string };
    const i = (
      await migrador.sinTenant(
        `INSERT INTO funding_instrument (source_id, name, official_url, verified_on)
         VALUES ($1, '${MARCA} Voucher', 'https://www.corfo.cl/voucher', CURRENT_DATE) RETURNING id`,
        [s.id],
      )
    ).rows[0] as { id: string };
    convocatoria = (
      (
        await migrador.sinTenant(
          `INSERT INTO funding_call (instrument_id, name, opens_on, closes_on, official_url, verified_on)
           VALUES ($1, '${MARCA} apertura', CURRENT_DATE - 10, CURRENT_DATE + 30,
                   'https://www.corfo.cl/voucher/2026', CURRENT_DATE)
           RETURNING id`,
          [i.id],
        )
      ).rows[0] as { id: string }
    ).id;

    proyecto = (
      (
        await migrador.query(
          `INSERT INTO project (organization_id, created_by, title)
           VALUES ($1, $2, '${MARCA} proyecto') RETURNING id`,
          [ORG_UNACH, MARIA_VT_IDENTITY],
        )
      ).rows[0] as { id: string }
    ).id;

    desafio = (
      (
        await migrador.query(
          `INSERT INTO challenge (organization_id, created_by, title)
           VALUES ($1, $2, '${MARCA} desafío') RETURNING id`,
          [ORG_UNACH, MARIA_VT_IDENTITY],
        )
      ).rows[0] as { id: string }
    ).id;

    // El de la otra organización: el sujeto que NO se puede pre-evaluar.
    desafioAjeno = (
      (
        await migrador.comoOrg(
          ORG_AGRICOLA_LAS_VEGAS,
          `INSERT INTO challenge (organization_id, created_by, title)
           VALUES ($1, $2, '${MARCA} desafío ajeno') RETURNING id`,
          [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY],
        )
      ).rows[0] as { id: string }
    ).id;
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM funding_prescreen WHERE organization_id = $1`, [ORG_UNACH]);
    await migrador.sinTenant(`DELETE FROM funding_call WHERE id = $1`, [convocatoria]);
    await migrador.sinTenant(`DELETE FROM funding_instrument WHERE name = '${MARCA} Voucher'`);
    await migrador.sinTenant(`DELETE FROM funding_source WHERE name = '${MARCA} CORFO'`);
    await migrador.query(`DELETE FROM project WHERE id = $1`, [proyecto]);
    await migrador.query(`DELETE FROM challenge WHERE id = $1`, [desafio]);
    await migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM challenge WHERE id = $1`, [
      desafioAjeno,
    ]);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("una pre-evaluación de un DESAFÍO queda colgada de ese desafío", async () => {
    const res = await preEvaluar(SID_UNACH, { subjectType: "challenge", subjectId: desafio });
    const p = (await res.json()) as PreEvaluacion;
    expect(res.status, JSON.stringify(p)).toBe(201);
    expect(p.subjectType).toBe("challenge");
    expect(p.subjectId).toBe(desafio);
    // RF-006 manda igual aquí que en un proyecto.
    expect(p.binding).toBe(false);

    // El oráculo externo: de qué sujeto quedó colgada la FILA.
    const fila = (
      await migrador.query(
        `SELECT subject_type, subject_id FROM funding_prescreen WHERE id = $1`,
        [p.id],
      )
    ).rows[0] as { subject_type: string; subject_id: string };
    expect(fila).toEqual({ subject_type: "challenge", subject_id: desafio });

    // El lado que debe salir vacío: el proyecto no la tiene.
    const delProyecto = (await (
      await pedir(`/funding/prescreens?subjectType=project&subjectId=${proyecto}`, SID_UNACH)
    ).json()) as PreEvaluacion[];
    expect(delProyecto.map((x) => x.id)).not.toContain(p.id);

    // Y el que caza un filtro que ignore el TIPO: mismo id, otro tipo.
    const mismoIdOtroTipo = (await (
      await pedir(`/funding/prescreens?subjectType=organization&subjectId=${desafio}`, SID_UNACH)
    ).json()) as PreEvaluacion[];
    expect(mismoIdOtroTipo.map((x) => x.id)).not.toContain(p.id);

    const delDesafio = (await (
      await pedir(`/funding/prescreens?subjectType=challenge&subjectId=${desafio}`, SID_UNACH)
    ).json()) as PreEvaluacion[];
    expect(delDesafio.map((x) => x.id)).toContain(p.id);
  });

  it("una pre-evaluación de una ORGANIZACIÓN queda colgada de esa organización", async () => {
    const res = await preEvaluar(SID_UNACH, {
      subjectType: "organization",
      subjectId: ORG_UNACH,
    });
    const p = (await res.json()) as PreEvaluacion;
    expect(res.status, JSON.stringify(p)).toBe(201);
    expect(p.subjectType).toBe("organization");
    expect(p.subjectId).toBe(ORG_UNACH);

    const fila = (
      await migrador.query(
        `SELECT subject_type, subject_id FROM funding_prescreen WHERE id = $1`,
        [p.id],
      )
    ).rows[0] as { subject_type: string; subject_id: string };
    expect(fila).toEqual({ subject_type: "organization", subject_id: ORG_UNACH });

    const deLaOrg = (await (
      await pedir(`/funding/prescreens?subjectType=organization&subjectId=${ORG_UNACH}`, SID_UNACH)
    ).json()) as PreEvaluacion[];
    expect(deLaOrg.map((x) => x.id)).toContain(p.id);

    const delDesafio = (await (
      await pedir(`/funding/prescreens?subjectType=challenge&subjectId=${desafio}`, SID_UNACH)
    ).json()) as PreEvaluacion[];
    expect(delDesafio.map((x) => x.id)).not.toContain(p.id);
  });

  it("un desafío de otra organización no se puede pre-evaluar", async () => {
    const res = await preEvaluar(SID_UNACH, {
      subjectType: "challenge",
      subjectId: desafioAjeno,
    });
    expect(res.status).toBe(404);

    // Y no dejó nada escrito: el 404 tiene que llegar ANTES del INSERT.
    const cuantas = (
      await migrador.sinTenant(
        `SELECT count(*)::int AS n FROM funding_prescreen WHERE subject_id = $1`,
        [desafioAjeno],
      )
    ).rows[0] as { n: number };
    expect(cuantas.n).toBe(0);
  });

  it("un tipo de sujeto que no existe se rechaza y nombra los tres válidos", async () => {
    const res = await preEvaluar(SID_UNACH, { subjectType: "empresa", subjectId: ORG_UNACH });
    expect(res.status).toBe(400);
    const cuerpo = (await res.json()) as { error: { message: string } };
    expect(cuerpo.error.message).toMatch(/project.*challenge.*organization/);
  });
});
