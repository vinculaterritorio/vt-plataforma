/**
 * Soporte común de controllers HTTP — T-03.
 * - requireCtx / domainCtx: sesión obligatoria y traducción sub IdP → uuid
 *   vt_identity para los FKs del DDL (created_by, actor_identity).
 * - Mappers fila PG (snake_case) → DTO wire (openapi.yaml, camelCase).
 *   El wire de auditoría NO lleva actorDisplayName (CB2-7) ni PII.
 */
import { UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import type { RequestContext } from "@vt/contracts";
import { resolveIdentity } from "../db/identity.repository";
import { findActiveMembership, listActiveMemberships, toContextOption } from "../db/membership.repository";
import { findOrganization } from "../db/platform-admin.repository";

type Row = Record<string, unknown>;

function correlationId(req: Request): string {
  return ((req as { correlationId?: string }).correlationId as string) || "";
}

export function requireCtx(req: Request): RequestContext {
  const ctx = (req as unknown as { context?: RequestContext }).context;
  if (!ctx?.identityId) {
    throw new UnauthorizedException({
      error: {
        code: "VT_AUTH_REQUIRED",
        // Un solo texto para VT_AUTH_REQUIRED (#177): decia que paso y no
        // decia que hacer, y era el que recibia la mayor parte de la superficie.
        message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
        correlationId: correlationId(req),
      },
    });
  }
  return ctx;
}

/**
 * Contexto para servicios de dominio: identityId = uuid de vt_identity.
 * La sesión guarda el sub del IdP (CB2-3 → T-10); los FKs exigen el uuid.
 */
export async function domainCtx(req: Request): Promise<RequestContext> {
  const ctx = requireCtx(req);
  const resolved = await resolveIdentity(ctx.identityId);
  if (!resolved) {
    // Sesión sin identidad canónica provisionada (T-10): no hay actor válido.
    throw new UnauthorizedException({
      error: {
        code: "VT_AUTH_REQUIRED",
        message: "Inicia sesión para continuar.",
        correlationId: correlationId(req),
      },
    });
  }
  return { ...ctx, identityId: resolved.vtIdentityId };
}

/**
 * Wire GET /session (y equivalentes): platformAdmin lo emite el servidor.
 *
 * `ultimaMembresiaId` (#337) es la última membresía que la identidad activó,
 * tal como la recuerda el almacén de sesión; puede no estar ya vigente. Aquí
 * se contrasta con la MISMA lista de membresías activas de la que sale
 * `availableContexts`, así que las dos cifras de una respuesta no pueden
 * contradecirse: nunca «cero contextos» con un último contexto disponible.
 */
export async function sessionWire(ctx: RequestContext, ultimaMembresiaId: string | null = null) {
  const identity = await resolveIdentity(ctx.identityId);
  const activeMemberships = identity
    ? await listActiveMemberships(identity.vtIdentityId)
    : [];
  const membership =
    identity && ctx.membershipId
      ? await findActiveMembership(identity.vtIdentityId, ctx.membershipId)
      : null;
  const acting =
    ctx.platformAdmin && ctx.organizationId && !membership
      ? await findOrganization(ctx.organizationId)
      : null;
  const availableContexts = activeMemberships.length;
  const contextState = membership || acting
    ? "ACTIVE"
    : availableContexts > 0
      ? "REQUIRED"
      : "NO_MEMBERSHIPS";

  return {
    identityId: ctx.identityId,
    displayName: identity?.displayName ?? ctx.displayName ?? "",
    activeContext: membership ? toContextOption(membership) : null,
    availableContexts,
    contextState,
    platformAdmin: Boolean(ctx.platformAdmin),
    actingOrganization: acting
      ? {
          organizationId: acting.organizationId,
          organizationName: acting.legalName,
          kind: acting.kind,
        }
      : null,
    lastMembershipAvailable:
      ultimaMembresiaId !== null &&
      activeMemberships.some((m) => m.membershipId === ultimaMembresiaId),
  };
}

// T-07: requireTenant() se retiró — la exigencia de contexto activo vive en
// UNA sola fuente: PolicyGuard (@RequirePolicy en cada handler de dominio).
// RLS (0003) sigue siendo la barrera física aunque el guard fallara.

const iso = (v: unknown): string =>
  v instanceof Date ? v.toISOString() : v == null ? "" : String(v);

/** Need wire (openapi.yaml schema Need). */
export const toNeedDto = (r: Row) => ({
  id: String(r.id),
  title: String(r.title ?? ""),
  description: String(r.description ?? ""),
  originalText: (r.original_text as string | null) ?? null,
  territory: (r.territory as string | null) ?? null,
  status: String(r.status),
  visibility: String(r.visibility),
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

/** Challenge wire (openapi.yaml schema Challenge). */
export const toChallengeDto = (r: Row) => ({
  id: String(r.id),
  needId: (r.need_id as string | null) ?? null,
  title: String(r.title ?? ""),
  objective: (r.objective as string | null) ?? null,
  scope: (r.scope as string | null) ?? null,
  status: String(r.status),
  visibility: String(r.visibility),
  createdAt: iso(r.created_at),
});

/** AuditEvent wire — sin actorDisplayName (CB2-7); detail solo IDs/códigos. */
export const toAuditEventDto = (r: Row) => ({
  eventType: String(r.event_type),
  performedByAi: Boolean(r.performed_by_ai),
  occurredAt: iso(r.occurred_at),
  detail: (r.detail as Record<string, unknown>) ?? {},
});
