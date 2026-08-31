/**
 * Session service — S-001/S-002/S-003
 * Cookie-based BFF authentication; organizationId never travels from client
 */

import { apiClient } from './api';

export interface ContextOption {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  role: string;
  ecosystemId?: string | null;
  ecosystemName?: string | null;
  lastUsed?: boolean;
}

export interface Session {
  identityId: string;
  displayName: string;
  activeContext: ContextOption;
}

/**
 * Get current session and identity (S-001)
 * Calls /auth/status endpoint which returns 200 with session or 401 if not authenticated
 */
export async function getSession(): Promise<Session> {
  const response = await apiClient.get<{
    authenticated: true;
    session: {
      identityId: string;
      email: string;
      displayName: string;
      organizationId?: string;
      role?: string;
    };
  }>('/auth/status');

  // Transform backend response to frontend Session type
  // TODO: once backend provides active membership context, integrate here
  return {
    identityId: response.session.identityId,
    displayName: response.session.displayName,
    activeContext: {
      membershipId: '', // Placeholder: will be populated from /contexts
      organizationId: response.session.organizationId || '',
      organizationName: '', // Placeholder
      role: response.session.role || '',
    },
  };
}

/**
 * Get available contexts/memberships (S-003)
 */
export async function getContexts(): Promise<ContextOption[]> {
  return apiClient.get<ContextOption[]>('/contexts');
}

/**
 * Activate a context (revalides server-side; audits ContextSwitched) — S-003
 * organizationId never travels as authority; membershipId is revalidated on server
 */
export async function activateContext(
  membershipId: string
): Promise<Session> {
  return apiClient.post<Session>('/contexts/actions/activate', {
    membershipId,
  });
}
