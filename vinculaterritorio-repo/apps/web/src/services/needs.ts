/**
 * Needs service — S-005/S-006/S-007
 * Draft needs, IA HITL, conversion to challenges
 */

import { apiClient } from './api';

export type NeedStatus = 'draft' | 'structured' | 'converted' | 'archived';
export type NeedVisibility = 'private' | 'ecosystem' | 'public';

export interface Need {
  id: string;
  title: string;
  description?: string;
  originalText?: string | null; // Immutable from creation
  territory?: string | null;
  status: NeedStatus;
  visibility: NeedVisibility;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export interface NeedDraftInput {
  title?: string;
  description?: string;
  territory?: string | null;
  expectedVersion?: number; // Optimistic locking (B-06)
}

export interface AiSuggestion {
  suggestionId: string;
  kind: string; // síntesis | objetivo | antecedente faltante | clasificación preliminar
  text: string;
}

export interface AiSuggestions {
  suggestions: AiSuggestion[];
}

/**
 * Lo máximo que el API sirve de una vez (`TOPE_DEL_LISTADO`). Se pide explícito
 * porque **el valor por defecto es 100**, no el tope, y esta pantalla no pagina.
 */
const TOPE_DEL_LISTADO = 200;

/**
 * List needs of active context (RLS; only own tenant) — S-004
 *
 * `limit` explícito — corregido el 07-09-2026. Esta llamada pedía `/needs` a
 * secas y se llevaba las cien primeras. El 06-09 se le puso tope al listado y el
 * defecto tardó un día en verse: cuando Agrícola pasó de cien necesidades, la del
 * corpus —la más vieja, y por tanto la última con `ORDER BY updated_at DESC`—
 * **desapareció de la pantalla**. Lo cazó una prueba de navegador que llevaba
 * meses en verde y que nadie había tocado.
 *
 * LO QUE ESTO NO ARREGLA, y conviene decirlo en vez de dar la lista por completa:
 * con más de 200 necesidades la pantalla vuelve a enseñar un trozo sin avisar.
 * El API ya devuelve `X-Total-Count`, así que el dato existe; lo que falta es que
 * el cliente HTTP deje leer las cabeceras y que la pantalla pagine. Es trabajo de
 * pantalla, no de esta línea, y hacerlo a medias aquí sería tapar el hueco con un
 * número más grande.
 */
export async function listNeeds(status?: NeedStatus): Promise<Need[]> {
  const params = new URLSearchParams();
  if (status) params.append('status', status);
  params.append('limit', String(TOPE_DEL_LISTADO));
  return apiClient.get<Need[]>(`/needs?${params.toString()}`);
}

/**
 * Get need detail (404 if not visible) — S-005
 */
export async function getNeed(id: string): Promise<Need> {
  return apiClient.get<Need>(`/needs/${id}`);
}

/**
 * Create need in draft (organization from context; private by default) — S-005
 */
export async function createNeed(input: NeedDraftInput): Promise<Need> {
  return apiClient.post<Need>('/needs', input);
}

/**
 * Save draft (progressive save; doesn't publish; original_text immutable) — S-005
 */
export async function updateNeed(id: string, input: NeedDraftInput): Promise<Need> {
  return apiClient.patch<Need>(`/needs/${id}`, input);
}

/**
 * Request IA suggestions (HITL; doesn't persist) — S-006
 */
export async function requestAiSuggestions(id: string): Promise<AiSuggestions> {
  return apiClient.post<AiSuggestions>(`/needs/${id}/actions/structure-with-ai`);
}

/**
 * Apply suggestion (text as edited by person; audits with performed_by_ai) — S-006
 */
export async function applySuggestion(
  id: string,
  suggestionId: string,
  finalText: string,
  disposition: 'applied' | 'applied_edited' | 'discarded'
): Promise<Need> {
  return apiClient.post<Need>(`/needs/${id}/actions/apply-suggestion`, {
    suggestionId,
    finalText,
    disposition,
  });
}

/**
 * Convert need to challenge (transactional; preserves both rows) — S-007
 */
export async function convertNeedToChallenge(
  id: string,
  challengeInput?: { title?: string; objective?: string; scope?: string }
): Promise<Challenge> {
  return apiClient.post<Challenge>(`/needs/${id}/actions/convert`, challengeInput);
}

export interface Challenge {
  id: string;
  needId?: string | null; // Traceable link
  title: string;
  objective?: string | null;
  scope?: string | null;
  status: 'draft' | 'submitted' | 'admissible' | 'published' | 'closed';
  visibility: NeedVisibility;
  createdAt: string;
}
