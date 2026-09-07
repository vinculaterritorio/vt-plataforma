/**
 * Servicio de auditoría — S-008 (VT-SEC-AUD-001, WF-10).
 * DDL: db/migrations/0002:46-58. Append-only: vt_app_runtime solo INSERT/SELECT
 * (0003:22); no existe borrado ni "clearEvents" — la evidencia no se limpia.
 *
 * detail = SOLO IDs/códigos/contadores (data/privacidad.md §2.2): jamás texto
 * libre, títulos, emails ni displayName. El wire tampoco lleva actorDisplayName
 * (CB2-7): AuditEvent lo declara nullable y aquí se omite.
 */
import { validarDetalle } from "../../bitacora/detalle";
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export interface AuditEventInput {
  eventType: string;
  /** 'need' | 'challenge' | 'membership' (ContextSwitched). */
  subjectType: string;
  subjectId: string;
  performedByAi?: boolean;
  /** Solo IDs/códigos adicionales (p. ej. suggestionId, disposition). */
  detail?: Record<string, unknown>;
}

/**
 * INSERT append-only bajo el tenant del contexto (RLS WITH CHECK, 0003:51-53).
 *
 * Y VT-NFR-OBS-002, «correlation IDs para rastrear operaciones relevantes»: cada
 * evento lleva el `correlationId` de la petición que lo produjo, así que una
 * operación que tocó cinco tablas se sigue entera desde su identificador.
 */
export const registrarEvento = async (
  tx: Tx,
  ctx: RequestContext,
  ev: AuditEventInput,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    // El contrato de `detail`, comprobado ANTES de llegar al motor. Hasta el
    // 07-09-2026 esta puerta no comprobaba nada: era un INSERT crudo, y por aquí
    // pasa la inmensa mayoría de lo que se escribe.
    validarDetalle({ subjectId: ev.subjectId, ...(ev.detail ?? {}) });
    await t.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        ctx.organizationId,
        ctx.identityId,
        ev.eventType,
        ev.subjectType,
        ev.subjectId,
        ev.performedByAi ?? false,
        JSON.stringify({ subjectId: ev.subjectId, ...(ev.detail ?? {}) }),
        ctx.correlationId,
      ],
    );
  });

/**
 * Las exportaciones masivas de la organización activa — VT-SEC-EXP-001.
 *
 * La bitácora de exportaciones se escribía desde el 06-09 y **no la podía leer
 * nadie**: `subject_type = 'export'` no estaba entre los tipos que acepta el
 * lector por sujeto, y además el sujeto de una exportación es la organización
 * entera, no una fila. Lo señaló una revisión adversarial el 07-09.
 *
 * Un registro que no se puede consultar no cumple «auditar exportaciones
 * masivas»: cumple escribirlas. Esto es la mitad que faltaba, y va por
 * organización porque es la pregunta que se hace de verdad —«quién se ha
 * descargado el catálogo y cuántas veces»— y no «qué le pasó a este objeto».
 */
export const listarExportaciones = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT id, event_type, actor_identity, occurred_at, detail
           FROM audit_event
          WHERE subject_type = 'export'
          ORDER BY occurred_at DESC, id DESC
          LIMIT 200`,
      ),
    ),
  );

/** Historial de un objeto del tenant activo (RLS USING filtra por organización). */
export const listarEventos = async (
  tx: Tx,
  ctx: RequestContext,
  subjectType: "need" | "challenge",
  subjectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT event_type, performed_by_ai, occurred_at, detail
           FROM audit_event
          WHERE subject_type = $1 AND subject_id = $2
          ORDER BY occurred_at ASC, id ASC`,
        [subjectType, subjectId],
      ),
    ),
  );
