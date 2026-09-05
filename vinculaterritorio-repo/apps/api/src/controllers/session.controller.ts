/**
 * SessionController — S-001, S-002.
 * GET /session: sesión actual e identidad canónica.
 *
 * Sin policy guard: responder «no hay sesión» no revela nada. Lo que sí exige
 * sesión es todo lo demás.
 */
import { Controller, Get, Req, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";
import type { RequestContext } from "@vt/contracts";
import type { VtSession } from "../auth/session.store";

@Controller("session")
export class SessionController {
  @Get()
  getCurrentSession(@Req() req: Request) {
    const ctx: RequestContext | undefined = (req as any).context;
    const sesion: VtSession | undefined = (req as any).session;

    if (!ctx || !sesion) {
      // R-07: la ausencia de sesión es 401, no 400.
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    return {
      identityId: sesion.identityId,
      displayName: sesion.displayName,
      // C-16. Boolean() a propósito: un undefined desaparece al serializar y el
      // frontend no puede distinguirlo de «el backend todavía no lo emite», que es
      // el estado del que venimos. Ocho pantallas leen session.platformAdmin.
      platformAdmin: Boolean(ctx.platformAdmin),
      // El cliente avisa antes de que caduque en vez de romper con un 401 seco
      // (S-001: «expiración dirige a WF-01 con mensaje de sesión expirada»).
      expiresAt: sesion.idleExpiresAt.toISOString(),
      absoluteExpiresAt: sesion.absoluteExpiresAt.toISOString(),
      // Sesión recién abierta: autenticada y todavía sin contexto elegido (WF-02).
      activeContext: sesion.membershipId
        ? {
            membershipId: sesion.membershipId,
            organizationId: sesion.organizationId,
            organizationName: sesion.organizationName ?? "Organización",
            role: sesion.role,
          }
        : null,
    };
  }
}
