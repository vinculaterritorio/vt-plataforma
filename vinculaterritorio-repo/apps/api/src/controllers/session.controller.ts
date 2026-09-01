/**
 * SessionController — S-001, S-002. Contrato: openapi.yaml schema Session.
 * GET /session: {identityId, displayName, activeContext: ContextOption | null}.
 * T-03: activeContext y displayName salen de PG (vista active_membership +
 * person del seed) — si la membresía de la sesión dejó de estar activa, el
 * contexto se reporta null (recalcular permisos, no asumir continuidad).
 * NOTA T-10: identityId en el wire es hoy el sub del IdP (no uuid) — CB2-3.
 */
import { Controller, Get, Req } from "@nestjs/common";
import type { Request } from "express";
import { resolveIdentity } from "../db/identity.repository";
import { findActiveMembership, toContextOption } from "../db/membership.repository";
import { requireCtx } from "./support";

@Controller("session")
export class SessionController {
  @Get()
  async getCurrentSession(@Req() req: Request) {
    const ctx = requireCtx(req);

    const identity = await resolveIdentity(ctx.identityId);
    const membership =
      identity && ctx.membershipId
        ? await findActiveMembership(identity.vtIdentityId, ctx.membershipId)
        : null;

    return {
      identityId: ctx.identityId,
      // displayName del seed (person.full_name), no del id_token (CB2-4);
      // fallback a la sesión solo si la identidad no está provisionada (T-10).
      displayName: identity?.displayName ?? ctx.displayName ?? "",
      activeContext: membership ? toContextOption(membership) : null,
    };
  }
}
