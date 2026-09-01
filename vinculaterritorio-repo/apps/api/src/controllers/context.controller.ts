/**
 * ContextController — S-003 (Contexto activo). Contrato: openapi.yaml.
 * GET /contexts → array plano de ContextOption (SOLO vista active_membership de
 * PG: revocadas/suspendidas/vencidas nunca aparecen).
 * POST /contexts/actions/activate → body {membershipId}; 200 Session |
 * 403 VT_CONTEXT_INVALID (ajena, revocada e inexistente son indistinguibles).
 * T-03: los fixtures del mock-corpus murieron; la fuente es PostgreSQL.
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Req,
  HttpCode,
  Inject,
  ForbiddenException,
} from "@nestjs/common";
import { Request } from "express";
import { SessionService, withTx } from "@vt/auth";
import { resolveIdentity } from "../db/identity.repository";
import {
  listActiveMemberships,
  findActiveMembership,
  toContextOption,
} from "../db/membership.repository";
import { registrarEvento } from "../modules/audit/audit.service";
import { requireCtx } from "./support";

/** Extrae vt_sid de la cookie del request (mismo regex que el middleware). */
function extractSid(req: Request): string | undefined {
  const cookie = req.headers.cookie ?? "";
  return /vt_sid=([a-f0-9-]+)/.exec(cookie)?.[1];
}

@Controller("contexts")
export class ContextController {
  constructor(@Inject(SessionService) private readonly sessionService: SessionService) {}

  /**
   * GET /api/v1/contexts — openapi.yaml: 200 → array de ContextOption.
   * Nunca incluye revocadas como utilizables; sin membresías → array vacío.
   */
  @Get()
  async listContexts(@Req() req: Request) {
    const ctx = requireCtx(req);
    const identity = await resolveIdentity(ctx.identityId);
    if (!identity) return []; // identidad sin provisionar (T-10) = sin contextos
    const memberships = await listActiveMemberships(identity.vtIdentityId);
    return memberships.map(toContextOption);
  }

  /**
   * POST /api/v1/contexts/actions/activate — openapi.yaml: body {membershipId};
   * 200 → Session {identityId, displayName, activeContext} | 403 VT_CONTEXT_INVALID.
   *
   * ADR-026: cualquier organizationId que venga en el body se IGNORA siempre.
   * La organización se deriva server-side de la membresía (vista
   * active_membership) de la identidad en sesión. Cambiar contexto revalida
   * permisos; no otorga nuevos.
   */
  @Post("actions/activate")
  @HttpCode(200)
  async activateContext(@Body() body: { membershipId?: string }, @Req() req: Request) {
    const ctx = requireCtx(req);

    const identity = await resolveIdentity(ctx.identityId);
    const membership =
      identity && body?.membershipId
        ? await findActiveMembership(identity.vtIdentityId, body.membershipId)
        : null;

    if (!identity || !membership) {
      // Sin identidad ni membershipId ajeno en el log (privacidad.md §2).
      console.warn("[ContextController] Activation rejected: no active membership for requested membershipId");
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "La membresía no existe, no te pertenece o fue revocada.",
          correlationId: (req as unknown as { correlationId?: string }).correlationId || "",
        },
      });
    }

    // CB3-1: la evidencia va ANTES que el efecto (VT-SEC-AUD-001) — si el
    // evento ContextSwitched no puede registrarse, la sesión NO se conmuta.
    // actor_identity = uuid canónico; detail solo IDs (privacidad.md §2.2).
    await withTx((tx) =>
      registrarEvento(
        tx,
        { ...ctx, identityId: identity.vtIdentityId, organizationId: membership.organizationId },
        {
          eventType: "ContextSwitched",
          subjectType: "membership",
          subjectId: membership.membershipId,
        },
      ),
    );

    // Efecto en este request… (RequestContext es readonly hacia servicios;
    // aquí el middleware-owner actualiza su propia instancia).
    const mutable = ctx as { organizationId: string; membershipId: string; role: string };
    mutable.organizationId = membership.organizationId;
    mutable.membershipId = membership.membershipId;
    mutable.role = membership.role;

    // …y persistido en la sesión server-side (vt_sid) para requests siguientes.
    const sid = extractSid(req);
    if (sid) {
      this.sessionService.setContext(
        sid,
        membership.organizationId,
        membership.membershipId,
        membership.role,
      );
    }

    // Contrato: schema Session. displayName desde person del seed (PG).
    return {
      identityId: ctx.identityId,
      displayName: identity.displayName,
      activeContext: toContextOption(membership),
    };
  }
}
