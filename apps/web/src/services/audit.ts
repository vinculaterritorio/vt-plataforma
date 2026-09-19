/**
 * Audit service — S-008
 * Business-level audit trail (not technical logs); append-only; no user free text
 */

import { apiClient } from './api';

export type AuditSubjectType = 'need' | 'challenge' | 'project';

/**
 * Una exportación masiva ya ocurrida: cuándo y con qué contadores.
 *
 * `GET /audit/exports` existía con su política y esta pregunta --«¿quién se ha
 * llevado el catálogo?»-- no se podía hacer desde ninguna pantalla. Es el par que
 * le faltaba al botón de descargar: un permiso de exportación sin manera de ver
 * quién lo ha usado es media auditoría.
 *
 * `detail` trae ids, códigos y contadores; nunca contenido. Es el contrato de
 * `audit_event.detail`, y por eso se puede enseñar sin filtrar nada.
 */
export interface Exportacion {
  eventType: string;
  occurredAt: string;
  detail: Record<string, unknown>;
}

/** Las exportaciones del contexto activo, de la más reciente a la más antigua. */
export function listarExportaciones(): Promise<Exportacion[]> {
  return apiClient.get<Exportacion[]>("/audit/exports");
}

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
