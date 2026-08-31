/**
 * SessionController — S-001, S-002.
 * GET /session: sesión actual e identidad canónica.
 * sin policy guard (sesión pública).
 */
import { Controller, Get, Req, BadRequestException } from "@nestjs/common";
import type { Request } from "express";
import type { RequestContext } from "@vt/contracts";

@Controller("session")
export class SessionController {
  @Get()
  getCurrentSession(@Req() req: Request) {
    const ctx: RequestContext | undefined = (req as any).context;

    if (!ctx) {
      throw new BadRequestException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Inicia sesión activando un contexto.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    return {
      identityId: ctx.identityId,
      displayName: "Usuario", // FIXME: obtener displayName real desde identidad
      activeContext: {
        membershipId: ctx.membershipId,
        organizationId: ctx.organizationId,
        organizationName: "Organización", // FIXME: obtener nombre real
        role: ctx.role,
      },
    };
  }
}
