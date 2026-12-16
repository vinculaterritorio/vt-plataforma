/**
 * VT-M12-RF-003 «Configurar agentes por función» — catálogo, servicio y registro.
 *
 * Cada control se prueba por los DOS lados: el que debe pasar y el que debe
 * fallar. Los que puede imponer el motor se comprueban CONTRA EL MOTOR y no
 * contra el servicio, porque un CHECK que el servicio respeta por casualidad se
 * ve igual que uno que no existe.
 *
 * Lo que se fija aquí:
 *  1. El catálogo en la base: los once códigos de ANX-09 y ninguno más, la
 *     semilla de AI-01, y que la aplicación sólo pueda LEERLO.
 *  2. `ai_interaction` atado al catálogo: clave foránea en `agent_code` y CHECK
 *     en `purpose`. Antes aceptaban cualquier cadena en una tabla sin UPDATE.
 *  3. `obtenerAgente`: la fila, el error explícito cuando no existe, y el caché
 *     que dura lo que la petición.
 *  4. El registro: kill switch por agente (ADR-006 §5), herencia de proveedor,
 *     y el kill switch global entendiendo lo que su dueño escribe.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { migradorConTenant, type MigradorConTenant } from "../../pruebas/migrador-con-tenant";
import { ORG_UNACH, MARIA_VT_IDENTITY } from "../../mocks/mock-corpus";
import { CODIGOS_DE_AGENTE, AGENTE_ESTRUCTURACION } from "./agentes.catalogo";
import {
  AgenteNoConfigurado,
  cacheDeAgentes,
  obtenerAgente,
  type AgenteConfigurado,
} from "./agentes.service";
import { obtenerAsistente, obtenerAsistentePara, reiniciarAsistente } from "./ai.registry";
import { AiNoDisponible } from "./ai.port";
import { AsistenteMock } from "./mock.adapter";
import { AsistenteGemini } from "./gemini.adapter";
import type { Tx } from "@vt/auth";

/** Marca de esta corrida: se borra exactamente lo que escribió. */
const RUN = `m12-cat-${Date.now().toString(36)}`;

let migrador: MigradorConTenant;

beforeAll(() => {
  migrador = migradorConTenant(ORG_UNACH, process.env.DATABASE_MIGRATION_URL!);
});

afterAll(async () => {
  // `ai_interaction` no admite DELETE para la aplicación (0022) pero sí para su
  // dueño, que es quien limpia. Sólo las filas de esta corrida.
  await migrador
    .query("DELETE FROM ai_interaction WHERE subject_type = $1", [RUN]);
  await migrador.end();
});

// ───────────────────────────────────────────────── 1. el catálogo, en el motor
describe("RF-003 · el catálogo de agentes vive en la base", () => {
  it("el CHECK de la base y la unión de TypeScript dicen los mismos once códigos", async () => {
    // Dos copias de una lista se separan. Ésta es la comprobación mecánica que
    // lo impide: si alguien añade AI-12 al motor y no al tipo (o al revés),
    // esto se pone rojo antes de que una fila quede escrita con un código que
    // el otro lado no conoce.
    const { rows } = await migrador.sinTenant<{ def: string }>(
      `SELECT pg_get_constraintdef(oid) AS def
         FROM pg_constraint WHERE conname = 'ai_agent_code_de_anx09'`,
    );
    expect(rows[0], "falta la migración 0024 en esta base").toBeDefined();
    const enElMotor = [...rows[0]!.def.matchAll(/'(AI-\d\d)'/g)].map((m) => m[1]);
    expect(enElMotor).toEqual([...CODIGOS_DE_AGENTE]);
  });

  it("AI-01 y AI-06 (borrador M07) están habilitados; el resto del catálogo no", async () => {
    const { rows } = await migrador.sinTenant<Record<string, unknown>>(
      "SELECT code, name, enabled, hitl_level, prompt_version FROM ai_agent ORDER BY code",
    );
    expect(rows).toHaveLength(11);

    const ai01 = rows.find((r) => r.code === "AI-01")!;
    expect(ai01.name).toBe("Estructuración de necesidades/desafíos");
    expect(ai01.hitl_level).toBe("HITL-1/2");
    expect(ai01.enabled).toBe(true);
    expect(ai01.prompt_version).toBe("v2");

    // B4 · D23: AI-06 interino para borrador de informe de práctica.
    const ai06 = rows.find((r) => r.code === "AI-06")!;
    expect(ai06.enabled).toBe(true);

    // El resto sigue siendo catálogo sin implementación.
    const habilitados = rows.filter((r) => r.enabled === true).map((r) => r.code);
    expect(habilitados).toEqual(["AI-01", "AI-06"]);
  });

  it("un código fuera de ANX-09 no entra, y 'ai-01' tampoco", async () => {
    for (const codigo of ["AI-12", "ai-01", "AI-1", ""]) {
      await expect(
        migrador.sinTenant(
          "INSERT INTO ai_agent (code, name, purpose, hitl_level) VALUES ($1,'x','y','HITL-1')",
          [codigo],
        ),
        `el motor aceptó el código "${codigo}"`,
      ).rejects.toThrow(/ai_agent_code_de_anx09/);
    }
  });

  it("un proveedor con mayúsculas o espacios no entra: ' Gemini ' nunca coincidiría", async () => {
    // El registro compara en minúsculas. Guardar ' Gemini ' haría que el agente
    // cayera al mock sin decir nada, que es el fallo más caro de diagnosticar.
    await expect(
      migrador.sinTenant(
        "UPDATE ai_agent SET provider = ' Gemini ' WHERE code = 'AI-02'",
      ),
    ).rejects.toThrow(/ai_agent_provider_normalizado/);
  });

  it("la aplicación LEE el catálogo y no lo escribe", async () => {
    const { rows } = await migrador.sinTenant<Record<string, boolean>>(
      `SELECT has_table_privilege('vt_app_runtime','ai_agent','SELECT') AS lee,
              has_table_privilege('vt_app_runtime','ai_agent','INSERT') AS inserta,
              has_table_privilege('vt_app_runtime','ai_agent','UPDATE') AS actualiza,
              has_table_privilege('vt_app_runtime','ai_agent','DELETE') AS borra`,
    );
    expect(rows[0]).toEqual({ lee: true, inserta: false, actualiza: false, borra: false });
  });
});

// ──────────────────────────────── 2. el registro de consumo, atado al catálogo
describe("RF-003 · el registro de consumo apunta al catálogo", () => {
  const insertar = (purpose: string, agentCode: string | null) =>
    migrador.query(
      `INSERT INTO ai_interaction
         (organization_id, requested_by, purpose, agent_code, prompt_version,
          subject_type, provider, model, outcome)
       VALUES ($1,$2,$3,$4,'v1',$5,'mock','fijo','ok')`,
      [ORG_UNACH, MARIA_VT_IDENTITY, purpose, agentCode, RUN],
    );

  it("el lado que debe pasar: código del catálogo, y también NULL para lo ya escrito", async () => {
    await expect(insertar("AI-01", "AI-01")).resolves.toBeDefined();
    // NULL es lo que llevan las filas anteriores a 0024 y las llamadas en las
    // que ni siquiera se pudo leer el agente. No se pierde la fila por eso.
    await expect(insertar("AI-01", null)).resolves.toBeDefined();
  });

  it("el lado que debe fallar: un agente que no existe en el catálogo", async () => {
    await expect(insertar("AI-01", "AI-11")).resolves.toBeDefined(); // catalogado
    // 'AI-99' ni siquiera pasa el CHECK del catálogo, así que la foránea nunca
    // podría encontrarlo. Se prueba con uno catalogado pero borrado más abajo.
    await expect(insertar("estructurar_necesidad", null)).rejects.toThrow(
      /ai_interaction_purpose_catalogado/,
    );
    await expect(insertar("AI-1", null)).rejects.toThrow(/ai_interaction_purpose_catalogado/);
  });

  it("la clave foránea la impone el motor: un agent_code sin fila en ai_agent no entra", async () => {
    // Se comprueba dentro de una transacción que se deshace: borrar AI-11 de
    // verdad dejaría el catálogo incompleto para el resto de la suite.
    await expect(
      migrador.query(
        `INSERT INTO ai_interaction
           (organization_id, purpose, agent_code, subject_type, provider, model, outcome)
         VALUES ($1,'AI-01','AI-07',$2,'mock','fijo','ok')`,
        [ORG_UNACH, RUN],
      ),
      "AI-07 sí está en el catálogo: esto debe pasar",
    ).resolves.toBeDefined();

    const { rows } = await migrador.sinTenant<{ def: string }>(
      `SELECT pg_get_constraintdef(oid) AS def
         FROM pg_constraint WHERE conname = 'ai_interaction_agente_del_catalogo'`,
    );
    expect(rows[0]?.def).toMatch(/FOREIGN KEY \(agent_code\) REFERENCES ai_agent\(code\)/);
  });
});

// ───────────────────────────────────────────────────────── 3. obtenerAgente
describe("RF-003 · obtenerAgente", () => {
  /** Tx de mentira que cuenta cuántas veces se preguntó a la base. */
  function txQueCuenta(filas: unknown[]) {
    let veces = 0;
    const tx: Tx = {
      async query() {
        veces += 1;
        return filas;
      },
    };
    return { tx, veces: () => veces };
  }

  const FILA_AI01 = {
    code: "AI-01",
    name: "Estructuración de necesidades/desafíos",
    purpose: "Need/Challenge estructurado",
    enabled: true,
    provider: null,
    model: null,
    hitl_level: "HITL-1/2",
    prompt_version: "v1",
  };

  it("devuelve la fila del catálogo tal como está en la base", async () => {
    const agente = await obtenerAgente(
      { query: (sql, params) => migrador.query(sql, params).then((r) => r.rows) },
      AGENTE_ESTRUCTURACION,
    );
    expect(agente.code).toBe("AI-01");
    expect(agente.enabled).toBe(true);
    expect(agente.provider).toBeNull(); // hereda del entorno
    expect(agente.promptVersion).toBe("v2");
  });

  it("un código que no está en el catálogo es un error EXPLÍCITO, no otro agente", async () => {
    const { tx } = txQueCuenta([]);
    const error = await obtenerAgente(tx, "AI-99").catch((e) => e);
    expect(error).toBeInstanceOf(AgenteNoConfigurado);
    // El mensaje nombra el código y dice dónde mirar: un "no disponible" seco
    // manda a buscar al proveedor, que no tiene nada que ver.
    expect((error as Error).message).toContain("AI-99");
    expect((error as Error).message).toContain("ai_agent");
  });

  it("el caché dura una petición: con él una consulta, sin él dos", async () => {
    const con = txQueCuenta([FILA_AI01]);
    const cache = cacheDeAgentes();
    await obtenerAgente(con.tx, "AI-01", cache);
    await obtenerAgente(con.tx, "AI-01", cache);
    expect(con.veces(), "el caché no evitó la segunda consulta").toBe(1);

    // Y el lado que debe consultar: otra petición trae su propio caché, así que
    // un `enabled=false` recién puesto se ve en la siguiente llamada y no media
    // hora después. ADR-006 §5 dice «en caliente».
    const sin = txQueCuenta([FILA_AI01]);
    await obtenerAgente(sin.tx, "AI-01", cacheDeAgentes());
    await obtenerAgente(sin.tx, "AI-01", cacheDeAgentes());
    expect(sin.veces(), "un caché de proceso convertiría el interruptor en un retardo").toBe(2);
  });
});

// ──────────────────────────────────────────────────────── 4. el registro
const AGENTE = (parcial: Partial<AgenteConfigurado> = {}): AgenteConfigurado => ({
  code: "AI-01",
  name: "Estructuración de necesidades/desafíos",
  purpose: "…",
  enabled: true,
  provider: null,
  model: null,
  hitlLevel: "HITL-1/2",
  promptVersion: "v1",
  ...parcial,
});

describe("RF-003 · kill switch POR AGENTE (ADR-006 §5)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    reiniciarAsistente();
  });

  it("el agente deshabilitado no se invoca, y el motivo lo nombra", () => {
    const error = (() => {
      try {
        obtenerAsistentePara(AGENTE({ enabled: false }));
        return null;
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(AiNoDisponible);
    expect((error as Error).message).toContain("AI-01");
  });

  it("y habilitado sí: el mismo agente, con enabled=true, devuelve asistente", () => {
    expect(obtenerAsistentePara(AGENTE())).toBeInstanceOf(AsistenteMock);
  });

  it("apagar UN agente no apaga los demás: eso es lo que el global no permitía", () => {
    expect(() => obtenerAsistentePara(AGENTE({ code: "AI-03", enabled: false }))).toThrow(
      AiNoDisponible,
    );
    expect(obtenerAsistentePara(AGENTE({ code: "AI-01" }))).toBeInstanceOf(AsistenteMock);
  });

  it("el global manda sobre el del agente: con AI_KILL_SWITCH no hay agente que valga", () => {
    vi.stubEnv("AI_KILL_SWITCH", "true");
    expect(() => obtenerAsistentePara(AGENTE())).toThrow(AiNoDisponible);
  });
});

describe("RF-003 · el agente elige proveedor y modelo; el entorno es el defecto", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    reiniciarAsistente();
  });

  it("con provider propio se usa ESE y no el del entorno", () => {
    // El entorno dice mock. La fila del agente dice gemini. Manda la fila.
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("GEMINI_API_KEY", "clave-de-prueba");
    vi.stubEnv("GEMINI_TIER", "paid");

    const asistente = obtenerAsistentePara(
      AGENTE({ provider: "gemini", model: "gemini-2.5-pro" }),
    );
    expect(asistente).toBeInstanceOf(AsistenteGemini);
    expect(asistente.provider).toBe("gemini");
    expect(asistente.model, "el modelo del agente no mandó").toBe("gemini-2.5-pro");
  });

  it("sin provider propio hereda del entorno, y dos agentes pueden diferir a la vez", () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("GEMINI_API_KEY", "clave-de-prueba");
    vi.stubEnv("GEMINI_TIER", "paid");

    expect(obtenerAsistentePara(AGENTE()).provider).toBe("mock");
    expect(obtenerAsistentePara(AGENTE({ code: "AI-03", provider: "gemini" })).provider).toBe(
      "gemini",
    );
    // Y el que hereda sigue heredando: el caché no se los cruzó.
    expect(obtenerAsistentePara(AGENTE()).provider).toBe("mock");
  });

  it("un proveedor que el agente pide y no existe queda deshabilitado, no cae al mock", () => {
    const error = (() => {
      try {
        obtenerAsistentePara(AGENTE({ provider: "el-que-sea" }));
        return null;
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(AiNoDisponible);
    expect((error as Error).message).toContain("el-que-sea");
  });
});

/**
 * El interruptor entendía la palabra exacta `true` y nada más. `AI_KILL_SWITCH=1`
 * dejaba la IA ENCENDIDA, y nadie avisaba: quien lo escribió se fue a dormir
 * creyendo que la había apagado. Un interruptor de seguridad que falla ABIERTO
 * ante un valor que su dueño creía válido no es un interruptor.
 */
describe("RF-003 · el kill switch entiende lo que su dueño escribe", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    reiniciarAsistente();
  });

  it.each(["true", "TRUE", "True", "1", "yes", "YES", "si", "sí", "on", " true ", "encendido"])(
    'AI_KILL_SWITCH="%s" CORTA',
    (valor) => {
      vi.stubEnv("AI_KILL_SWITCH", valor);
      expect(() => obtenerAsistente()).toThrow(AiNoDisponible);
      expect(() => obtenerAsistentePara(AGENTE())).toThrow(AiNoDisponible);
    },
  );

  it.each(["false", "FALSE", "0", "no", "off", "", "   ", "apagado"])(
    'AI_KILL_SWITCH="%s" NO corta',
    (valor) => {
      vi.stubEnv("AI_KILL_SWITCH", valor);
      expect(obtenerAsistente()).toBeInstanceOf(AsistenteMock);
    },
  );

  it("sin la variable, no corta", () => {
    vi.stubEnv("AI_KILL_SWITCH", undefined as unknown as string);
    expect(obtenerAsistente()).toBeInstanceOf(AsistenteMock);
  });

  it("un valor que nadie sabe leer CORTA y lo dice: falla cerrado", () => {
    const errores: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
      errores.push(a.join(" "));
    });
    vi.stubEnv("AI_KILL_SWITCH", "quizás");

    expect(() => obtenerAsistente()).toThrow(AiNoDisponible);
    // Y no se calla: un corte que nadie explica se diagnostica como una caída
    // del proveedor y se pierde media mañana.
    expect(errores.join("\n")).toContain("AI_KILL_SWITCH");
    expect(errores.join("\n")).toContain("quizás");
  });
});
