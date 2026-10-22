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

/** Qué clase de actor firmó el evento. No identifica a nadie. */
export type AuditActorKind = 'persona' | 'asistente' | 'sistema';

/**
 * Un evento del historial.
 *
 * Decisión interina del 02-10-2026, #287: el servidor manda SIEMPRE el tipo de
 * actor y su rol, y el NOMBRE de la persona sólo a quien administra la
 * organización o la plataforma. Para el resto `actorDisplayName` no viene —ni
 * siquiera como `null`—, y la pantalla pinta el rol. Usa `actorDelEvento`: no
 * leas `actorDisplayName` a mano.
 */
export interface AuditEvent {
  eventType: string;
  /** Ausente en un API anterior a #287. */
  actorKind?: AuditActorKind;
  /** El rol de quien actuó; `null` si no hay persona o no se puede saber cuál de sus roles usó. */
  actorRole?: string | null;
  /** Sólo presente para quien administra la organización o la plataforma. */
  actorDisplayName?: string | null;
  performedByAi: boolean;
  occurredAt: string; // ISO 8601
  /**
   * Sólo ids, códigos y contadores (D5 §2.2). Desde #287 (segunda parte) lo
   * cumple también la respuesta: el motivo de un cierre y la solicitud de
   * antecedentes NO vienen aquí; son del desafío (`closureReason`,
   * `infoRequest`).
   */
  detail?: Record<string, unknown>;
  /** Qué organización decidió la admisibilidad, cuando fue otra (0081). Nombre de directorio. */
  reviewerOrganizationName?: string;
  /** La etiqueta de la categoría de `detail.code`, en los eventos de clasificación. */
  taxonomyLabel?: string;
}

/** Los roles del catálogo (`data/roles.md` §1), con su etiqueta de pantalla. */
const ROL_DEL_ACTOR: Record<string, string> = {
  gestor_institucional: 'Gestor institucional',
  gestor_regional: 'Gestor regional',
  representante_empresarial: 'Representante empresarial',
};

/**
 * Cómo se nombra a quien actuó, con lo que el servidor haya mandado (#287).
 *
 * El nombre, si vino. Si no, el rol con su etiqueta —nunca el código con guion
 * bajo—; y si tampoco hay rol, la clase de actor. Devuelve `null` sólo cuando
 * el evento no trae nada de eso (un API anterior), para no inventar un autor.
 */
export function actorDelEvento(ev: AuditEvent): string | null {
  if (ev.actorDisplayName) return ev.actorDisplayName;
  if (ev.actorRole && ROL_DEL_ACTOR[ev.actorRole]) return ROL_DEL_ACTOR[ev.actorRole]!;
  switch (ev.actorKind) {
    case 'persona':
      return 'Persona de la organización';
    case 'asistente':
      return 'Asistente de IA';
    case 'sistema':
      return 'Sistema';
    default:
      return null;
  }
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

/**
 * Cuánto duró cada estado. Lo calcula el API (`tiemposDe`); aquí sólo se pide.
 *
 * Hoy el servidor sólo acepta `challenge`. Pedirlo de una necesidad o de un
 * proyecto responde 400, y un 400 leído como lista vacía diría que tardó cero.
 */
export interface TramoEnEstado {
  estado: string;
  desde: string;
  /** `null` mientras el objeto siga en ese estado. */
  hasta: string | null;
  horas: number;
  abierto: boolean;
}

export interface Tiempos {
  /** Horas entre la primera y la última transición; `null` si no hubo ninguna. */
  cicloHoras: number | null;
  tramos: TramoEnEstado[];
}

export function getTiempos(
  subjectType: AuditSubjectType,
  subjectId: string,
): Promise<Tiempos> {
  return apiClient.get<Tiempos>(`/audit/${subjectType}/${subjectId}/times`);
}
