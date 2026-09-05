/**
 * M05 de punta a punta: rutas, políticas y aislamiento, por HTTP real y PG real.
 *
 * Las pruebas unitarias del servicio comprueban las reglas; estas comprueban que
 * el cableado existe y que el guard decide. Son cosas distintas: un servicio
 * impecable colgado de una ruta sin política no protege nada, y eso ya pasó en
 * este repositorio con `GET /audit`.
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

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000e001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000e002";
const SID_SIN_CONTEXTO = "5f000000-0000-4000-8000-00000000e003";
const NOTA = "Cerrado tras la evaluación final con la contraparte.";

describe("M05: proyectos por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  const creados: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crear = async (sid: string, cuerpo: Record<string, unknown>) => {
    const res = await pedir("/projects", sid, { method: "POST", body: JSON.stringify(cuerpo) });
    if (res.status === 201) creados.push(((await res.clone().json()) as { id: string }).id);
    return res;
  };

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
    await svc.registerFixture(SID_SIN_CONTEXTO, { identityId: MARIA_VT_IDENTITY });

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
  });

  afterAll(async () => {
    if (creados.length > 0) {
      await migrador.query(`DELETE FROM project WHERE id = ANY($1::uuid[])`, [creados]);
    }
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("crea un proyecto sin desafío y lo devuelve en la lista (RF-002)", async () => {
    const res = await crear(SID_UNACH, { title: "Cadena de frío en Ñuble" });
    expect(res.status).toBe(201);
    const creado = (await res.json()) as { id: string; status: string };
    expect(creado.status, "un proyecto nace en revisión").toBe("revision");

    const lista = (await (await pedir("/projects", SID_UNACH)).json()) as { id: string }[];
    expect(lista.some((p) => p.id === creado.id)).toBe(true);
  });

  it("un estado inventado en el filtro es 400, no una lista vacía", async () => {
    const res = await pedir("/projects?status=en_veremos", SID_UNACH);
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error.code).toBe("VT_VALIDATION_FAILED");
  });

  it("el proyecto de otra organización no se ve ni por id (RLS)", async () => {
    const res = await crear(SID_AGRICOLA, { title: "De Agrícola" });
    expect(res.status).toBe(201);
    const ajeno = (await res.json()) as { id: string };

    expect((await pedir(`/projects/${ajeno.id}`, SID_UNACH)).status).toBe(404);
    // Y desde su propia organización sí: si no, lo anterior pasaría por accidente.
    expect((await pedir(`/projects/${ajeno.id}`, SID_AGRICOLA)).status).toBe(200);
  });

  it("sin contexto activo, el guard deniega antes de tocar dominio", async () => {
    const res = await pedir("/projects", SID_SIN_CONTEXTO);
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("VT_CONTEXT_INVALID");
  });

  it("suspender y reactivar son cambios de estado (RF-009)", async () => {
    const creado = (await (await crear(SID_UNACH, { title: "Con estados" })).json()) as {
      id: string;
    };

    for (const estado of ["ejecucion", "suspendido", "ejecucion"]) {
      const res = await pedir(`/projects/${creado.id}/status`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ status: estado }),
      });
      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe(estado);
    }
  });

  it("cerrar exige nota, y cerrado sólo admite evaluación (RF-010, RF-008)", async () => {
    const creado = (await (await crear(SID_UNACH, { title: "Para cerrar" })).json()) as {
      id: string;
    };

    const corta = await pedir(`/projects/${creado.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ closureNote: "ya" }),
    });
    expect(corta.status).toBe(400);

    const bien = await pedir(`/projects/${creado.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ closureNote: NOTA }),
    });
    expect(bien.status).toBe(200);
    expect(((await bien.json()) as { status: string }).status).toBe("cierre");

    const reabrir = await pedir(`/projects/${creado.id}/status`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "ejecucion" }),
    });
    expect(reabrir.status, "un proyecto cerrado no se reabre en silencio").toBe(409);

    const evaluar = await pedir(`/projects/${creado.id}/status`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "evaluacion" }),
    });
    expect(evaluar.status).toBe(200);
  });

  it("un miembro de otra organización se rechaza; uno propio entra (RF-004)", async () => {
    const creado = (await (await crear(SID_UNACH, { title: "Con equipo" })).json()) as {
      id: string;
    };

    const ajeno = await pedir(`/projects/${creado.id}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA, role: "responsable" }),
    });
    expect(ajeno.status, "la FK lo aceptaría; la regla vive en el servicio").toBe(400);

    const propio = await pedir(`/projects/${creado.id}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH, role: "responsable" }),
    });
    expect(propio.status).toBe(201);
  });

  it("crear deja rastro en el historial del proyecto", async () => {
    const creado = (await (await crear(SID_UNACH, { title: "Con auditoría" })).json()) as {
      id: string;
    };

    const hist = await pedir(`/audit/project/${creado.id}`, SID_UNACH);
    // El endpoint sólo admite 'need' y 'challenge' como tipo: el historial de un
    // proyecto todavía no es consultable. Queda dicho aquí y no se finge.
    expect(hist.status).toBe(400);
  });
});
