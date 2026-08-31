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
 * List needs of active context (RLS; only own tenant) — S-004
 */
export async function listNeeds(status?: NeedStatus): Promise<Need[]> {
  const params = new URLSearchParams();
  if (status) params.append('status', status);
  const query = params.toString();
  return apiClient.get<Need[]>(`/needs${query ? `?${query}` : ''}`);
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
