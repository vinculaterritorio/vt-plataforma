/**
 * Adapter de estructuración de necesidad (S-006 / VT-ES-0021).
 *
 * Y con ella VT-AI-DAT-001 (P0) —«la IA no debe sobrescribir silenciosamente
 * datos declarados o validados»— y VT-AI-BPM-001 (P0) —«la IA no ejecutará
 * transiciones críticas sin la autorización humana definida»—: las dos se
 * cumplen por la misma línea, «este módulo no persiste». Lo que no escribe no
 * puede sobrescribir, y lo que no escribe no transiciona nada.
 *
 * VT-M12-RF-007 (P0) «exigir confirmación humana en decisiones críticas»: la
 * última línea de esta cabecera —«este módulo no persiste»— ES el requisito.
 * Lo que sale de aquí son sugerencias con identificador; escribirlas en la
 * necesidad es un acto de una persona, nunca de la máquina.
 * Entrada = documento de la need en PG (title, description, original_text,
 * territory). Cero plantillas de dominio en duro.
 *
 * Este módulo SOLO deriva localmente. La llamada a un proveedor externo vive en
 * gemini.adapter.ts y se elige en ai.registry.ts, que es el único sitio donde se
 * comprueba el nivel de Gemini y el consentimiento de uso de datos.
 *
 * Aquí hubo un segundo camino -structureNeedDocument- que llamaba a
 * generativelanguage.googleapis.com por su cuenta leyendo GEMINI_API_KEY y
 * VT_AI_PROVIDER, sin pasar por esa comprobación. Estaba exportado y sin usar:
 * un import lo habría puesto a mandar título, texto original, descripción y
 * territorio de necesidades reales al nivel gratuito, donde la documentación de
 * Google dice que el contenido se usa para mejorar sus productos. Borrado el
 * 04-09-2026. HITL: este módulo no persiste.
 *
 * No hay DMS separado ni S3: el documento del proyecto en VS-01 ES original_text.
 */
import {
  campoDeLaClase,
  destinoDeLaClase,
  type CampoDeNecesidad,
  type DestinoDeSugerencia,
} from "./ai.port";

export interface StructureSuggestion {
  suggestionId: string;
  kind: string;
  text: string;
  /** Campo de `need`, o `null` si no va a la necesidad. */
  field: CampoDeNecesidad | null;
  /** Destino completo (entidad + campo). Ver `DESTINO_POR_CLASE` en ai.port. */
  destino: DestinoDeSugerencia | null;
}

export interface NeedDocument {
  title?: string | null;
  description?: string | null;
  original_text?: string | null;
  territory?: string | null;
}

const KINDS: { suggestionId: string; kind: string }[] = [
  { suggestionId: "sug-1", kind: "Síntesis del problema" },
  { suggestionId: "sug-2", kind: "Objetivo esperado" },
  { suggestionId: "sug-3", kind: "Antecedente faltante" },
  { suggestionId: "sug-4", kind: "Capacidad potencialmente necesaria" },
];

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
        field: campoDeLaClase(k.kind),
        destino: destinoDeLaClase(k.kind),
      };
    }
    if (i === 1) {
      return {
        suggestionId: k.suggestionId,
        kind: k.kind,
        text: title
          ? `Definir un resultado medible para «${title}» y el plazo en que se espera alcanzarlo.`
          : "Definir el resultado medible que se espera alcanzar y en qué plazo.",
        field: campoDeLaClase(k.kind),
        destino: destinoDeLaClase(k.kind),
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
        field: campoDeLaClase(k.kind),
        destino: destinoDeLaClase(k.kind),
      };
    }
    return {
      suggestionId: k.suggestionId,
      kind: k.kind,
      text: "Por precisar con el equipo técnico según la descripción. (No ejecuta matching todavía.)",
      field: campoDeLaClase(k.kind),
      destino: destinoDeLaClase(k.kind),
    };
  });
}
