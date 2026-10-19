/**
 * Matching — M04.
 *
 * Nótese lo que NO hay aquí: ninguna función que ponga un candidato en lista
 * corta como efecto de otra cosa. RF-004 es el único P0 del módulo —«no
 * incorporar candidatos automáticamente por una recomendación»— y la pantalla
 * tiene que reflejarlo: proponer, poner en lista corta e invitar son tres actos
 * separados, cada uno con su clic.
 *
 * El API rechaza invitar a quien no está en lista corta, y la base lo rechaza
 * también por si el API fallara. La pantalla no puede saltárselo aunque quiera.
 */

import { apiClient } from "./api";
import type { LadoDeLaRespuesta } from "./ladoDeLaRespuesta";

export interface CompatibleCapability {
  capabilityId: string;
  title: string;
  description: string | null;
  organizationName: string;
  taxonomyLabel: string | null;
  validationStatus: string;
}

export interface MatchCandidate {
  id: string;
  challengeId: string;
  capabilityId: string;
  capabilityTitle: string | null;
  subjectType: string | null;
  organizationName: string | null;
  origin: string;
  rationale: string;
  score: number | null;
  status: string;
  shortlistedAt: string | null;
  discardedReason: string | null;
  /**
   * La ÚLTIMA invitación de este candidato, si hubo alguna. Puede haber varias
   * —la que venció y la que se envió después, RF-010— y el API se queda con la
   * última: es la única que sigue significando algo. Sin el id, la pantalla ve
   * el estado pero no puede actuar: la ruta de respuesta va por identificador.
   */
  invitationId: string | null;
  invitationStatus: string | null;
  invitationExpiresAt: string | null;
  /**
   * De qué LADO vino la respuesta de esa invitación (ver `LadoDeLaRespuesta`).
   * `inviter` aquí es la organización que lee esta lista: dejó anotada la
   * respuesta que le dieron por otro medio, y eso NO es una aceptación de la
   * otra parte. `null` sin respuesta o sin invitación; ausente con un API
   * anterior al 13-10-2026.
   */
  invitationRespondedBy?: LadoDeLaRespuesta | null;
  /**
   * La última invitación es una que la organización activa se hizo a sí misma
   * (I-19, #357): ahí es también la invitada, y es la única que responde desde
   * esta lista. Por las demás responde la otra organización. Ausente con un
   * API anterior al 14-10-2026: entonces no se ofrece responder.
   */
  invitationToOwnOrganization?: boolean;
  /**
   * #384 (I-33, opción B). La capacidad de este candidato es de la MISMA
   * organización que gestiona el matching del desafío: «la Secretaría Técnica
   * es también la oferente». Lo calcula el servidor (ADR-026): la pantalla no
   * lo deduce de nombres. `null` en la respuesta de una acción; ausente con un
   * API anterior al 19-10-2026: entonces no se pinta la marca.
   */
  offeredByManager?: boolean | null;
  createdAt: string;
}

export interface CollaborationInvitation {
  id: string;
  /**
   * Presente para la organización que INVITA. Ausente cuando quien responde es
   * la organización invitada (0089, #343): el candidato es de quien busca.
   */
  candidateId?: string;
  status: string;
  message: string | null;
  sentAt: string;
  expiresAt: string;
  respondedAt: string | null;
  responseNote: string | null;
  /** El lado de quien respondió; en `actions/respond`, el de quien llama. */
  respondedBy?: LadoDeLaRespuesta | null;
}

/**
 * Cuántas capacidades compatibles devuelve el API como mucho — el `LIMIT 50` de
 * `buscarCompatibles` en `apps/api/src/modules/matching/match.service.ts`. Vive
 * aquí para que la pantalla sepa cuándo la lista llegó al borde y lo diga
 * (`ListaCortada`), en vez de pintar cincuenta y callar. Las dos copias se
 * citan entre sí: si una cambia, la otra deja de decir la verdad.
 */
export const TOPE_DE_COMPATIBLES = 50;

export function listCompatibleCapabilities(
  challengeId: string,
  q?: string,
): Promise<CompatibleCapability[]> {
  const cola = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiClient.get<CompatibleCapability[]>(
    `/challenges/${challengeId}/compatible-capabilities${cola}`,
  );
}

export function listCandidates(challengeId: string): Promise<MatchCandidate[]> {
  return apiClient.get<MatchCandidate[]>(`/challenges/${challengeId}/candidates`);
}

/** El fundamento es obligatorio: el API pide 20 caracteres y explica por qué. */
export function proposeCandidate(
  challengeId: string,
  input: { capabilityId: string; origin: string; rationale: string; score?: number },
): Promise<MatchCandidate> {
  return apiClient.post<MatchCandidate>(`/challenges/${challengeId}/candidates`, input);
}

/** RF-004: el acto humano. El API sella quién y cuándo desde la sesión. */
export function shortlistCandidate(candidateId: string): Promise<MatchCandidate> {
  return apiClient.post<MatchCandidate>(
    `/match-candidates/${candidateId}/actions/shortlist`,
    {},
  );
}

export function discardCandidate(
  candidateId: string,
  reason: string,
): Promise<MatchCandidate> {
  return apiClient.post<MatchCandidate>(`/match-candidates/${candidateId}/actions/discard`, {
    reason,
  });
}

export function inviteCandidate(
  candidateId: string,
  input: { message?: string; expiresInDays?: number } = {},
): Promise<CollaborationInvitation> {
  return apiClient.post<CollaborationInvitation>(
    `/match-candidates/${candidateId}/actions/invite`,
    input,
  );
}

/** Las dos respuestas que admite el contrato: «expirada» la pone el tiempo. */
export type RespuestaAInvitacion = "aceptada" | "rechazada";

/**
 * Responde una invitación. El servidor elige el camino por DE QUIÉN es la
 * invitación —la que invita anota la respuesta que le dieron; la invitada
 * responde la que recibió (0089, #343)—, nunca por algo de este cuerpo.
 */
export function respondInvitation(
  invitationId: string,
  response: RespuestaAInvitacion,
  note?: string,
): Promise<CollaborationInvitation> {
  return apiClient.post<CollaborationInvitation>(
    `/collaboration-invitations/${invitationId}/actions/respond`,
    { response, note },
  );
}

/**
 * Materializa las invitaciones vencidas DE ESE DESAFÍO. Se llama al abrir la
 * pantalla: no hay tarea programada en este despliegue, y una expiración que
 * depende de un cron que nadie montó es una expiración que no ocurre.
 *
 * Por desafío y no la ruta global (#368): lo que la Secretaría Técnica envía al
 * gestionar el matching de un desafío ajeno es de la empresa dueña, y la ruta
 * global sólo alcanza las invitaciones de la organización del contexto. La
 * ruta por desafío declara el alcance de matching cuando el desafío es ajeno.
 */
export function expireOverdueInvitations(challengeId: string): Promise<{ expired: number }> {
  return apiClient.post<{ expired: number }>(
    `/challenges/${challengeId}/collaboration-invitations/actions/expire-overdue`,
    {},
  );
}
