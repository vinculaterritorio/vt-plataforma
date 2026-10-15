/**
 * Desafíos — S-007 y el ciclo de vida de M03 (migración 0036).
 *
 * Cada acto del ciclo tiene su función y su ruta. NO hay un `setStatus`
 * genérico, y es deliberado: el motor rechaza una sentencia que mueva estado y
 * prioridad a la vez, así que una función que aceptara los dos campos existiría
 * sólo para fallar. Lo que la API no ofrece no se puede confundir (RF-007).
 */

import type {
  ChallengeAccess,
  ChallengeMatchingAccess,
  ChallengeVisibleTo,
  ReceivedInvitation,
} from "@vt/contracts";
import { apiClient } from "./api";

export type { ChallengeAccess, ChallengeMatchingAccess, ChallengeVisibleTo };

/**
 * La invitación que la organización activa recibió, como la entrega el API.
 * Es el tipo de `@vt/contracts`, tal cual: desde #350 trae `respondedBy` —de
 * qué lado vino la respuesta—, que hasta entonces se añadía aquí a mano porque
 * el paquete iba por detrás del OpenAPI.
 */
export type { ReceivedInvitation };

export interface Challenge {
  id: string;
  needId: string | null;
  title: string;
  objective: string | null;
  scope: string | null;
  status: string;
  visibility: string;
  /** RF-007. Independiente del estado: `null` es «sin priorizar». */
  priority: string | null;
  /** RF-005. Lo último que se pidió, o `null` si nunca se pidió nada. */
  infoRequest: string | null;
  infoRequestedAt: string | null;
  reviewedAt: string | null;
  sentToMatchingAt: string | null;
  closedAt: string | null;
  closureReason: string | null;
  createdAt: string;
  updatedAt?: string;
  /**
   * B-06. Sube en uno con cada guardado del borrador. Obligatoria en el
   * contrato (`Challenge.required`); la ficha la devuelve como
   * `expectedVersion` al guardar (#316).
   */
  version: number;
  /**
   * 0081. Quién lo presenta, y si es de la organización activa. `false` sólo
   * cuando el desafío es de OTRA organización y se lee porque ésta lo envió a
   * la revisión de admisibilidad de la activa: entonces se puede leer y
   * decidir su admisibilidad, y nada más. Ausente se trata como propio.
   */
  organizationName?: string | null;
  ownedByActiveOrganization?: boolean;
  /**
   * 0089 (#343). POR QUÉ lee este desafío la organización activa. Es lo que
   * decide qué ofrece la ficha, y lo dice el servidor: la web no lo deduce de
   * un rol. Ausente (un API anterior a la 0089, o la respuesta de convertir una
   * necesidad) se trata como hasta ahora, por `ownedByActiveOrganization`.
   */
  access?: ChallengeAccess;
  /**
   * #352 (decisión del dueño del 13-10-2026). Qué hace con el MATCHING de este
   * desafío la organización activa, dicho por el servidor con la misma regla
   * que aplican las rutas de matching (0095):
   *   · `manage`: lo gestiona —buscar, proponer, lista corta, descartar,
   *     invitar—. La Secretaría Técnica sobre un desafío publicado de su región.
   *   · `shortlist`: lo sigue —la lista corta y el estado de cada invitación—.
   *     La organización dueña.
   *   · `null`: no lee el matching (sólo revisa, o es la invitada).
   * Ausente (un API anterior a #352): la ficha no ofrece gestionar a nadie, y a
   * la dueña le muestra la lista corta en lectura. Falla cerrado.
   */
  matchingAccess?: ChallengeMatchingAccess | null;
  /** Quién puede leerlo ahora, calculado por el servidor. */
  visibleTo?: ChallengeVisibleTo;
  /**
   * #350. Quien mira puede decidir la admisibilidad de este desafío: está en
   * revisión, lo lee como dueña o por el alcance de revisión, su rol revisa y
   * NO es quien lo creó. Lo calcula el servidor con la sesión. La ficha ofrece
   * los controles de la decisión sólo con `true` EXPLÍCITO: ausente —un API
   * anterior, o la respuesta de convertir una necesidad— es «no puede».
   */
  puedeDecidirAdmisibilidad?: boolean;
  /**
   * Qué pasó y qué hacer cuando hay una decisión pendiente y quien mira no
   * puede tomarla: el mismo texto del 403. `null` si puede, o si no hay nada
   * que decidir. Se muestra tal cual; la web no redacta otro.
   */
  motivoNoPuedeDecidirAdmisibilidad?: string | null;
  /**
   * #350, E1. CÓMO se cerró, dicho por el servidor: `withdrawn_from_review` (su
   * organización lo cerró estando en revisión: lo retiró), `inadmissible` (lo
   * declaró quien revisa) o `closed`. `null` o ausente: no está cerrado, o no
   * se informa. La pantalla dice «Retirado por su organización» sólo con el
   * primero, EXPLÍCITO; con cualquier otra cosa dice «Cerrado» a secas.
   */
  closedAs?: 'withdrawn_from_review' | 'inadmissible' | 'closed' | null;
  /**
   * Las invitaciones vigentes que la organización activa RECIBIÓ a este
   * desafío. Sólo viaja con `access === "invitation"`; para la dueña y para
   * quien revisa viene AUSENTE, no `[]`. Se decide por `access`, nunca por la
   * longitud de esta lista.
   */
  receivedInvitations?: ReceivedInvitation[];
}

/** ¿Se lee por una invitación a colaborar? Lo dice `access`, y sólo `access`. */
export function leidoPorInvitacion(desafio: Pick<Challenge, "access"> | null | undefined): boolean {
  return desafio?.access === "invitation";
}

export interface ChallengeDraftInput {
  title?: string;
  objective?: string | null;
  scope?: string | null;
  /**
   * La `version` que la pantalla leyó (B-06, #316). Opcional en el contrato;
   * sin ella no hay precondición y el último que escribe gana. Sólo la acepta
   * `PATCH /challenges/{id}`: las acciones del ciclo, la prioridad y la
   * clasificación no la declaran.
   */
  expectedVersion?: number;
}

/** RF-006. La categoría con la que está clasificado un desafío. */
export interface ChallengeTaxonomy {
  taxonomyId: string;
  code: string;
  label: string;
  addedAt: string;
}

/** Los tres resultados de una revisión de admisibilidad (RF-004 y RF-005). */
export type RevisionOutcome = "admisible" | "antecedentes" | "inadmisible";

/** RF-007. El mismo conjunto que el CHECK `challenge_priority_check`. */
export const CHALLENGE_PRIORITIES = ["alta", "media", "baja"] as const;
export type ChallengePriority = (typeof CHALLENGE_PRIORITIES)[number];

const PRIORITY_LABEL: Record<string, string> = {
  alta: "Alta",
  media: "Media",
  baja: "Baja",
};

/**
 * «Sin priorizar» y no «Normal»: no haber decidido la prioridad es distinto de
 * haber decidido que es media, y llamarlo igual borra esa diferencia.
 */
export function challengePriorityLabel(priority: string | null): string {
  if (!priority) return "Sin priorizar";
  return PRIORITY_LABEL[priority] ?? priority;
}

/**
 * Lo maximo que el API sirve de una vez. Se pide EXPLICITO, y ese es el arreglo
 * del 08-09-2026: sin `limit`, `acotarLimite` de `apps/api/src/listado/tope.ts`
 * aplica su valor por defecto, que es CIEN y no el tope. Esta llamada se llevaba
 * los cien primeros desafios y la pantalla no lo decia.
 *
 * Es el mismo defecto que ya mordio al proyecto el 07-09 con las necesidades:
 * cuando una organizacion paso de cien, la mas antigua desaparecio de la
 * pantalla sin que nada avisara.
 */
import { TOPE_DEL_LISTADO } from "./listado";
// Se reexporta para que las pantallas lo lean del servicio que ya usan.
export { TOPE_DEL_LISTADO };

/**
 * Desde #285 (H-71-10) `/challenges` SI emite `X-Total-Count`, como `/needs` y
 * `/projects`. Esta funcion todavia no la lee: la pantalla sigue diciendo solo
 * si la lista llego al tope. Leerla con `getConTotal` es trabajo de frontend
 * aparte; la forma de paginar la pantalla es una decision del dueno abierta.
 */
export function listChallenges(): Promise<Challenge[]> {
  return apiClient.get<Challenge[]>(`/challenges?limit=${TOPE_DEL_LISTADO}`);
}

/**
 * 0089 (#343). Los desafíos de OTRA organización a los que la activa fue
 * invitada, con la invitación vigente. Es una lista aparte de la de arriba —el
 * servidor las lee con alcances distintos— y cada fila trae sus
 * `receivedInvitations`. La organización la pone el servidor desde la sesión:
 * aquí no viaja ningún identificador de organización.
 *
 * SÓLO LO QUE EL SERVIDOR MARCA COMO INVITACIÓN. Un API anterior a la 0089 no
 * conoce `scope` y lo ignora: responde 200 con los desafíos PROPIOS. Empujar
 * `main` despliega la web y no el API, así que esa ventana existe en
 * producción; sin este filtro la pantalla pintaría los desafíos de la propia
 * organización bajo «te invitaron» y «no es de tu organización». Con un API
 * que sí conoce `scope`, todas las filas traen `access: "invitation"` y el
 * filtro no quita nada.
 */
export async function listInvitedChallenges(): Promise<Challenge[]> {
  const filas = await apiClient.get<Challenge[]>(
    `/challenges?scope=invited&limit=${TOPE_DEL_LISTADO}`,
  );
  return filas.filter(leidoPorInvitacion);
}

export function getChallenge(id: string): Promise<Challenge> {
  return apiClient.get<Challenge>(`/challenges/${id}`);
}

/** RF-003. Creación directa, sin necesidad de origen. */
export function createChallenge(input: ChallengeDraftInput): Promise<Challenge> {
  return apiClient.post<Challenge>("/challenges", input);
}

export function updateChallenge(
  id: string,
  input: ChallengeDraftInput,
): Promise<Challenge> {
  return apiClient.patch<Challenge>(`/challenges/${id}`, input);
}

export function submitChallenge(id: string): Promise<Challenge> {
  return apiClient.post<Challenge>(`/challenges/${id}/actions/submit`, {});
}

/** RF-004 y RF-005: el resultado de la revisión, con su nota cuando toca. */
export function reviewChallenge(
  id: string,
  outcome: RevisionOutcome,
  note?: string,
): Promise<Challenge> {
  return apiClient.post<Challenge>(`/challenges/${id}/actions/review`, { outcome, note });
}

/** RF-009. Sube el estado y la visibilidad a la vez: el motor no deja una sin la otra. */
export function sendChallengeToMatching(id: string): Promise<Challenge> {
  return apiClient.post<Challenge>(`/challenges/${id}/actions/send-to-matching`, {});
}

/** RF-010. Sin motivo no hay cierre. */
export function closeChallenge(id: string, reason: string): Promise<Challenge> {
  return apiClient.post<Challenge>(`/challenges/${id}/actions/close`, { reason });
}

/** RF-007. Ruta propia: no acepta `status` ni por descuido. */
export function setChallengePriority(
  id: string,
  priority: ChallengePriority | null,
): Promise<Challenge> {
  return apiClient.patch<Challenge>(`/challenges/${id}/priority`, { priority });
}

// -------------------------------------------------------------------- RF-006
export function listChallengeTaxonomies(id: string): Promise<ChallengeTaxonomy[]> {
  return apiClient.get<ChallengeTaxonomy[]>(`/challenges/${id}/taxonomies`);
}

export function addChallengeTaxonomy(
  id: string,
  taxonomyId: string,
): Promise<ChallengeTaxonomy[]> {
  return apiClient.post<ChallengeTaxonomy[]>(`/challenges/${id}/taxonomies`, { taxonomyId });
}

export function removeChallengeTaxonomy(
  id: string,
  taxonomyId: string,
): Promise<ChallengeTaxonomy[]> {
  return apiClient.delete<ChallengeTaxonomy[]>(`/challenges/${id}/taxonomies/${taxonomyId}`);
}
