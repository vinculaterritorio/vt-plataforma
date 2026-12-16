/**
 * Cobertura OpenAPI de marcos (#478) y register-taken-student canal C (#479).
 * Distancia OpenAPI y trinquete de forma: 2xx con filas.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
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

describe("M07 · marcos y canal C (HTTP)", () => {
  let app: INestApplication;
  let baseUrl: string;
  const SID_U = "5f000000-0000-4000-8000-00000000f201";
  const SID_E = "5f000000-0000-4000-8000-00000000f202";
  let marcoId = "";
  let oportunidadId = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    const address = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${address.port}`;
    const svc = app.get(SessionService);
    await svc.registerFixture(SID_U, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_E, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
  });

  afterAll(async () => {
    const urlSuper =
      process.env.DATABASE_URL?.replace(
        /\/\/[^@]+@/,
        `//postgres:${encodeURIComponent("vt_password_dev")}@`,
      ) ?? `postgresql://postgres:vt_password_dev@127.0.0.1:55432/vt`;
    const limpia = new Pool({ connectionString: urlSuper });
    const c = await limpia.connect();
    try {
      await c.query("BEGIN");
      await c.query("SET LOCAL row_security = off");
      if (oportunidadId) {
        await c.query(
          `DELETE FROM internship_assignment WHERE application_id IN (
             SELECT id FROM internship_application WHERE opportunity_id = $1)`,
          [oportunidadId],
        );
        await c.query(`DELETE FROM internship_application WHERE opportunity_id = $1`, [
          oportunidadId,
        ]);
        await c.query(`DELETE FROM internship_opportunity WHERE id = $1`, [oportunidadId]);
      }
      if (marcoId) {
        await c.query(`DELETE FROM internship_framework WHERE id = $1`, [marcoId]);
      }
      await c.query(
        `DELETE FROM person WHERE full_name LIKE 'm07-canal-c %'`,
      );
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
      await limpia.end();
      await app.close();
      await closePool();
    }
  });

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  it("GET/POST /internships/frameworks y terminate dejan filas", async () => {
    const crear = await pedir("/internships/frameworks", SID_U, {
      method: "POST",
      body: JSON.stringify({ companyOrganizationId: ORG_AGRICOLA_LAS_VEGAS, status: "vigente" }),
    });
    expect(crear.status, await crear.clone().text()).toBe(201);
    const marco = (await crear.json()) as { id: string; status: string };
    marcoId = marco.id;
    expect(marco.status).toBe("vigente");

    const lista = await pedir("/internships/frameworks", SID_U);
    expect(lista.status).toBe(200);
    const filas = (await lista.json()) as Array<{ id: string }>;
    expect(filas.some((f) => f.id === marcoId)).toBe(true);

    const term = await pedir(`/internships/frameworks/${marcoId}/actions/terminate`, SID_U, {
      method: "POST",
      body: "{}",
    });
    expect(term.status, await term.clone().text()).toBe(200);
    const cerrado = (await term.json()) as { status: string };
    expect(cerrado.status).toBe("terminado");
  });

  it("POST register-taken-student (canal C) crea asignación", async () => {
    const opp = await pedir("/internships/opportunities", SID_E, {
      method: "POST",
      body: JSON.stringify({ kind: "practica", title: "m07-canal-c cupo empresa" }),
    });
    expect(opp.status, await opp.clone().text()).toBe(201);
    oportunidadId = ((await opp.json()) as { id: string }).id;
    const closeOn = new Date();
    closeOn.setUTCDate(closeOn.getUTCDate() + 14);
    await pedir(`/internships/opportunities/${oportunidadId}/actions/publish`, SID_E, {
      method: "POST",
      body: JSON.stringify({ applicationsCloseOn: closeOn.toISOString().slice(0, 10) }),
    });

    const inicio = new Date().toISOString().slice(0, 10);
    const reg = await pedir(
      `/internships/opportunities/${oportunidadId}/actions/register-taken-student`,
      SID_E,
      {
        method: "POST",
        body: JSON.stringify({
          fullName: "m07-canal-c Alumno tomado",
          startsOn: inicio,
          universityOrganizationId: ORG_UNACH,
        }),
      },
    );
    expect(reg.status, await reg.clone().text()).toBe(201);
    const asg = (await reg.json()) as { id: string; status: string };
    expect(asg.id).toBeTruthy();
    expect(asg.status).toBeTruthy();
  });
});
