/**
 * Etiquetas de producto — ids del wire se persisten; esto es solo presentación.
 * Visibilidad ecosystem/public: se nombra el valor, no se ofrece «Compartible con ST» (P-05).
 */

export const NEED_STATUS_LABEL: Record<string, string> = {
  draft: "Borrador",
  structured: "Estructurada",
  converted: "Convertida",
  archived: "Archivada",
};

export function needStatusLabel(status: string): string {
  return NEED_STATUS_LABEL[status] ?? status;
}

export function visibilityLabel(visibility: string): string {
  if (visibility === "private") return "Privada · solo tu organización";
  if (visibility === "ecosystem") return "Ecosistema";
  if (visibility === "public") return "Pública";
  return visibility;
}

const AUDIT_LABEL: Record<string, string> = {
  NeedCreated: "Necesidad creada",
  NeedUpdated: "Borrador guardado",
  Created: "Creada",
  Updated: "Actualizada",
  SuggestionApplied: "Sugerencia aplicada",
  SuggestionAppliedWithEdits: "Sugerencia aplicada con edición",
  SuggestionDiscarded: "Sugerencia descartada",
  NeedConverted: "Convertida en desafío",
  ChallengeCreated: "Desafío creado",
  ContextSwitched: "Contexto activado",
};

export function auditEventLabel(eventType: string): string {
  return AUDIT_LABEL[eventType] ?? eventType;
}
