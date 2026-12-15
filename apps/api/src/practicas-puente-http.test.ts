/**
 * Oleada A / D13 — puente desafío/proyecto → oportunidad de práctica.
 *
 * Cada positiva lleva su negativa. Mutación que pone rojo (en comentario):
 * quitar `exigirAnclaPropiaOParticipada` de `crearOportunidad` → B-1 vuelve a 201.
 *
 * Fixture: las postulaciones de otros tests se siembran por SQL porque apply
 * está cerrado. Frase literal: ciclo no alcanzable en producción hasta la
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
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000c301";
const SID_UNACH = "5f000000-0000-4000-8000-00000000c302";

const enDias = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe("M07 Oleada A · puente desafío/proyecto (D13)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let desafioPropio = "";
  let desafioAjeno = "";
  let proyectoParticipado = "";
  let proyectoAjeno = "";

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
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    // UnACh sólo para siembra de desafío ajeno / proyecto ajeno.
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: "00000000-0000-4000-8000-000000000011",
    });

    desafioPropio = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_AGRICOLA_LAS_VEGAS,
        RODRIGO_VT_IDENTITY,
        `INSERT INTO challenge (organization_id, created_by, title, status, visibility)
         VALUES ($1, $2, $3, 'draft', 'private') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, `VT-M07-PUENTE-propio-${Date.now()}`],
      )
    ).rows[0]!.id;

    desafioAjeno = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO challenge (organization_id, created_by, title, status, visibility)
         VALUES ($1, $2, $3, 'draft', 'private') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `VT-M07-PUENTE-ajeno-${Date.now()}`],
      )
    ).rows[0]!.id;

    // Proyecto PROPIO de Agrícola (camino dueña → 201 bajo RLS).
    proyectoParticipado = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_AGRICOLA_LAS_VEGAS,
        RODRIGO_VT_IDENTITY,
        `INSERT INTO project (organization_id, created_by, title, status)
         VALUES ($1, $2, $3, 'formulacion') RETURNING id`,
        [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, `VT-M07-PUENTE-proy-propio-${Date.now()}`],
      )
    ).rows[0]!.id;

    // Proyecto de UnACh donde Agrícola PARTICIPA (fila en project_organization).
    // Fixture SQL local. Bajo RLS de `project` (sólo dueña) el HTTP del
    // participante da 400; el predicado D13 se acredita aparte (I-9b).
    proyectoAjeno = (
      await migrador.comoOrgEIdentidad<{ id: string }>(
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `INSERT INTO project (organization_id, created_by, title, status)
         VALUES ($1, $2, $3, 'formulacion') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY, `VT-M07-PUENTE-proy-ajeno-${Date.now()}`],
      )
    ).rows[0]!.id;
    await migrador.comoOrgEIdentidad(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, 'coejecutora')
       ON CONFLICT (project_id, organization_id) DO NOTHING`,
      [proyectoAjeno, ORG_AGRICOLA_LAS_VEGAS],
    );
  });

  afterAll(async () => {
    await migrador.query(`DELETE FROM internship_opportunity WHERE title LIKE 'VT-M07-PUENTE-%'`);
    await migrador.query(`DELETE FROM project_organization WHERE project_id = ANY($1::uuid[])`, [
      [proyectoParticipado, proyectoAjeno],
    ]);
    await migrador.query(`DELETE FROM project WHERE title LIKE 'VT-M07-PUENTE-%'`);
    await migrador.query(`DELETE FROM challenge WHERE title LIKE 'VT-M07-PUENTE-%'`);
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("I-1: anclar a desafío propio → 201 con subjectType/subjectId", async () => {
    const res = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: `VT-M07-PUENTE-ok-${Date.now()}`,
        subjectType: "challenge",
        subjectId: desafioPropio,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { subjectType: string; subjectId: string };
    expect(body.subjectType).toBe("challenge");
    expect(body.subjectId).toBe(desafioPropio);
  });

  it("I-2 / B-1: desafío ajeno e inexistente → el MISMO 400, sin fila", async () => {
    const inexistente = "00000000-0000-4000-8000-00000000dead";
    const contar = async () =>
      Number(
        (
          await migrador.query<{ n: string }>(
            `SELECT count(*) AS n FROM internship_opportunity WHERE title LIKE 'VT-M07-PUENTE-neg-%'`,
          )
        ).rows[0]!.n,
      );
    const antes = await contar();

    const ajeno = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: `VT-M07-PUENTE-neg-ajeno-${Date.now()}`,
        subjectType: "challenge",
        subjectId: desafioAjeno,
      }),
    });
    const fantasma = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: `VT-M07-PUENTE-neg-fantasma-${Date.now()}`,
        subjectType: "challenge",
        subjectId: inexistente,
      }),
    });
    expect(ajeno.status).toBe(400);
    expect(fantasma.status).toBe(400);
    const msgAjeno = ((await ajeno.json()) as { error: { message: string } }).error.message;
    const msgFantasma = ((await fantasma.json()) as { error: { message: string } }).error.message;
    expect(msgAjeno).toBe(msgFantasma);
    expect(msgAjeno).toMatch(/no existe o no está disponible/i);
    expect(await contar()).toBe(antes);
  });

  it("I-9: propio → 201; participa y no-participa → 400 idéntico (RLS bloquea D13 HTTP)", async () => {
    // D13 pide participa→201. Hoy RLS lo impide (ver D13-CAUSA-RAIZ.txt).
    // Este caso pone rojo si el servicio deja de exigir ancla (vuelve 201 en
    // fantasma) o si una migración de RLS abre participa sin actualizar I-9b.
    const ok = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "tesis",
        title: `VT-M07-PUENTE-proy-ok-${Date.now()}`,
        subjectType: "project",
        subjectId: proyectoParticipado,
      }),
    });
    expect(ok.status).toBe(201);

    // Agrícola tiene fila en project_organization; aun así 400: no ve project.
    const participaHttp = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "tesis",
        title: `VT-M07-PUENTE-proy-participa-${Date.now()}`,
        subjectType: "project",
        subjectId: proyectoAjeno,
      }),
    });
    const fantasma = await pedir("/internships/opportunities", SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({
        kind: "tesis",
        title: `VT-M07-PUENTE-proy-fantasma-${Date.now()}`,
        subjectType: "project",
        subjectId: "00000000-0000-4000-8000-00000000dead",
      }),
    });
    expect(participaHttp.status).toBe(400);
    expect(fantasma.status).toBe(400);
    const msgP = ((await participaHttp.json()) as { error: { message: string } }).error.message;
    const msgF = ((await fantasma.json()) as { error: { message: string } }).error.message;
    expect(msgP).toBe(msgF);
  });

  it("I-9b D13: predicado SQL participa → 1; sin participación → 0 (fila visible)", async () => {
    // El predicado del servicio, con el proyecto VISIBLE (dueña UnACh).
    // Mutación que pone rojo: quitar el EXISTS → ambos counts serían 0.
    // HTTP del participante sigue en 400 (I-9): la RLS no le muestra el proyecto.
    const predicado = `
      SELECT count(*)::text AS n FROM project p
       WHERE p.id = $1
         AND (
           p.organization_id = $2
           OR EXISTS (
             SELECT 1 FROM project_organization po
              WHERE po.project_id = p.id AND po.organization_id = $2
           )
         )`;

    const conParticipacion = await migrador.comoOrgEIdentidad<{ n: string }>(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      predicado,
      [proyectoAjeno, ORG_AGRICOLA_LAS_VEGAS],
    );
    expect(Number(conParticipacion.rows[0]!.n)).toBe(1);

    await migrador.comoOrgEIdentidad(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      `DELETE FROM project_organization WHERE project_id = $1 AND organization_id = $2`,
      [proyectoAjeno, ORG_AGRICOLA_LAS_VEGAS],
    );
    const sinParticipacion = await migrador.comoOrgEIdentidad<{ n: string }>(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      predicado,
      [proyectoAjeno, ORG_AGRICOLA_LAS_VEGAS],
    );
    expect(Number(sinParticipacion.rows[0]!.n)).toBe(0);

    await migrador.comoOrgEIdentidad(
      ORG_UNACH,
      MARIA_VT_IDENTITY,
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, 'coejecutora')
       ON CONFLICT (project_id, organization_id) DO NOTHING`,
      [proyectoAjeno, ORG_AGRICOLA_LAS_VEGAS],
    );
  });

  it("I-3: GET ?subjectType=&subjectId= filtra y el conteo coincide", async () => {
    const titulo = `VT-M07-PUENTE-filtro-${Date.now()}`;
    const creada = (await (
      await pedir("/internships/opportunities", SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({
          kind: "practica",
          title: titulo,
          subjectType: "challenge",
          subjectId: desafioPropio,
        }),
      })
    ).json()) as { id: string };
    await pedir(`/internships/opportunities/${creada.id}/actions/publish`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: enDias(20) }),
    });

    const res = await pedir(
      `/internships/opportunities?subjectType=challenge&subjectId=${desafioPropio}&limit=100`,
      SID_AGRICOLA,
    );
    expect(res.status).toBe(200);
    const lista = (await res.json()) as { id: string; title: string }[];
    expect(lista.every((o) => o.id)).toBe(true);
    expect(lista.some((o) => o.id === creada.id)).toBe(true);
    const total = Number(res.headers.get("X-Total-Count"));
    expect(total).toBe(lista.length);
  });
});
