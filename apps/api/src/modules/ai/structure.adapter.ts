/**
 * Adapter de estructuración de necesidad (S-006 / VT-ES-0021).
 * Entrada = documento de la need en PG (title, description, original_text,
 * territory). Cero plantillas de dominio en duro.
 *
 * Proveedor: Gemini 2.5 Flash (cuota gratuita de Google AI Studio) cuando hay
 * GEMINI_API_KEY y VT_AI_PROVIDER≠mock. Vitest fuerza el derivador local
 * (aserciones de contenido propio de la need). HITL: este módulo no persiste.
 *
 * No hay DMS separado ni S3: el documento del proyecto en VS-01 ES original_text.
 */
export interface StructureSuggestion {
  suggestionId: string;
  kind: string;
  text: string;
}

export interface NeedDocument {
  title?: string | null;
  description?: string | null;
  original_text?: string | null;
  territory?: string | null;
}

export class AiUnavailableError extends Error {
  constructor() {
    super("ai-unavailable");
    this.name = "AiUnavailableError";
  }
}

const KINDS: { suggestionId: string; kind: string }[] = [
  { suggestionId: "sug-1", kind: "Síntesis del problema" },
  { suggestionId: "sug-2", kind: "Objetivo esperado" },
  { suggestionId: "sug-3", kind: "Antecedente faltante" },
  { suggestionId: "sug-4", kind: "Capacidad potencialmente necesaria" },
];

function useLocalDeriver(): boolean {
  if (process.env.VITEST === "true") return true;
  if (process.env.VT_AI_PROVIDER === "mock") return true;
  return false;
}

export function deriveFromDocument(
  need: NeedDocument,
  adjuntosCount = 0,
): StructureSuggestion[] {
  const title = String(need.title ?? "").trim();
  const original = String(need.original_text ?? "").trim();
  const description = String(need.description ?? "").trim();
  const territory = String(need.territory ?? "").trim();
  const base = original || description || title;
  const firstSentence = base.split(/(?<=[.!?])\s+/)[0] ?? base;
  return KINDS.map((k, i) => {
    if (i === 0) {
      return {
        suggestionId: k.suggestionId,
        kind: k.kind,
        text: territory ? `${firstSentence} (${territory}).` : firstSentence,
      };
    }
    if (i === 1) {
      return {
        suggestionId: k.suggestionId,
        kind: k.kind,
        text: title
          ? `Definir un resultado medible para «${title}» y el plazo en que se espera alcanzarlo.`
          : "Definir el resultado medible que se espera alcanzar y en qué plazo.",
      };
    }
    if (i === 2) {
      return {
        suggestionId: k.suggestionId,
        kind: k.kind,
        text:
          adjuntosCount > 0
            ? `Hay ${adjuntosCount} adjunto(s) en la necesidad. Contrastar magnitud (volumen, frecuencia) y población afectada con esos archivos.`
            : "No se indica magnitud (volumen, frecuencia) ni cuántas personas u organizaciones se ven afectadas.",
      };
    }
    return {
      suggestionId: k.suggestionId,
      kind: k.kind,
      text: "Por precisar con el equipo técnico según la descripción. (No ejecuta matching todavía.)",
    };
  });
}

export async function structureNeedDocument(need: NeedDocument): Promise<StructureSuggestion[]> {
  if (useLocalDeriver()) {
    return deriveFromDocument(need);
  }
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new AiUnavailableError();
  }
  return callGemini(need, key);
}

async function callGemini(need: NeedDocument, apiKey: string): Promise<StructureSuggestion[]> {
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const document = {
    title: String(need.title ?? "").trim(),
    original_text: String(need.original_text ?? "").trim(),
    description: String(need.description ?? "").trim(),
    territory: String(need.territory ?? "").trim(),
  };
  const prompt = [
    "Eres asistencia HITL para estructurar una necesidad territorial (Región de Ñuble).",
    "Trabaja SOLO con el documento JSON que sigue. No inventes hechos, cifras ni actores que no estén en el texto.",
    "No menciones a personas por nombre si no aparecen en el documento.",
    "Devuelve un JSON con forma {\"suggestions\":[...]} exactamente 4 ítems, con suggestionId sug-1..sug-4 y kind exactamente:",
    KINDS.map((k) => `${k.suggestionId}=${k.kind}`).join("; "),
    "Cada text: 1-3 oraciones, en español, ancladas al documento.",
    "Documento:",
    JSON.stringify(document),
  ].join("\n");

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    throw new AiUnavailableError();
  }

  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const raw = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new AiUnavailableError();

  let parsed: { suggestions?: StructureSuggestion[] };
  try {
    parsed = JSON.parse(raw) as { suggestions?: StructureSuggestion[] };
  } catch {
    throw new AiUnavailableError();
  }

  const items = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
  const byId = new Map(items.map((s) => [s.suggestionId, s]));
  const normalized = KINDS.map((k) => {
    const got = byId.get(k.suggestionId);
    const text = String(got?.text ?? "").trim();
    if (!text) throw new AiUnavailableError();
    return { suggestionId: k.suggestionId, kind: k.kind, text };
  });
  return normalized;
}
