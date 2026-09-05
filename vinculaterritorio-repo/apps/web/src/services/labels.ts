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
  // M05. Un test lee los eventType de project.service.ts y exige etiqueta para
  // cada uno, asi que este bloque no se puede quedar atras en silencio.
  ProjectCreated: "Proyecto creado",
  ProjectStatusChanged: "Estado del proyecto cambiado",
  ProjectClosed: "Proyecto cerrado",
  ProjectMemberAdded: "Persona sumada al equipo",
  ProjectOrganizationAdded: "Organización sumada al proyecto",
  MilestoneCreated: "Hito comprometido",
  MilestoneMet: "Hito cumplido",
  DeliverableCreated: "Entregable definido",
  DeliverableDelivered: "Entregable entregado",
  RiskRegistered: "Riesgo registrado",
  RiskStatusChanged: "Estado del riesgo cambiado",
};

export function auditEventLabel(eventType: string): string {
  return AUDIT_LABEL[eventType] ?? eventType;
}

/**
 * Proyectos — M05. Los ocho estados son los del documento institucional §26 y
 * los del CHECK de la migración 0012; están enumerados aquí, y no sólo en el
 * mapa, para que un test pueda comprobar que ninguno se quedó sin traducir.
 * Un estado sin etiqueta no falla: se cuela como id crudo en la pantalla.
 */
export const PROJECT_STATUSES = [
  "revision",
  "formulacion",
  "aprobacion",
  "ejecucion",
  "observacion",
  "suspendido",
  "cierre",
  "evaluacion",
] as const;

const PROJECT_STATUS_LABEL: Record<string, string> = {
  revision: "En revisión",
  formulacion: "En formulación",
  aprobacion: "En aprobación",
  ejecucion: "En ejecución",
  observacion: "Con observaciones",
  suspendido: "Suspendido",
  cierre: "Cerrado",
  evaluacion: "En evaluación",
};

export function projectStatusLabel(status: string): string {
  return PROJECT_STATUS_LABEL[status] ?? status;
}

const DELIVERABLE_STATUS_LABEL: Record<string, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  entregado: "Entregado",
  rechazado: "Rechazado",
};

export function deliverableStatusLabel(status: string): string {
  return DELIVERABLE_STATUS_LABEL[status] ?? status;
}

/** Probabilidad e impacto comparten escala; el wire sólo cambia el género. */
export const RISK_LEVELS = ["baja", "media", "alta"] as const;

const RISK_LEVEL_LABEL: Record<string, string> = {
  baja: "Baja",
  media: "Media",
  alta: "Alta",
  bajo: "Bajo",
  medio: "Medio",
  alto: "Alto",
};

export function riskLevelLabel(nivel: string): string {
  return RISK_LEVEL_LABEL[nivel] ?? nivel;
}

const RISK_STATUS_LABEL: Record<string, string> = {
  abierto: "Abierto",
  mitigado: "Mitigado",
  // «Materializado» no se suaviza a «Ocurrido» ni a «Activo»: un riesgo que se
  // cumplió tiene que leerse como tal en el informe que ve la contraparte.
  materializado: "Materializado",
  cerrado: "Cerrado",
};

export function riskStatusLabel(status: string): string {
  return RISK_STATUS_LABEL[status] ?? status;
}

/** Papeles dentro del equipo (RF-004) y de las organizaciones (RF-003). */
export const PROJECT_MEMBER_ROLES = [
  "responsable",
  "participante",
  "tutor",
  "contraparte",
] as const;

const PROJECT_MEMBER_ROLE_LABEL: Record<string, string> = {
  responsable: "Responsable",
  participante: "Participante",
  tutor: "Tutor",
  contraparte: "Contraparte",
};

export function projectMemberRoleLabel(papel: string): string {
  return PROJECT_MEMBER_ROLE_LABEL[papel] ?? papel;
}

export const PROJECT_ORG_ROLES = [
  "coejecutora",
  "beneficiaria",
  "financiadora",
  "colaboradora",
] as const;

const PROJECT_ORG_ROLE_LABEL: Record<string, string> = {
  coejecutora: "Co-ejecutora",
  beneficiaria: "Beneficiaria",
  financiadora: "Financiadora",
  colaboradora: "Colaboradora",
};

export function projectOrgRoleLabel(papel: string): string {
  return PROJECT_ORG_ROLE_LABEL[papel] ?? papel;
}
