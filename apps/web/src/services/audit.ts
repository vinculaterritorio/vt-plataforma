/**
 * Audit service — S-008
 * Business-level audit trail (not technical logs); append-only; no user free text
 */

import { apiClient } from './api';

export type AuditSubjectType = 'need' | 'challenge' | 'project';

export interface AuditEvent {
  eventType: string;
  actorDisplayName?: string | null;
  performedByAi: boolean;
  occurredAt: string; // ISO 8601
  detail?: Record<string, unknown>; // Only IDs/codes/counters — never free text (D5 §2.2)
}

/**
 * Historial de un need, un challenge o un proyecto — S-008.
 * RLS: only accessible from same tenant
 */
export async function getAuditLog(
  subjectType: AuditSubjectType,
  subjectId: string
): Promise<AuditEvent[]> {
  return apiClient.get<AuditEvent[]>(`/audit/${subjectType}/${subjectId}`);
}
