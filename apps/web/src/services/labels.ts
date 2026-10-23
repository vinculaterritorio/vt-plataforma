/**
 * Etiquetas de producto — ids del wire se persisten; esto es solo presentación.
 * Visibilidad ecosystem/public: se nombra el valor, no se ofrece «Compartible con ST» (P-05).
 */

import type { ChallengeVisibleTo } from "@vt/contracts";

export const NEED_STATUS_LABEL: Record<string, string> = {
  draft: "Borrador",
  structured: "Estructurada",
  converted: "Convertida",
  archived: "Archivada",
};

export function needStatusLabel(status: string): string {
  return NEED_STATUS_LABEL[status] ?? status;
}

export const CHALLENGE_STATUS_LABEL: Record<string, string> = {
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

/*
 * ─────────────────────── QUIÉN LEE LO PROPIO DESDE QUE SE ENVÍA A REVISIÓN
 *
 * Decisión del dueño, ratificada el 07-10-2026 (interina desde el 02-10): enviar un desafío
 * a revisión de admisibilidad lo comparte con la Secretaría Técnica. La base le
 * abre la LECTURA de todo desafío que no sea un borrador —enviado, admisible,
 * publicado o cerrado— y de la necesidad de la que nació, con sus documentos; y
 * no se la retira al decidir. Sólo puede escribir su decisión, y sólo mientras
 * el desafío está enviado.
 *
 * Por eso «solo tu organización» es verdad de un borrador y de nada más, y la
 * organización DUEÑA tiene que leerlo así. `visibilityLabel` sigue nombrando el
 * valor guardado; estas funciones dicen quién lo lee de verdad.
 */

/*
 * ─────────────────────── Y DESDE LA 0089, LO DICE EL SERVIDOR (#343)
 *
 * Enviar a matching pone `visibility = 'ecosystem'`, y ninguna política de la
 * base consulta esa columna: es una etiqueta. La ficha de la dueña decía
 * «Visibilidad: Ecosistema» de un desafío que leían su organización, la
 * Secretaría Técnica y, desde la 0089, las organizaciones que invitó. Ni «el
 * ecosistema» lo leía, ni la frase nombraba a quien sí.
 *
 * El API entrega ahora `visibleTo`: quién puede leerlo EN ESTE MOMENTO,
 * calculado de lo que la base deja pasar. Cuando viene, manda sobre la
 * etiqueta. Cuando no viene —un API anterior a la 0089, que es lo que hay en
 * producción mientras la web se despliega antes que él— se dice lo de antes.
 *
 * LEARN-056, regla 3: cada política que amplía quién lee lleva, en el mismo
 * cambio, el rótulo de la pantalla de la dueña que lo dice.
 */

/** Lo que hace falta de un desafío para decir quién lo lee. */
export interface LecturaDeDesafio {
  status: string;
  visibility: string;
  /** Quién lo lee ahora, según el servidor (0089). Ausente con un API anterior. */
  visibleTo?: ChallengeVisibleTo;
}

const ST_REVISA = "Tu organización y la Secretaría Técnica, que revisa su admisibilidad";
const ST_LEE = "Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo";

/** «1 organización invitada» o «3 organizaciones invitadas», sin «(s)». */
function organizacionesInvitadas(cuantas: number): string {
  return cuantas === 1
    ? "1 organización invitada a colaborar"
    : `${cuantas} organizaciones invitadas a colaborar`;
}

/** Quién lee un desafío PROPIO, con lo que calculó el servidor. */
function quienLoLeeSegunElServidor(status: string, lectores: ChallengeVisibleTo): string {
  // `null` es «no se informa», y a la dueña siempre se le informa: aquí es 0.
  const invitadas = lectores.invitedOrganizations ?? 0;
  if (invitadas === 0) {
    // Sólo su organización: el mismo texto que un borrador, diga lo que diga
    // la etiqueta guardada.
    if (!lectores.admissibilityReviewer) return visibilityLabel("private");
    return status === "submitted" ? ST_REVISA : ST_LEE;
  }
  const quienes = organizacionesInvitadas(invitadas);
  if (lectores.admissibilityReviewer) {
    return `Tu organización, la Secretaría Técnica y ${quienes}, que lo leen sin poder cambiarlo`;
  }
  return `Tu organización y ${quienes}, que lo ${invitadas === 1 ? "lee" : "leen"} sin poder cambiarlo`;
}

/** Quién lee un desafío de la organización activa. */
export function quienVeElDesafio(desafio: LecturaDeDesafio): string {
  if (desafio.visibleTo) return quienLoLeeSegunElServidor(desafio.status, desafio.visibleTo);
  // Sin `visibleTo`: la regla anterior a la 0089, por estado.
  if (desafio.visibility !== "private" || desafio.status === "draft") {
    return visibilityLabel(desafio.visibility);
  }
  return desafio.status === "submitted" ? ST_REVISA : ST_LEE;
}

/**
 * Quién lee un desafío de OTRA organización que la activa lee para revisar su
 * admisibilidad (0081). «Privada» a secas sería falso: lo ve su organización
 * y, porque lo envió a revisión, también ésta.
 *
 * A quien lee desde fuera el servidor no le dice a cuántas se invitó
 * (`invitedOrganizations: null`, «no se informa»): a quién más se invitó es
 * información de la dueña. Por eso aquí no hay número. Sí se dice la regla,
 * que es pública: mientras el desafío está publicado lo leen además las
 * organizaciones que su dueña invite (decisión interina B de la 0089; si
 * cambia, cambia esta frase).
 */
export function quienVeElDesafioAjeno(desafio: LecturaDeDesafio): string {
  const conQuienRevisa = "Su organización y quien revisa su admisibilidad";
  if (desafio.visibleTo) {
    return desafio.status === "published"
      ? "Su organización, quien revisa su admisibilidad y las organizaciones que invite a colaborar"
      : conQuienRevisa;
  }
  return desafio.visibility === "private" ? conQuienRevisa : visibilityLabel(desafio.visibility);
}

/**
 * ¿Lee la Secretaría Técnica esta necesidad? `sin-saber` es una respuesta: no
 * se pudo leer la lista de desafíos, o vino cortada y el suyo no estaba.
 */
export type LecturaDeQuienRevisa = "si" | "no" | "sin-saber";

/**
 * Lo deduce de lo que el API ya entrega: el estado del desafío que nació de la
 * necesidad. Una necesidad sin convertir no tiene desafío —convertir es lo que
 * lo crea y la marca en el mismo acto—, así que no hace falta preguntar nada.
 *
 * @param desafios La lista de desafíos de la organización, o `null` si no se
 *   pudo leer (o no se pidió).
 * @param listaCompleta `false` si la lista llegó al tope y puede faltar alguno.
 */
export function lecturaDeQuienRevisa(
  necesidad: { id: string; status: string },
  desafios: ReadonlyArray<{ needId: string | null; status: string }> | null,
  listaCompleta: boolean,
): LecturaDeQuienRevisa {
  const nacidos = (desafios ?? []).filter((d) => d.needId === necesidad.id);
  if (nacidos.some((d) => d.status !== "draft")) return "si";
  const pudoConvertirse = necesidad.status === "converted" || necesidad.status === "archived";
  if (!pudoConvertirse) return "no";
  return desafios !== null && listaCompleta ? "no" : "sin-saber";
}

/*
 * ─────────────────────── QUIÉN LEE UNA NECESIDAD CONVERTIDA
 *
 * Decisión del dueño del 02-10-2026: la necesidad CONVERTIDA de una EMPRESA la
 * pueden leer las universidades, con sus documentos y sin poder cambiarla,
 * aunque el desafío siga en borrador. El desafío no: sigue siendo de su
 * organización hasta que lo envía.
 *
 * La pantalla no sabe de qué tipo es la organización activa —la sesión no lo
 * trae—, así que lo dice con la condición escrita: «si es una empresa». Es más
 * largo que afirmarlo y es verdad para cualquiera que lo lea; prometer «solo tu
 * organización» de una necesidad convertida no lo sería.
 */

/** Lo que se le anuncia a la persona ANTES de convertir. */
export const AVISO_LECTURA_AL_CONVERTIR =
  "Al convertirla, si tu organización es una empresa, las universidades podrán leer la " +
  "necesidad y sus documentos, sin poder cambiarlos.";

/** Quién lee una necesidad de la organización activa. */
export function quienVeLaNecesidad(
  necesidad: { visibility: string; status?: string },
  lectura: LecturaDeQuienRevisa,
): string {
  if (necesidad.visibility !== "private") return visibilityLabel(necesidad.visibility);
  if (necesidad.status === "converted") {
    if (lectura === "si") {
      return "Tu organización, la Secretaría Técnica y, si es una empresa, las universidades, que la leen sin poder cambiarla";
    }
    if (lectura === "no") {
      return "Tu organización y, si es una empresa, las universidades, que la leen sin poder cambiarla";
    }
    return "Tu organización y, si es una empresa, las universidades; también la Secretaría Técnica si su desafío ya no está en borrador";
  }
  if (lectura === "no") return visibilityLabel(necesidad.visibility);
  if (lectura === "si") {
    return "Tu organización y la Secretaría Técnica, que la lee sin poder cambiarla";
  }
  // No se promete privacidad sin saberlo, ni se afirma lo contrario.
  return "Tu organización; también la Secretaría Técnica si su desafío ya no está en borrador";
}

const AUDIT_LABEL: Record<string, string> = {
  // M03 · el ciclo del desafío (migración 0036). Sin estas entradas el
  // historial enseñaría «ChallengeClosed» al lado de «Necesidad creada», que es
  // el defecto que M13 ya pagó una vez.
  ChallengeSubmitted: "Enviado a revisión de admisibilidad",
  ChallengeAdmitted: "Declarado admisible",
  ChallengeInfoRequested: "Antecedentes solicitados",
  ChallengeRejected: "Declarado inadmisible y cerrado",
  ChallengeSentToMatching: "Enviado a matching",
  ChallengeClosed: "Cerrado",
  ChallengePrioritized: "Prioridad fijada",
  ChallengeClassified: "Clasificación añadida",
  ChallengeUnclassified: "Clasificación retirada",
  // M04 · matching. Los cinco llevan el DESAFÍO como sujeto, así que salen en
  // su historial, y ninguno tenía etiqueta: la dueña leía
  // «CollaborationInvitationSent» entre «Enviado a matching» y «Cerrado». El
  // quinto llegó a ese historial con la 0089 (#343): hasta entonces su sujeto
  // era el id del candidato y no aparecía en el de ningún desafío. Un test lee
  // los eventType de `match.service.ts` y exige etiqueta para cada uno.
  //
  // «Propuesta» y «pasada a la lista corta» son dos actos (RF-004, P0): la
  // etiqueta no los junta. «A colaborar», porque «Invitación enviada» a secas
  // ya es la de una membresía.
  MatchCandidateProposed: "Capacidad propuesta como candidata",
  MatchCandidateShortlisted: "Candidata pasada a la lista corta",
  MatchCandidateDiscarded: "Candidata descartada",
  CollaborationInvitationSent: "Invitación a colaborar enviada",
  CollaborationInvitationAnswered: "Invitación a colaborar respondida",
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
  // VT-M01-RF-007. La concedida por invitación va aparte de `MembershipCreated`
  // a propósito: la otorgó una invitación escrita antes, no alguien en ese momento.
  MembershipInvited: "Invitación enviada",
  MembershipInvitationWithdrawn: "Invitación retirada",
  MembershipGrantedByInvitation: "Membresía por invitación",
  // #253: el ingreso no pudo aplicar la invitación; se reintenta en el siguiente.
  MembershipInvitationNotApplied: "Invitación no aplicada al entrar",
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
  // M13. Sin estas entradas `auditEventLabel` devuelve el eventType crudo y el
  // historial de un proyecto ensena «FundingPrescreenRecorded» al lado de
  // «Proyecto creado». El vocabulario de los dos P0 se respeta tambien aqui:
  // una pre-evaluacion se «registra», nunca se «aprueba».
  FundingPrescreenRecorded: "Pre-evaluación registrada (no vinculante)",
  FundingApplicationOpened: "Postulación abierta",
  FundingApplicationSubmitted: "Postulación presentada",
  FundingResultRecorded: "Resultado oficial registrado",
  FundingSourceRegistered: "Fuente de financiamiento dada de alta",
  FundingSourceUpdated: "Fuente de financiamiento corregida",
  FundingInstrumentRegistered: "Instrumento dado de alta",
  FundingInstrumentUpdated: "Instrumento corregido",
  FundingCallRegistered: "Convocatoria dada de alta",
  FundingCallUpdated: "Convocatoria corregida",
  // S-006 y S-007. Faltaban las dos, y el historial de una necesidad enseñaba
  // «AiAssistanceRequested» en crudo entre «Borrador guardado» y «Sugerencia
  // aplicada». CLAUDE.md lo prohíbe sin matices: nunca identificadores internos
  // ni códigos sin traducción.
  //
  // «Se pidió asistencia» y no «IA ejecutada»: el verbo importa. La persona
  // PIDE, la máquina propone y la persona decide (HITL, ADR-006). Un historial
  // que dijera «la IA hizo» contaría otra cosa de la que pasó.
  AiAssistanceRequested: "Se pidió asistencia de estructuración",
  // #283. Cada respuesta del asistente deja este evento con cuántas sugerencias
  // propuso: es el registro del que M-08 saca las emitidas, y sale en el
  // historial de la necesidad junto a la petición. «Propuso» y no «emitió» ni
  // «aplicó»: la máquina propone y la persona decide.
  SuggestionEmitted: "El asistente propuso sugerencias",
  ChallengeUpdated: "Desafío actualizado",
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

export const PROJECT_STATUS_LABEL: Record<string, string> = {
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

/** Capacidades — M02. */
export const CAPABILITY_VALIDATION_STATUSES = [
  "declarada",
  "en_revision",
  "validada",
  "rechazada",
] as const;

const CAPABILITY_VALIDATION_LABEL: Record<string, string> = {
  // «Declarada» y no «Pendiente»: dice quién lo afirmó, no que falte un trámite.
  declarada: "Declarada",
  en_revision: "En revisión",
  validada: "Validada",
  rechazada: "Rechazada",
};

export function capabilityValidationLabel(estado: string): string {
  return CAPABILITY_VALIDATION_LABEL[estado] ?? estado;
}

export const CAPABILITY_SUBJECT_TYPES = ["organizacion", "unidad", "persona"] as const;

const CAPABILITY_SUBJECT_LABEL: Record<string, string> = {
  organizacion: "Organización",
  unidad: "Unidad",
  persona: "Persona",
};

export function capabilitySubjectLabel(tipo: string): string {
  return CAPABILITY_SUBJECT_LABEL[tipo] ?? tipo;
}

/**
 * Sólo dos, y la ausencia de «regional» es deliberada: hace falta saber qué
 * organizaciones comparten región y `organization.ecosystem_id` es una columna
 * sin tabla detrás. Ver la cabecera de la migración 0013.
 */
export const CAPABILITY_VISIBILITIES = ["institucional", "ecosistema"] as const;

/**
 * CON QUIÉN SE COMPARTE UNA CAPACIDAD, DICHO A LA PERSONA: «la región».
 *
 * Interina I-6 (07-10-2026, revisada por el concilio el 09-10, P4): «el
 * alcance es la región, no un "ecosistema"». La entidad ecosistema no existe
 * —`organization.ecosystem_id` no tiene tabla detrás— y la palabra no le dice
 * nada a quien lee. El valor del wire sigue siendo `ecosistema`: es el del
 * CHECK de la base (0013) y cambiarlo es del API, no de esta pantalla.
 *
 * Va en UNA constante para que la decisión se deshaga en un sitio si el dueño
 * no la ratifica: las frases de capacidades la toman de aquí.
 *
 * LO QUE ESTA PALABRA NO GARANTIZA, medido el 13-10-2026: la base NO limita
 * por región. `capability_ecosistema_lectura` (`0013_capacidades.sql`) deja
 * leer una capacidad compartida a CUALQUIER otra organización de la
 * plataforma, sea de la región que sea. Por eso ninguna frase dice «sólo la
 * región»: dice con quién se comparte, no promete que nadie más la vea.
 * Mientras todas las organizaciones sean de una misma región las dos cosas
 * coinciden; el día que entre una de otra, o se añade el límite en la base o
 * esta palabra deja de ser cierta. Esa decisión no es de la web.
 */
export const CAPABILITY_SHARED_SCOPE = "la región";

export const CAPABILITY_VISIBILITY_LABEL: Record<string, string> = {
  institucional: "Sólo mi institución",
  ecosistema: `Compartida con ${CAPABILITY_SHARED_SCOPE}`,
};

export function capabilityVisibilityLabel(v: string): string {
  return CAPABILITY_VISIBILITY_LABEL[v] ?? v;
}

/** Matching — M04. */
const MATCH_CANDIDATE_STATUS_LABEL: Record<string, string> = {
  propuesto: "Propuesto",
  en_shortlist: "En lista corta",
  descartado: "Descartado",
};

export function matchCandidateStatusLabel(estado: string): string {
  return MATCH_CANDIDATE_STATUS_LABEL[estado] ?? estado;
}

/**
 * «Sugerido por IA» y no «Automático»: la maquina propone y una persona decide.
 * Llamarlo automatico contradiria el requisito P0 en la propia etiqueta.
 */
const MATCH_ORIGIN_LABEL: Record<string, string> = {
  manual: "Propuesto por una persona",
  ia: "Sugerido por IA",
};

export function matchOriginLabel(origen: string): string {
  return MATCH_ORIGIN_LABEL[origen] ?? origen;
}

const INVITATION_STATUS_LABEL: Record<string, string> = {
  enviada: "enviada",
  aceptada: "aceptada",
  rechazada: "rechazada",
  // En minuscula porque va dentro de una frase: «invitacion vencida».
  expirada: "vencida",
};

export function invitationStatusLabel(estado: string): string {
  return INVITATION_STATUS_LABEL[estado] ?? estado;
}

/**
 * En qué está una invitación que la organización RECIBIÓ (0089, #343). No es
 * el mapa de arriba: aquél va en minúscula dentro de una frase de quien
 * invita («invitación enviada»), y a la invitada «enviada» no le dice qué
 * hacer; a ella le dice que está «Por responder».
 *
 * El contrato sólo le entrega las vigentes (`ReceivedInvitationStatus`:
 * enviada y aceptada). Las otras dos están nombradas por si un día llega una
 * que dejó de serlo: se dice con una palabra, no con el código.
 *
 * Y UNO QUE NO ESTÉ AQUÍ TAMPOCO PINTA SU CÓDIGO (H-04 de ui-ux, #343). Las
 * demás funciones de este fichero devuelven el valor crudo cuando no lo
 * conocen (`?? estado`); ésta no. Hasta el 13-10-2026 hacía lo mismo, mientras
 * dos comentarios —en `InvitacionesRecibidas` y en `ChallengesList`— afirmaban
 * que un estado inesperado «se nombra, sin pintar su código»: era verdad de
 * los cuatro de arriba y falso de un quinto. Aquí va dentro de una insignia,
 * junto a un botón de responder: «retirada» o «RETIRED» a secas es un
 * identificador interno en pantalla. Se dice que no se reconoce.
 */
const RECEIVED_INVITATION_STATUS_LABEL: Record<string, string> = {
  enviada: "Por responder",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  expirada: "Vencida",
};

/** Lo que se pinta de un estado de invitación recibida que este mapa no conoce. */
export const ESTADO_DE_INVITACION_NO_RECONOCIDO = "Estado no reconocido";

export function receivedInvitationStatusLabel(estado: string): string {
  // Sólo las claves PROPIAS del mapa. Con `mapa[estado] ?? …` a secas, un
  // estado llamado «constructor» o «toString» devolvería la función que el
  // objeto hereda, que no es nula, y eso no es un texto.
  return Object.prototype.hasOwnProperty.call(RECEIVED_INVITATION_STATUS_LABEL, estado)
    ? RECEIVED_INVITATION_STATUS_LABEL[estado]!
    : ESTADO_DE_INVITACION_NO_RECONOCIDO;
}

/**
 * Convenios — M06. Incluye `vencido` y `por_comenzar`, que la base NO guarda:
 * se calculan al responder. Etiquetarlos aqui es lo que permite que la pantalla
 * muestre el estado efectivo en vez del almacenado.
 */
export const AGREEMENT_STATUS_LABEL: Record<string, string> = {
  borrador: "Borrador",
  por_comenzar: "Aún no empieza",
  vigente: "Vigente",
  vencido: "Vencido",
  terminado: "Terminado",
};

export function agreementStatusLabel(estado: string): string {
  return AGREEMENT_STATUS_LABEL[estado] ?? estado;
}

const AGREEMENT_KIND_LABEL: Record<string, string> = {
  marco: "Convenio marco",
  especifico: "Convenio específico",
  carta_intencion: "Carta de intención",
  memorandum: "Memorándum",
};

export function agreementKindLabel(tipo: string): string {
  return AGREEMENT_KIND_LABEL[tipo] ?? tipo;
}

/**
 * Financiamiento — M13. Las etiquetas de una pre-evaluacion y las de un
 * resultado oficial son DISJUNTAS a proposito, igual que en la base: traducir
 * «probable» a «Aprobado» porque suena mejor romperia el P0 sin tocar el
 * servidor.
 */
const PRESCREEN_OUTCOME_LABEL: Record<string, string> = {
  probable: "Probable",
  improbable: "Improbable",
  requiere_revision: "Requiere revisión",
};

export function prescreenOutcomeLabel(o: string): string {
  return PRESCREEN_OUTCOME_LABEL[o] ?? o;
}

const PRESCREEN_ORIGIN_LABEL: Record<string, string> = {
  manual: "Estimado por una persona",
  ia: "Sugerido por IA",
};

export function prescreenOriginLabel(o: string): string {
  return PRESCREEN_ORIGIN_LABEL[o] ?? o;
}

const CRITERION_STATUS_LABEL: Record<string, string> = {
  cumplido: "cumplido",
  faltante: "faltante",
  // En minuscula porque va dentro de una enumeracion.
  dudoso: "dudoso",
};

export function criterionStatusLabel(s: string): string {
  return CRITERION_STATUS_LABEL[s] ?? s;
}

const OFFICIAL_RESULT_LABEL: Record<string, string> = {
  adjudicado: "Adjudicado",
  no_adjudicado: "No adjudicado",
  desistido: "Desistido",
};

export function officialResultLabel(r: string): string {
  return OFFICIAL_RESULT_LABEL[r] ?? r;
}

const APPLICATION_STATUS_LABEL: Record<string, string> = {
  preparacion: "En preparación",
  presentada: "Presentada",
  cerrada: "Cerrada",
};

export function applicationStatusLabel(s: string): string {
  return APPLICATION_STATUS_LABEL[s] ?? s;
}

/** Practicas y tesis — M07. */
const INTERNSHIP_KIND_LABEL: Record<string, string> = {
  practica: "Práctica",
  tesis: "Tesis",
  memoria: "Memoria",
  pasantia: "Pasantía",
};

export function internshipKindLabel(k: string): string {
  return INTERNSHIP_KIND_LABEL[k] ?? k;
}

export const INTERNSHIP_STATUS_LABEL: Record<string, string> = {
  borrador: "Borrador",
  publicada: "Publicada",
  cerrada: "Cerrada",
};

export function internshipStatusLabel(s: string): string {
  return INTERNSHIP_STATUS_LABEL[s] ?? s;
}

/**
 * Se llama `applicationStatusM07Label` y no `applicationStatusLabel` porque ese
 * nombre ya lo ocupa M13: una POSTULACION a financiamiento y una a una practica
 * son cosas distintas con estados distintos, y colapsarlas en un mapa comun
 * haria que anadir un estado a una cambiara el texto de la otra.
 */
const INTERNSHIP_APPLICATION_STATUS_LABEL: Record<string, string> = {
  postulada: "Postulada",
  seleccionada: "Seleccionada",
  descartada: "Descartada",
  retirada: "Retirada",
};

export function applicationStatusM07Label(s: string): string {
  return INTERNSHIP_APPLICATION_STATUS_LABEL[s] ?? s;
}

// ----------------------------------------------------------------- M11
// El repositorio de conocimiento. `provenanceLabel` traduce la procedencia a lo
// que una persona reconoce: la columna dice «project», la pantalla dice
// «proyecto», y quien lee no tiene que saber cómo está hecho por dentro.
const KNOWLEDGE_KIND: Record<string, string> = {
  informe: 'Informe',
  metodologia: 'Metodología',
  dato: 'Conjunto de datos',
  leccion: 'Lección aprendida',
  publicacion: 'Publicación',
  otro: 'Otro',
};

export const KNOWLEDGE_STATUS: Record<string, string> = {
  borrador: 'Borrador',
  publicado: 'Publicado',
  retirado: 'Retirado',
};

const PROVENANCE: Record<string, string> = {
  project: 'Del proyecto',
  challenge: 'Del desafío',
  need: 'De la necesidad',
  meeting: 'De la reunión',
  externo: 'De fuera',
};

export const knowledgeKindLabel = (k: string): string => KNOWLEDGE_KIND[k] ?? k;
export const knowledgeStatusLabel = (s: string): string => KNOWLEDGE_STATUS[s] ?? s;
export const provenanceLabel = (s: string): string => PROVENANCE[s] ?? s;

// ----------------------------------------------------------------- M08
const GAP_SCOPE: Record<string, string> = {
  empresa: 'Empresa',
  sector: 'Sector',
  territorio: 'Territorio',
};

const TRAINING_MODALITY: Record<string, string> = {
  presencial: 'Presencial',
  online: 'En línea',
  mixta: 'Mixta',
};

const ENROLLMENT_STATUS: Record<string, string> = {
  inscrita: 'Inscrita',
  cursando: 'Cursando',
  abandonada: 'Abandonada',
  finalizada: 'Finalizada',
};

const TRAINING_RESULT: Record<string, string> = {
  aprobada: 'Aprobada',
  reprobada: 'Reprobada',
  sin_evaluacion: 'Sin evaluación',
};

export const gapScopeLabel = (s: string): string => GAP_SCOPE[s] ?? s;
export const trainingModalityLabel = (s: string): string => TRAINING_MODALITY[s] ?? s;
export const enrollmentStatusLabel = (s: string): string => ENROLLMENT_STATUS[s] ?? s;
export const trainingResultLabel = (s: string): string => TRAINING_RESULT[s] ?? s;

/*
 * Los tres que faltaban, y que el buscador global enseñaba en crudo.
 *
 * El vocabulario de cada uno es el del CHECK de la base, leído con psql el
 * 09-09-2026. El nombre de la restricción va escrito para poder contrastarlo:
 * nada compara automáticamente esta lista con `pg_constraint`, así que un
 * estado nuevo entraría sin etiqueta. El motivo, y qué haría falta para
 * cerrarlo, están en `etiqueta-de-busqueda.test.ts`.
 */

/** `organization_kind_check`. */
export const ORGANIZATION_KIND_LABEL: Record<string, string> = {
  universidad: "Universidad",
  empresa: "Empresa",
  estado: "Estado",
  operador: "Operador",
  // 0118, #005: la organización del canal territorial. Su rol es gestor_regional,
  // el mismo que el de la Secretaría Técnica (operador): lo que los distingue en
  // pantalla es este tipo, no un rol nuevo (#469).
  territorial: "Organización territorial",
};

export function organizationKindLabel(kind: string): string {
  return ORGANIZATION_KIND_LABEL[kind] ?? kind;
}

/** `knowledge_asset_status_check`. Ya existía como `KNOWLEDGE_STATUS`, más
 * arriba en este archivo: se exporta en vez de escribirlo otra vez. */

/** `training_offer_status_check`. */
export const TRAINING_OFFER_STATUS_LABEL: Record<string, string> = {
  borrador: "Borrador",
  vigente: "Vigente",
  cerrada: "Cerrada",
};

export function trainingOfferStatusLabel(status: string): string {
  return TRAINING_OFFER_STATUS_LABEL[status] ?? status;
}

/**
 * Concatena un texto garantizando que termina en punto, sin duplicarlo si ya
 * termina en uno (p. ej. «Agrícola Las Vegas Ltda.» no produce «Ltda..»).
 */
export function conPunto(texto: string): string {
  const limpio = texto.trim();
  return limpio.endsWith('.') ? limpio : `${limpio}.`;
}

