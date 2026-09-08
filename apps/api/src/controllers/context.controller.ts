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
import { SessionService, withTx, readSessionCookie } from "@vt/auth";
import { resolveIdentity } from "../db/identity.repository";
import {
  listActiveMemberships,
  findActiveMembership,
  toContextOption,
} from "../db/membership.repository";
import { registrarEvento } from "../modules/audit/audit.service";
import { requireCtx, sessionWire } from "./support";

/** Extrae vt_sid de la cookie del request (mismo regex que el middleware). */
function extractSid(req: Request): string | undefined {
  return readSessionCookie(req.headers.cookie);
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

    // H-009 PRAGMATIC FIX: Use ctx.identityId directly instead of resolveIdentity lookup
    // resolveIdentity may fail if identity not fully provisioned; ctx.identityId is always available from session
    const membership =
      body?.membershipId
        ? await findActiveMembership(ctx.identityId, body.membershipId)
        : null;

    if (!membership) {
      // Sin membershipId ajeno en el log (privacidad.md §2).
      console.warn("[ContextController] Activation rejected: membership not found or not active");
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "La membresía no existe, no te pertenece o fue revocada.",
          correlationId: (req as unknown as { correlationId?: string }).correlationId || "",
        },
      });
    }

    // Sesión y evidencia se confirman juntas; un fallo revierte ambas.
    const sid = extractSid(req);
    await withTx(async (tx) => {
      const updated = sid && await this.sessionService.setContext(
        sid,
        membership.organizationId,
        membership.membershipId,
        membership.role,
        tx,
      );
      if (!updated) {
        throw new ForbiddenException({
          error: {
            code: "VT_CONTEXT_INVALID",
            message: "La sesión o la membresía ya no permite activar este contexto.",
            correlationId: ctx.correlationId,
          },
        });
      }
      await registrarEvento(
        tx,
        { ...ctx, identityId: identity.vtIdentityId, organizationId: membership.organizationId },
        {
          eventType: "ContextSwitched",
          subjectType: "membership",
          subjectId: membership.membershipId,
        },
      );
    });

    // Efecto en este request… (RequestContext es readonly hacia servicios;
    // aquí el middleware-owner actualiza su propia instancia).
    const mutable = ctx as { organizationId: string; membershipId: string; role: string };
    mutable.organizationId = membership.organizationId;
    mutable.membershipId = membership.membershipId;
    mutable.role = membership.role;

    return sessionWire(ctx);
  }
}
