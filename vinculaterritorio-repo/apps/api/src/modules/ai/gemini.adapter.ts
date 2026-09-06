/**
 * Adaptador Gemini — API de desarrollador de Google (`generativelanguage`).
 *
 * ── Lo que hay que saber antes de encenderlo ──────────────────────────────────
 *
 * La API de Gemini tiene dos superficies con **términos de datos distintos**:
 *
 *   · **Nivel gratuito** (clave de Google AI Studio, que es esta): la documentación
 *     de precios de Google dice que el contenido **se usa para mejorar sus
 *     productos**. Es decir: lo que se le mande deja de estar sólo en el tenant.
 *   · **Nivel de pago / Vertex AI**: el contenido **no** se usa para mejorar
 *     productos. Vertex es además el adaptador que ADR-006 ya contempla.
 *
 * Por eso este adaptador **se niega a funcionar** con una clave gratuita salvo que
 * alguien lo declare explícitamente con `GEMINI_TIER=free` y
 * `GEMINI_ACEPTO_USO_DE_DATOS=true`. No es burocracia: enviar necesidades reales de
 * una institución a un servicio que puede usarlas para entrenar contradice
 * `data/privacidad.md` y VT-AI-PRIV-001, y una vez enviado no se deshace.
 *
 * Con datos sembrados y sintéticos, el nivel gratuito es perfectamente razonable y
 * es para lo que existe esta clase.
 *
 * ── Lo que NO hace ───────────────────────────────────────────────────────────
 *
 * No recupera nada: no hay RAG aquí. El Retrieval Gateway de ADR-006 §3 es otra
 * pieza y no existe todavía. Este adaptador sólo transforma el texto que ya tiene
 * delante, que es lo que S-006 pide.
 */
import {
  AiNoDisponible,
  type AsistenteDeEstructuracion,
  type EntradaDeEstructuracion,
  type ResultadoDeEstructuracion,
  type Sugerencia,
} from "./ai.port";

const CLASES = [
  "Síntesis del problema",
  "Objetivo esperado",
  "Antecedente faltante",
  "Capacidad potencialmente necesaria",
] as const;

/**
 * La instrucción es explícita en dos cosas que el producto exige: la IA **propone**
 * (HITL-2, ADR-006) y no reescribe el original (VT-AI-01-001). Que el modelo lo
 * respete no se da por hecho — el original nunca se toca en la base, pase lo que pase.
 */
const INSTRUCCION = [
  "Ayudas a estructurar una necesidad de vinculación entre una institución y su territorio.",
  "Devuelves propuestas para que una persona las revise; nunca hablas como si decidieras.",
  "No inventas cifras, nombres de personas, instituciones ni lugares que no estén en el texto.",
  "Si falta un antecedente, lo señalas como faltante en vez de rellenarlo.",
  "Escribes en español de Chile, claro y sin adjetivos de venta.",
].join(" ");

const ESQUEMA = {
  type: "OBJECT",
  properties: {
    suggestions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: [...CLASES] },
          text: { type: "STRING" },
        },
        required: ["kind", "text"],
      },
    },
  },
  required: ["suggestions"],
};

export interface OpcionesGemini {
  apiKey: string;
  model: string;
  tier: "free" | "paid";
  aceptoUsoDeDatos: boolean;
  timeoutMs: number;
}

export class AsistenteGemini implements AsistenteDeEstructuracion {
  readonly provider = "gemini";
  readonly model: string;

  constructor(private readonly opciones: OpcionesGemini) {
    this.model = opciones.model;
    if (opciones.tier === "free" && !opciones.aceptoUsoDeDatos) {
      throw new Error(
        "El nivel gratuito de Gemini usa el contenido enviado para mejorar los productos de Google. " +
          "Para usarlo (sólo con datos sintéticos) pon GEMINI_ACEPTO_USO_DE_DATOS=true. " +
          "Para datos reales, usa el nivel de pago o Vertex AI.",
      );
    }
  }

  async estructurar(entrada: EntradaDeEstructuracion): Promise<ResultadoDeEstructuracion> {
    // Contexto mínimo (VT-AI-PRIV-001): texto de la necesidad y adjuntos
    // de file_asset. Ni identidad, ni organización, ni correo, ni fileName.
    const texto = [
      `Título: ${entrada.title || "(sin título)"}`,
      `Descripción: ${entrada.description || "(sin descripción)"}`,
      entrada.territory ? `Territorio: ${entrada.territory}` : null,
      entrada.adjuntos?.length
        ? `Adjuntos: ${entrada.adjuntos.length} archivo(s) del tenant (sin nombre de archivo).`
        : null,
    ]
      .filter(Boolean)
      .join("\n");

    const partes: Array<
      { text: string } | { inline_data: { mime_type: string; data: string } }
    > = [{ text: texto }];

    for (const adj of entrada.adjuntos ?? []) {
      if (adj.texto) {
        partes.push({ text: `Adjunto (${adj.mimeType}):\n${adj.texto}` });
      } else if (adj.inlineBase64) {
        partes.push({
          inline_data: { mime_type: adj.mimeType, data: adj.inlineBase64 },
        });
      }
    }

    const control = AbortSignal.timeout(this.opciones.timeoutMs);
    let respuesta: Response;
    try {
      respuesta = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: "POST",
          signal: control,
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": this.opciones.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: INSTRUCCION }] },
            contents: [{ parts: partes }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: ESQUEMA,
              temperature: 0.2,
            },
          }),
        },
      );
    } catch (error) {
      // Caída, timeout o DNS: para el producto es lo mismo — la IA no está.
      throw new AiNoDisponible(`no se pudo contactar al proveedor: ${(error as Error).name}`);
    }

    if (!respuesta.ok) {
      // El cuerpo del error puede traer detalles del proveedor: no se propaga.
      throw new AiNoDisponible(`el proveedor respondió ${respuesta.status}`);
    }

    // `json()` estaba SIN envolver, y ahí se colaba el único fallo del proveedor
    // que no llegaba como indisponibilidad: un 200 cuyo cuerpo no es JSON —una
    // página de error de un proxy, un HTML de mantenimiento, una respuesta
    // truncada—. Salía como `SyntaxError`, el controlador sólo captura
    // `AiNoDisponible`, así que subía como 500 y esa llamada NO quedaba
    // registrada: ni fila de consumo, ni evento de auditoría. El proveedor podía
    // estar caído de esa forma y el registro decía que nunca se le llamó.
    let cuerpo: {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };
    try {
      cuerpo = (await respuesta.json()) as typeof cuerpo;
    } catch {
      // Sin el detalle: el cuerpo puede traer cualquier cosa del proveedor.
      throw new AiNoDisponible("el proveedor respondió un cuerpo que no es JSON");
    }
    const crudo = cuerpo.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!crudo) throw new AiNoDisponible("el proveedor respondió sin contenido");

    let analizado: { suggestions?: { kind?: string; text?: string }[] };
    try {
      analizado = JSON.parse(crudo);
    } catch {
      throw new AiNoDisponible("el proveedor respondió algo que no es JSON");
    }

    const suggestions: Sugerencia[] = (analizado.suggestions ?? [])
      .filter((s) => typeof s?.text === "string" && s.text.trim().length > 0)
      .map((s, indice) => ({
        // El identificador lo pone VinculaTerritorio: es la llave con la que la
        // persona aplica o descarta, y no puede depender de lo que devuelva el modelo.
        suggestionId: `sug-${indice + 1}`,
        kind: CLASES.includes(s.kind as (typeof CLASES)[number]) ? s.kind! : "Sugerencia",
        text: s.text!.trim(),
      }));

    if (suggestions.length === 0) throw new AiNoDisponible("el proveedor no devolvió sugerencias");

    // RF-005. Los nombres son los de Gemini y se traducen AQUI: es el unico
    // sitio del sistema que debe conocerlos. Si el proveedor no los manda, no
    // se inventa un cero —«no consumio» y «no lo sabemos» no son lo mismo—.
    const um = cuerpo.usageMetadata;
    const usage =
      um && typeof um.promptTokenCount === "number"
        ? {
            promptTokens: um.promptTokenCount,
            outputTokens: um.candidatesTokenCount ?? 0,
            totalTokens:
              um.totalTokenCount ?? um.promptTokenCount + (um.candidatesTokenCount ?? 0),
          }
        : undefined;

    return {
      suggestions,
      provider: this.provider,
      model: this.model,
      ...(usage ? { usage } : {}),
    };
  }
}
