/**
 * Servicio de auditoría — S-008 (VT-SEC-AUD-001, WF-10).
 * DDL: db/migrations/0002:46-58. Append-only: vt_app_runtime solo INSERT/SELECT
 * (0003:22); no existe borrado ni "clearEvents" — la evidencia no se limpia.
 *
 * detail = SOLO IDs/códigos/contadores (data/privacidad.md §2.2): jamás texto
 * libre, títulos, emails ni displayName. El wire tampoco lleva actorDisplayName
 * (CB2-7): AuditEvent lo declara nullable y aquí se omite.
 */
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tenantId(ctx: Pick<RequestContext, "organizationId">): string | null {
  const raw = typeof ctx.organizationId === "string" ? ctx.organizationId.trim() : "";
  return UUID_RE.test(raw) ? raw : null;
}

export interface AuditEventInput {
  eventType: string;
  /** 'need' | 'challenge' | 'membership' (ContextSwitched). Para SessionStarted: undefined. */
  subjectType?: string;
  subjectId?: string;
  performedByAi?: boolean;
  /** Solo IDs/códigos adicionales (p. ej. suggestionId, disposition). */
  detail?: Record<string, unknown>;
}

/** INSERT append-only bajo el tenant del contexto (RLS WITH CHECK, 0003:51-53). */
export const registrarEvento = async (
  tx: Tx,
  ctx: RequestContext,
  ev: AuditEventInput,
): Promise<void> => {
  const organizationId = tenantId(ctx);
  // C-16: platform admin sin membresía llega con organizationId "". INSERT uuid
  // aborta la transacción; un catch en el caller deja el listado en 500.
  if (!organizationId) return;

  await withTenantContext(tx, { ...ctx, organizationId }, async (t) => {
    await t.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        organizationId,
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
};

/**
 * Registra evento de sesión (SessionStarted, etc.) sin subject.
 * organizationId es NULL en login (no hay contexto aún).
 * T-02: emitido por auth.controller después de createSession().
 *
 * ADR-042: Fija el GUC con set_config(..., true) LOCAL a la transacción,
 * no a la sesión de conexión, para evitar fugas entre conexiones del pool.
 */
export const registrarEventoSesion = async (
  tx: Tx,
  identityId: string,
  eventType: string,
  detail?: Record<string, unknown>,
): Promise<void> => {
  const membershipRow = rows(
    await tx.query(
      `SELECT organization_id
         FROM active_membership
        WHERE vt_identity_id = $1
        ORDER BY valid_from ASC
        LIMIT 1`,
      [identityId],
    ),
  )[0];

  const organizationId =
    membershipRow && typeof membershipRow.organization_id === "string"
      ? membershipRow.organization_id
      : null;

  // Sin una membresía activa no hay tenant válido para auditoría bajo RLS.
  if (!organizationId) return;

  // Contexto mínimo para withTenantContext: solo necesita organizationId.
  const minimalCtx: Pick<RequestContext, "organizationId"> = { organizationId };
  await withTenantContext(tx, minimalCtx as RequestContext, async (t) => {
    await t.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail, correlation_id)
       VALUES ($1, $2, $3, NULL, NULL, $4::jsonb, NULL)`,
      [
        organizationId,
        identityId,
        eventType,
        JSON.stringify(detail ?? {}),
      ],
    );
  });
};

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
