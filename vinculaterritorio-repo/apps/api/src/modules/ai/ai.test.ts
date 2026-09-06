/**
 * Asistencia de IA — S-006, ADR-006.
 *
 * Lo que se prueba aquí no es la calidad del modelo (no se puede) sino lo que sí es
 * responsabilidad nuestra: qué sale de la plataforma hacia el proveedor, qué entra de
 * vuelta, y que una caída no se convierta en un error del producto.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AsistenteGemini } from "./gemini.adapter";
import { AsistenteMock } from "./mock.adapter";
import { AiNoDisponible } from "./ai.port";
import { obtenerAsistente, reiniciarAsistente } from "./ai.registry";

const OPCIONES = {
  apiKey: "clave-de-prueba",
  model: "gemini-2.5-flash-lite",
  tier: "free" as const,
  aceptoUsoDeDatos: true,
  timeoutMs: 5_000,
};

const ENTRADA = {
  title: "Pérdida post-cosecha de frambuesa",
  description: "Los productores pierden fruta por falta de frío.",
  territory: "Ñuble",
};

function respuestaDeGemini(objeto: unknown, uso?: Record<string, number>) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(objeto) }] } }],
      ...(uso ? { usageMetadata: uso } : {}),
    }),
  } as unknown as Response;
}

describe("S-006 · adaptador de Gemini", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    reiniciarAsistente();
  });

  it("el nivel gratuito no arranca sin declararlo: su contenido alimenta al proveedor", () => {
    expect(() => new AsistenteGemini({ ...OPCIONES, aceptoUsoDeDatos: false })).toThrow(
      /nivel gratuito/i,
    );
    // Declarado, o de pago, sí.
    expect(() => new AsistenteGemini(OPCIONES)).not.toThrow();
    expect(
      () => new AsistenteGemini({ ...OPCIONES, tier: "paid", aceptoUsoDeDatos: false }),
    ).not.toThrow();
  });

  it("envía SÓLO el texto de la necesidad: ni identidad, ni organización, ni correo", async () => {
    let cuerpoEnviado = "";
    vi.stubGlobal("fetch", async (_url: string, opciones: RequestInit) => {
      cuerpoEnviado = String(opciones.body);
      return respuestaDeGemini({ suggestions: [{ kind: "Síntesis del problema", text: "Algo" }] });
    });

    await new AsistenteGemini(OPCIONES).estructurar(ENTRADA);

    expect(cuerpoEnviado).toContain("Pérdida post-cosecha");
    expect(cuerpoEnviado).toContain("Ñuble");
    // Contexto mínimo (VT-AI-PRIV-001): nada que identifique a nadie.
    expect(cuerpoEnviado).not.toMatch(/@/);
    expect(cuerpoEnviado).not.toMatch(/identityId|organizationId|membershipId|vt_identity/);
  });

  it("GD-1b: manda bytes/mime del adjunto y nunca fileName ni identidad", async () => {
    let cuerpoEnviado = "";
    vi.stubGlobal("fetch", async (_url: string, opciones: RequestInit) => {
      cuerpoEnviado = String(opciones.body);
      return respuestaDeGemini({ suggestions: [{ kind: "Síntesis del problema", text: "Algo" }] });
    });

    await new AsistenteGemini(OPCIONES).estructurar({
      ...ENTRADA,
      adjuntos: [
        {
          mimeType: "text/plain",
          sizeBytes: 12,
          texto: "volumen estimado de miel",
        },
      ],
    });

    expect(cuerpoEnviado).toContain("volumen estimado de miel");
    expect(cuerpoEnviado).toContain("text/plain");
    expect(cuerpoEnviado).not.toMatch(/fileName|informe|\.md|\.pdf/i);
    expect(cuerpoEnviado).not.toMatch(/identityId|organizationId|@/);
  });

  it("manda la clave en la cabecera, nunca en la URL", async () => {
    let urlLlamada = "";
    let cabeceras: Record<string, string> = {};
    vi.stubGlobal("fetch", async (url: string, opciones: RequestInit) => {
      urlLlamada = url;
      cabeceras = opciones.headers as Record<string, string>;
      return respuestaDeGemini({ suggestions: [{ kind: "Síntesis del problema", text: "Algo" }] });
    });

    await new AsistenteGemini(OPCIONES).estructurar(ENTRADA);

    expect(cabeceras["x-goog-api-key"]).toBe("clave-de-prueba");
    expect(urlLlamada).not.toContain("clave-de-prueba");
    expect(urlLlamada).toContain("gemini-2.5-flash-lite:generateContent");
  });

  it("recoge cuánto consumió, que es la mitad de RF-005 que faltaba", async () => {
    // Proveedor y modelo ya se registraban; el consumo no, y sin él no hay
    // forma de saber qué cuesta la asistencia. Los nombres son los de Gemini
    // —`promptTokenCount`, `candidatesTokenCount`— y se traducen aquí, que es
    // el único sitio que debe conocerlos.
    vi.stubGlobal("fetch", async () =>
      respuestaDeGemini(
        { suggestions: [{ kind: "Síntesis del problema", text: "Algo" }] },
        { promptTokenCount: 812, candidatesTokenCount: 143, totalTokenCount: 955 },
      ),
    );

    const { usage } = await new AsistenteGemini(OPCIONES).estructurar(ENTRADA);
    expect(usage).toEqual({ promptTokens: 812, outputTokens: 143, totalTokens: 955 });
  });

  it("y si el proveedor no lo dice, no se inventa un número", async () => {
    // Un cero pasaría por «no consumió», que es distinto de «no lo sabemos».
    vi.stubGlobal("fetch", async () =>
      respuestaDeGemini({ suggestions: [{ kind: "Síntesis del problema", text: "Algo" }] }),
    );

    const { usage } = await new AsistenteGemini(OPCIONES).estructurar(ENTRADA);
    expect(usage).toBeUndefined();
  });

  it("numera las sugerencias por su cuenta: el identificador no lo pone el modelo", async () => {
    vi.stubGlobal("fetch", async () =>
      respuestaDeGemini({
        suggestions: [
          { kind: "Síntesis del problema", text: "Primera" },
          { kind: "Objetivo esperado", text: "Segunda" },
        ],
      }),
    );

    const { suggestions, provider, model } = await new AsistenteGemini(OPCIONES).estructurar(ENTRADA);
    expect(suggestions.map((s) => s.suggestionId)).toEqual(["sug-1", "sug-2"]);
    expect(provider).toBe("gemini");
    expect(model).toBe("gemini-2.5-flash-lite");
  });

  it("descarta sugerencias vacías y normaliza una clase desconocida", async () => {
    vi.stubGlobal("fetch", async () =>
      respuestaDeGemini({
        suggestions: [
          { kind: "Inventada", text: "Vale" },
          { kind: "Objetivo esperado", text: "   " },
        ],
      }),
    );

    const { suggestions } = await new AsistenteGemini(OPCIONES).estructurar(ENTRADA);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]!.kind).toBe("Sugerencia");
  });

  it.each([
    ["error HTTP", { ok: false, status: 429, json: async () => ({}) }],
    ["cuerpo sin candidatos", { ok: true, status: 200, json: async () => ({}) }],
    [
      "texto que no es JSON",
      { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "lo siento" }] } }] }) },
    ],
    [
      "cero sugerencias",
      { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"suggestions":[]}' }] } }] }) },
    ],
  ])("convierte %s en indisponibilidad, no en un fallo del producto", async (_que, respuesta) => {
    vi.stubGlobal("fetch", async () => respuesta as unknown as Response);
    await expect(new AsistenteGemini(OPCIONES).estructurar(ENTRADA)).rejects.toBeInstanceOf(
      AiNoDisponible,
    );
  });

  /**
   * El único fallo del proveedor que NO llegaba envuelto: un 200 cuyo cuerpo no
   * es JSON —una página de mantenimiento de un proxy, una respuesta truncada—.
   * `respuesta.json()` estaba fuera del try, así que salía como `SyntaxError`;
   * el controlador sólo captura `AiNoDisponible`, de modo que subía como 500 y
   * esa llamada NO quedaba registrada: ni fila de consumo, ni evento. El
   * proveedor podía estar caído justo así y el registro decía que nunca se le
   * llamó.
   */
  it("un 200 con cuerpo que no es JSON también es indisponibilidad, y queda registrable", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token '<', \"<html>\"... is not valid JSON");
      },
    }) as unknown as Response);

    const error = await new AsistenteGemini(OPCIONES).estructurar(ENTRADA).catch((e) => e);
    expect(error, "el SyntaxError se escapó sin envolver").toBeInstanceOf(AiNoDisponible);
    // Y sin arrastrar el cuerpo del proveedor al mensaje.
    expect((error as Error).message).not.toMatch(/<html>|Unexpected token/);
  });

  it("una caída de red es indisponibilidad y no propaga el detalle del proveedor", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("getaddrinfo ENOTFOUND generativelanguage.googleapis.com");
    });
    await expect(new AsistenteGemini(OPCIONES).estructurar(ENTRADA)).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof AiNoDisponible && !error.message.includes("generativelanguage"),
    );
  });
});

describe("S-006 · registro de asistentes (ADR-006 §1 y §5)", () => {
  beforeEach(() => reiniciarAsistente());
  afterEach(() => {
    vi.unstubAllEnvs();
    reiniciarAsistente();
  });

  it("sin configurar nada, el asistente es el mock: ningún proveedor se enciende solo", () => {
    expect(obtenerAsistente()).toBeInstanceOf(AsistenteMock);
  });

  it("el kill switch corta sin desplegar", () => {
    vi.stubEnv("AI_KILL_SWITCH", "true");
    expect(() => obtenerAsistente()).toThrow(AiNoDisponible);
  });

  it("un proveedor no registrado no se invoca", () => {
    vi.stubEnv("AI_PROVIDER", "el-que-sea");
    expect(() => obtenerAsistente()).toThrow(AiNoDisponible);
  });

  it("gemini sin clave queda deshabilitado en vez de tumbar la API", () => {
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(() => obtenerAsistente()).toThrow(AiNoDisponible);
  });
});

/**
 * Una sola variable decide el proveedor (04-09-2026).
 *
 * Había dos. `ai.registry` leía `AI_PROVIDER`; `structure.adapter` leía
 * `VT_AI_PROVIDER` y llamaba a Gemini por su cuenta, sin pasar por la guarda de
 * nivel gratuito. Los seis documentos de despliegue, el docker-compose y el
 * entorno real ponían `VT_AI_PROVIDER=gemini` — la variable que el registro no
 * mira—, así que la asistencia llevaba semanas corriendo en mock mientras la
 * configuración decía «gemini» y nadie lo notaba.
 *
 * Estas pruebas fijan las dos mitades del contrato: la variable buena manda, y
 * la vieja no enciende nada por su cuenta pero tampoco se ignora en silencio.
 */
describe("S-006 · un solo nombre para el proveedor", () => {
  beforeEach(() => reiniciarAsistente());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    reiniciarAsistente();
  });

  it("VT_AI_PROVIDER por sí sola NO enciende gemini", () => {
    vi.stubEnv("AI_PROVIDER", "");
    vi.stubEnv("VT_AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "clave-que-no-debe-usarse");
    expect(obtenerAsistente()).toBeInstanceOf(AsistenteMock);
  });

  it("VT_AI_PROVIDER no se ignora en silencio: el aviso la nombra", () => {
    const avisos: string[] = [];
    vi.spyOn(console, "warn").mockImplementation((...a: unknown[]) => {
      avisos.push(a.join(" "));
    });
    vi.stubEnv("VT_AI_PROVIDER", "gemini");
    obtenerAsistente();
    expect(avisos.join("\n")).toContain("VT_AI_PROVIDER");
    expect(avisos.join("\n")).toContain("AI_PROVIDER");
  });

  it("sin VT_AI_PROVIDER no hay aviso que ensucie el log", () => {
    const avisos: string[] = [];
    vi.spyOn(console, "warn").mockImplementation((...a: unknown[]) => {
      avisos.push(a.join(" "));
    });
    // Explicito: el .env del desarrollador puede traerla, y entonces la prueba
    // mediria su maquina en vez de la regla.
    vi.stubEnv("VT_AI_PROVIDER", undefined as unknown as string);
    vi.stubEnv("AI_PROVIDER", "mock");
    obtenerAsistente();
    expect(avisos.join("\n")).not.toContain("VT_AI_PROVIDER");
  });

  it("AI_PROVIDER manda aunque VT_AI_PROVIDER diga otra cosa", () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("VT_AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "clave-que-no-debe-usarse");
    expect(obtenerAsistente()).toBeInstanceOf(AsistenteMock);
  });
});
