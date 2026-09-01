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

const CHALLENGE_STATUS_LABEL: Record<string, string> = {
  draft: "Borrador",
  submitted: "Enviado",
  admissible: "Admisible",
  published: "Publicado",
  closed: "Cerrado",
};

export function challengeStatusLabel(status: string): string {
  return CHALLENGE_STATUS_LABEL[status] ?? status;
}

const MEMBERSHIP_STATUS_LABEL: Record<string, string> = {
  active: "Activa",
  suspended: "Suspendida",
  revoked: "Revocada",
};

export function membershipStatusLabel(status: string): string {
  return MEMBERSHIP_STATUS_LABEL[status] ?? status;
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
  MembershipCreated: "Membresía otorgada",
  MembershipRevoked: "Membresía revocada",
  MembershipReactivated: "Membresía reactivada",
  MembershipRoleChanged: "Rol de membresía cambiado",
  DocumentAttached: "Documento adjunto",
  OrganizationCreated: "Organización dada de alta",
};

export function auditEventLabel(eventType: string): string {
  return AUDIT_LABEL[eventType] ?? eventType;
}
