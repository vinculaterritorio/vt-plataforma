/**
 * M07 Oleada B · B1 — oferta universitaria por HTTP.
 * ANTES/DESPUÉS en gobernanza/evidencia/m07-oleada-b/b1/ANTES_DESPUES.md.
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
const SID_AGRI = "5f000000-0000-4000-8000-00000000b101";
const SID_UNACH = "5f000000-0000-4000-8000-00000000b102";

describe("M07 B1: oferta universitaria por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let programId = "";
  let opportunityId = "";
  let cupoId = "";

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
    if (opportunityId) {
      await migrador.query(
        `DELETE FROM internship_opportunity_program WHERE opportunity_id = $1`,
        [opportunityId],
      );
      await migrador.query(`DELETE FROM internship_opportunity WHERE id = $1`, [opportunityId]);
    }
    if (cupoId) {
      await migrador.query(`DELETE FROM internship_supply WHERE id = $1`, [cupoId]);
    }
    if (programId) {
      await migrador.query(`DELETE FROM academic_program WHERE id = $1`, [programId]);
    }
    await app?.close();
    await closePool();
  });

  it("DESPUÉS: GET /internships/programs responde 200 (ANTES de B1 era 404)", async () => {
    const res = await pedir("/internships/programs", SID_UNACH);
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  it("universidad crea carrera; empresa recibe 403", async () => {
    const creada = await pedir("/internships/programs", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        name: `Carrera B1 ${Date.now()}`,
        level: "profesional",
      }),
    });
    expect(creada.status).toBe(201);
    const body = (await creada.json()) as { id: string };
    programId = body.id;

    const empresa = await pedir("/internships/programs", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        name: "Carrera ilegal empresa",
        level: "profesional",
      }),
    });
    expect(empresa.status).toBe(403);
  });

  it("cupo en borrador: empresa ve 0; tras publicar ve el rango", async () => {
    const cupo = await pedir("/internships/supply", SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        programId,
        period: "2027-1",
        kinds: ["practica"],
        studentsMin: 2,
        studentsMax: 5,
      }),
    });
    expect(cupo.status).toBe(201);
    cupoId = ((await cupo.json()) as { id: string }).id;

    const borrador = await pedir("/internships/supply?period=2027-1", SID_AGRI);
    expect(borrador.status).toBe(200);
    const enBorrador = ((await borrador.json()) as { id: string }[]).filter((c) => c.id === cupoId);
    expect(enBorrador).toHaveLength(0);

    const pub = await pedir(`/internships/supply/${cupoId}/actions/publish`, SID_UNACH, {
      method: "POST",
      body: "{}",
    });
    expect(pub.status).toBe(200);

    const publicados = await pedir("/internships/supply?period=2027-1", SID_AGRI);
    expect(publicados.status).toBe(200);
    const visto = (
      (await publicados.json()) as { id: string; studentsMin: number; studentsMax: number }[]
    ).find((c) => c.id === cupoId);
    expect(visto).toBeTruthy();
    expect(visto!.studentsMin).toBe(2);
    expect(visto!.studentsMax).toBe(5);
  });

  it("empresa dirige oportunidad a carrera; 409 si ya publicada", async () => {
    const opp = await pedir("/internships/opportunities", SID_AGRI, {
      method: "POST",
      body: JSON.stringify({
        kind: "practica",
        title: `Opp B1 ${Date.now()}`,
        hostArea: "Área de packing",
        vacancies: 1,
      }),
    });
    expect(opp.status).toBe(201);
    const oppBody = (await opp.json()) as { id: string; hostArea?: string };
    opportunityId = oppBody.id;
    expect(oppBody.hostArea).toBe("Área de packing");

    const dir = await pedir(`/internships/opportunities/${opportunityId}/programs`, SID_AGRI, {
      method: "PUT",
      body: JSON.stringify({ programIds: [programId] }),
    });
    expect(dir.status).toBe(200);

    const pub = await pedir(`/internships/opportunities/${opportunityId}/actions/publish`, SID_AGRI, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: "2030-12-31" }),
    });
    expect(pub.status).toBe(200);

    const otra = await pedir(`/internships/opportunities/${opportunityId}/programs`, SID_AGRI, {
      method: "PUT",
      body: JSON.stringify({ programIds: [] }),
    });
    expect(otra.status).toBe(409);

    const filtradas = await pedir(
      `/internships/opportunities?programId=${programId}`,
      SID_UNACH,
    );
    expect(filtradas.status).toBe(200);
    const ids = ((await filtradas.json()) as { id: string }[]).map((o) => o.id);
    expect(ids).toContain(opportunityId);
  });
});
