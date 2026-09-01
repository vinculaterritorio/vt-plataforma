/**
 * Session service — S-001/S-002/S-003
 * Cookie-based BFF authentication; organizationId never travels from client
 */

import { apiClient } from './api';

export interface ContextOption {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  /** Id snake_case del catálogo (data/roles.md §1); la etiqueta UI sale de services/roles.ts */
  role: string;
  ecosystemId?: string | null;
  ecosystemName?: string | null;
  lastUsed?: boolean;
}

export interface Session {
  identityId: string;
  displayName: string;
  /** El servidor emite null explícito hasta que se active una membresía (CU-3). */
  activeContext?: ContextOption | null;
}

/**
 * Get current session and identity (S-001)
 * GET /session → 200 Session (activeContext incluido si hay contexto activo)
 * | 401 {error:{code:"VT_AUTH_REQUIRED"}}
 */
export async function getSession(): Promise<Session> {
  return apiClient.get<Session>('/session');
}

/**
 * Get available contexts/memberships (S-003)
 */
export async function getContexts(): Promise<ContextOption[]> {
  return apiClient.get<ContextOption[]>('/contexts');
}

/**
 * Activate a context (revalidated server-side; audits ContextSwitched) — S-003
 * organizationId never travels as authority; membershipId is revalidated on server.
 * 200 → Session con el contexto ya activo dentro | 403 VT_CONTEXT_INVALID.
 */
export async function activateContext(
  membershipId: string
): Promise<Session> {
  return apiClient.post<Session>('/contexts/actions/activate', {
    membershipId,
  });
}
