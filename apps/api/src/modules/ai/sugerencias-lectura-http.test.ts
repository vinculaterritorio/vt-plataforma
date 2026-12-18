/**
 * GET /needs/:id/suggestions — leer las sugerencias VIGENTES con su disposición.
 *
 * El defecto que cierra, medido el 01-10-2026 en la ficha de una necesidad:
 * cuatro sugerencias en pantalla y cero tras recargar. Estaban guardadas en
 * `ai_suggestion` desde la 0055, pero no había ninguna ruta para leerlas: sólo
 * existían en la respuesta del POST que las pidió.
 *
 * HTTP real y PostgreSQL real, como `m12-http.test.ts`. El adaptador es el de
 * pruebas (`AI_PROVIDER=mock`, impuesto por `test-setup.ts`): aquí no se llama a
 * ningún proveedor.
 *
 * Datos: las necesidades de esta corrida se borran al final —`ai_suggestion`
 * cae en cascada—; `audit_event` se queda, es append-only.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "../../app.module";
import { migradorConTenant, type MigradorConTenant } from "../../pruebas/migrador-con-tenant";
import {
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  MEMBERSHIP_CARLA_UBB,
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  CARLA_VT_IDENTITY,
} from "../../mocks/mock-corpus";
import { escucharEnLoopback } from "../../pruebas/escuchar";

const RUN = `sug-lectura-${Date.now().toString(36)}`;

const SID_RODRIGO = "beef1300-0001-4000-8000-000000000001"; // representante_empresarial (Agrícola)
const SID_MARIA_ST = "beef1300-0002-4000-8000-000000000002"; // gestor_regional (ST Ñuble)
const SID_CARLA = "beef1300-0004-4000-8000-000000000004"; // gestor_institucional (UBB): otra organización
const SID_SIN_CONTEXTO = "beef1300-0005-4000-8000-000000000005";

interface SugerenciaLeida {
  suggestionId: string;
  kind: string;
  text: string;
  field: string | null;
  destino: { entidad: string; campo: string } | null;
  disposition: "applied" | "applied_edited" | "discarded" | null;
}

describe("GET /needs/:id/suggestions — las sugerencias sobreviven a recargar", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;

  /** Necesidad de Agrícola sobre la que se pide asistencia. */
  let need: string;
  /** Otra de Agrícola a la que NUNCA se le pide asistencia. */
  let needSinAsistencia: string;
  /** Una de la Secretaría Técnica, donde sólo hay gestor regional. */
  let needSt: string;

  const get = (path: string, sid?: string) =>
    fetch(`${baseUrl}/api/v1${path}`, sid ? { headers: { cookie: `vt_sid=${sid}` } } : {});
  const post = (path: string, sid: string, body?: unknown) =>
    fetch(`${baseUrl}/api/v1${path}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });

  const leer = async (id: string, sid = SID_RODRIGO): Promise<SugerenciaLeida[]> => {
    const res = await get(`/needs/${id}/suggestions`, sid);
    expect(res.status, `GET /needs/${id}/suggestions`).toBe(200);
    return ((await res.json()) as { suggestions: SugerenciaLeida[] }).suggestions;
  };
  const pedirAsistencia = async (id: string) => {
    const res = await post(`/needs/${id}/actions/structure-with-ai`, SID_RODRIGO);
    expect(res.status).toBe(200);
    return ((await res.json()) as { suggestions: Omit<SugerenciaLeida, "disposition">[] })
      .suggestions;
  };
  const disponer = async (
    id: string,
    suggestionId: string,
    finalText: string,
    disposition: "applied" | "discarded",
  ) => {
    const res = await post(`/needs/${id}/actions/apply-suggestion`, SID_RODRIGO, {
      suggestionId,
      finalText,
      disposition,
    });
    expect(res.status, `apply-suggestion ${suggestionId} (${disposition})`).toBe(200);
  };
  const crearNecesidad = async (titulo: string) => {
    const res = await post("/needs", SID_RODRIGO, {
      // Calidad en origen: comuna del catálogo (San Carlos) y sector.
      communeCut: "16301", sectorCode: "salud",
      title: `[${RUN}] ${titulo}`,
      description: `Marcador ${RUN}: ${titulo}.`,
      territory: "Quillón",
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  /** Cuántas filas hay en los dos registros que la lectura NO debe tocar. */
  const huellas = async (id: string) => {
    const { rows } = await migrador.comoOrg<{ eventos: number; consumo: number; sugerencias: number }>(
      ORG_AGRICOLA_LAS_VEGAS,
      `SELECT (SELECT count(*)::int FROM audit_event WHERE subject_id = $1)      AS eventos,
              (SELECT count(*)::int FROM ai_interaction WHERE subject_id = $1)   AS consumo,
              (SELECT count(*)::int FROM ai_suggestion WHERE need_id = $1)       AS sugerencias`,
      [id],
    );
    return rows[0]!;
  };

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_AGRICOLA_LAS_VEGAS, process.env.DATABASE_MIGRATION_URL!);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    const sessions = app.get(SessionService);
    await sessions.registerFixture(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await sessions.registerFixture(SID_MARIA_ST, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
    await sessions.registerFixture(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
    await sessions.registerFixture(SID_SIN_CONTEXTO, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
    });

    need = await crearNecesidad("Trazabilidad de la miel");
    needSinAsistencia = await crearNecesidad("Riego de arándanos");

    // #333 (0085): fila ANTERIOR a la regla — su organización no es una empresa. Ver pruebas/anterior-a-la-regla.ts.
    const { rows } = await migrador.anteriorALaRegla<{ id: string }>(
      ORG_ST_NUBLE,
      `INSERT INTO need (organization_id, created_by, title, description, territory)
       VALUES ($1, $2, $3, $4, 'Ñuble') RETURNING id`,
      [ORG_ST_NUBLE, MARIA_VT_IDENTITY, `[${RUN}] Cartera regional`, `Marcador ${RUN}.`],
    );
    needSt = rows[0]!.id;
  });

  afterAll(async () => {
    for (const [org, id] of [
      [ORG_AGRICOLA_LAS_VEGAS, need],
      [ORG_AGRICOLA_LAS_VEGAS, needSinAsistencia],
      [ORG_ST_NUBLE, needSt],
    ] as const) {
      if (!id) continue;
      await migrador
        .comoOrg(org, "DELETE FROM ai_interaction WHERE subject_id = $1", [id]);
      await migrador.comoOrg(org, "DELETE FROM need WHERE id = $1", [id]);
    }
    await migrador.end();
    await app.close();
    await closePool();
  });

  // ─────────────────────────────────────────────────────────────── lo que devuelve
  it("necesidad sin sugerencias: 200 con lista vacía, no 404", async () => {
    const res = await get(`/needs/${needSinAsistencia}/suggestions`, SID_RODRIGO);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: [] });
  });

  it("tras pedir asistencia, el GET devuelve LAS MISMAS sugerencias, todas pendientes", async () => {
    const propuestas = await pedirAsistencia(need);
    expect(propuestas.length).toBeGreaterThan(0);

    const leidas = await leer(need);
    // Mismo juego, mismo orden y los mismos `field`/`destino` que dio el POST:
    // se derivan de `kind` con las mismas funciones, no se guardan.
    expect(leidas.map(({ disposition: _d, ...resto }) => resto)).toEqual(propuestas);
    expect(leidas.map((s) => s.disposition)).toEqual(propuestas.map(() => null));
    // Y la forma exacta del contrato: ni una clave de más (ni `id`, ni `ref`,
    // ni `agentCode`, ni `organizationId`).
    for (const s of leidas) {
      expect(Object.keys(s).sort()).toEqual(
        ["destino", "disposition", "field", "kind", "suggestionId", "text"].sort(),
      );
    }
    const sintesis = leidas.find((s) => s.kind === "Síntesis del problema")!;
    expect(sintesis.field).toBe("description");
    expect(sintesis.destino).toEqual({ entidad: "need", campo: "description" });
  });

  it("leer no escribe nada: ni bitácora, ni consumo, ni sugerencias", async () => {
    const antes = await huellas(need);
    await leer(need);
    await leer(need);
    expect(await huellas(need)).toEqual(antes);
  });

  it("cada sugerencia trae SU disposición: aplicada, descartada o pendiente", async () => {
    const vigentes = await leer(need);
    const aplicable = vigentes.find((s) => s.field !== null)!;
    const orientativa = vigentes.find((s) => s.field === null && s.destino === null)!;
    expect(aplicable, "el adaptador de pruebas da una sugerencia aplicable").toBeDefined();
    expect(orientativa, "y una orientativa").toBeDefined();

    await disponer(need, aplicable.suggestionId, aplicable.text, "applied");
    await disponer(need, orientativa.suggestionId, "", "discarded");

    const tras = await leer(need);
    const por = new Map(tras.map((s) => [s.suggestionId, s.disposition]));
    expect(por.get(aplicable.suggestionId)).toBe("applied");
    expect(por.get(orientativa.suggestionId)).toBe("discarded");
    for (const s of tras) {
      if (s.suggestionId === aplicable.suggestionId) continue;
      if (s.suggestionId === orientativa.suggestionId) continue;
      expect(s.disposition, `${s.suggestionId} no se tocó`).toBeNull();
    }
    // El texto guardado es el que PROPUSO el modelo: aplicar no lo cambia.
    expect(tras.find((s) => s.suggestionId === aplicable.suggestionId)!.text).toBe(aplicable.text);
  });

  it("manda la ÚLTIMA disposición: aplicarla después con edición la deja «applied_edited»", async () => {
    const aplicable = (await leer(need)).find((s) => s.field !== null)!;
    expect(aplicable.disposition).toBe("applied");

    await disponer(need, aplicable.suggestionId, `${aplicable.text} Y una frase de la persona.`, "applied");

    const tras = (await leer(need)).find((s) => s.suggestionId === aplicable.suggestionId)!;
    expect(tras.disposition).toBe("applied_edited");
    expect(tras.text, "se devuelve lo propuesto, no lo editado").toBe(aplicable.text);
  });

  it("volver a pedir asistencia: el juego nuevo sale entero pendiente aunque los refs se repitan", async () => {
    const anteriores = await leer(need);
    expect(anteriores.filter((s) => s.disposition !== null).length).toBeGreaterThanOrEqual(2);

    const nuevas = await pedirAsistencia(need);
    // La premisa: los refs se REUTILIZAN. Sin esto la prueba no mediría nada.
    expect(nuevas.map((s) => s.suggestionId)).toEqual(anteriores.map((s) => s.suggestionId));

    const leidas = await leer(need);
    expect(leidas.map(({ disposition: _d, ...resto }) => resto)).toEqual(nuevas);
    expect(
      leidas.map((s) => s.disposition),
      "una disposición del juego anterior marcó una sugerencia nueva",
    ).toEqual(nuevas.map(() => null));
  });

  it("orden natural por ref: sug-10 va después de sug-9, no después de sug-1", async () => {
    // El adaptador de pruebas da cuatro. Para medir el orden hacen falta más de
    // nueve, y se ponen por SQL en una necesidad que no tiene ninguna, en
    // desorden.
    const refs = ["sug-10", "sug-2", "sug-11", "sug-1", "sug-9", "sug-3"];
    for (const ref of refs) {
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO ai_suggestion (organization_id, need_id, ref, kind, text, agent_code)
         VALUES ($1, $2, $3, 'Antecedente faltante', $4, 'AI-01')`,
        [ORG_AGRICOLA_LAS_VEGAS, needSinAsistencia, ref, `Texto de ${ref}`],
      );
    }
    try {
      const leidas = await leer(needSinAsistencia);
      expect(leidas.map((s) => s.suggestionId)).toEqual([
        "sug-1",
        "sug-2",
        "sug-3",
        "sug-9",
        "sug-10",
        "sug-11",
      ]);
    } finally {
      await migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, "DELETE FROM ai_suggestion WHERE need_id = $1", [
        needSinAsistencia,
      ]);
    }
  });

  // ───────────────────────────────────────────────────────────────── quién puede
  it("gestor regional: 403 VT_AUTH_FORBIDDEN, aunque la necesidad sea de su organización", async () => {
    const res = await get(`/needs/${needSt}/suggestions`, SID_MARIA_ST);
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("VT_AUTH_FORBIDDEN");
  });

  it("sesión sin contexto elegido: 403 VT_CONTEXT_INVALID", async () => {
    const res = await get(`/needs/${need}/suggestions`, SID_SIN_CONTEXTO);
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("VT_CONTEXT_INVALID");
  });

  it("sin sesión: 401", async () => {
    const res = await get(`/needs/${need}/suggestions`);
    expect(res.status).toBe(401);
    expect(((await res.json()) as any).error.code).toBe("VT_AUTH_REQUIRED");
  });

  it("necesidad de otra organización: 404 VT_NOT_FOUND, igual que una que no existe", async () => {
    // Carla tiene el rol que sí puede (`need.update`) en OTRA organización: lo
    // que la detiene es RLS, no la política. Y la necesidad tiene sugerencias.
    expect((await leer(need)).length).toBeGreaterThan(0);

    const ajena = await get(`/needs/${need}/suggestions`, SID_CARLA);
    const inexistente = await get(
      "/needs/00000000-0000-4000-8000-00000000dead/suggestions",
      SID_CARLA,
    );
    expect(ajena.status).toBe(404);
    expect(inexistente.status).toBe(404);
    const cuerpoAjena = (await ajena.json()) as any;
    const cuerpoInexistente = (await inexistente.json()) as any;
    expect(cuerpoAjena.error.code).toBe("VT_NOT_FOUND");
    expect(cuerpoAjena.suggestions, "se filtraron sugerencias ajenas").toBeUndefined();
    // Indistinguibles: mismo código y mismo mensaje.
    expect(cuerpoAjena.error.code).toBe(cuerpoInexistente.error.code);
    expect(cuerpoAjena.error.message).toBe(cuerpoInexistente.error.message);
  });

  it("id que no es un uuid: 404 VT_NOT_FOUND, no un 500", async () => {
    const res = await get("/needs/no-es-un-uuid/suggestions", SID_RODRIGO);
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).error.code).toBe("VT_NOT_FOUND");
  });
});
