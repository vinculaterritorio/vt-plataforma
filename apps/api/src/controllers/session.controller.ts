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
import { requireCtx, sessionWire } from "./support";

@Controller("session")
export class SessionController {
  @Get()
  async getCurrentSession(@Req() req: Request) {
    return sessionWire(requireCtx(req));
  }
}
