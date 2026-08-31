/**
 * ContextController — S-003.
 * GET /contexts: membresías activas vigentes.
 * POST /contexts/actions/activate: revalida membresía, audita ContextSwitched.
 */
import { Controller, Get, Post, Body, Req, Res, BadRequestException, ForbiddenException } from "@nestjs/common";
import { Request, Response } from "express";
import { randomUUID } from "crypto";
import { RequestContextMiddleware } from "../request-context";

/**
 * Mock de datos — membresías activas por usuario.
 * En producción: consultar DB.
 */
const MOCK_MEMBERSHIPS = new Map<string, any[]>([
  [
    "user-1",
    [
      {
        membershipId: "membership-1",
        organizationId: "org-1",
        organizationName: "Organización Ejemplo",
        role: "member",
        ecosystemId: null,
        ecosystemName: null,
        lastUsed: true,
      },
    ],
  ],
  [
    "user-2",
    [
      {
        membershipId: "membership-2",
        organizationId: "org-2",
        organizationName: "Otra Organización",
        role: "admin",
        ecosystemId: null,
        ecosystemName: null,
        lastUsed: false,
      },
    ],
  ],
]);

@Controller("contexts")
export class ContextController {
  @Get()
  listContexts(@Req() req: Request) {
    // FIXME: en VS-01, obtener contextos reales de la sesión actual
    // Por ahora retornar lista mock (sin autenticación real aún)
    return [];
  }

  @Post("actions/activate")
  activateContext(
    @Body() body: { membershipId: string },
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { membershipId } = body;
    if (!membershipId) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "membershipId es requerido",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // FIXME: validar membershipId en DB
    // Por ahora, crear sesión fake
    const sid = randomUUID();
    const session = {
      identityId: "user-1",
      membershipId,
      organizationId: "org-1",
      displayName: "Usuario Demo",
      role: "member",
    };

    RequestContextMiddleware.registerSession(sid, session);

    // Auditar ContextSwitched (en VS-01, mock)
    // TODO: registrar en audit_event

    res.setHeader("set-cookie", `vt_sid=${sid}; Path=/; HttpOnly; SameSite=Lax`);
    return res.status(200).json({
      identityId: session.identityId,
      displayName: session.displayName,
      activeContext: {
        membershipId: session.membershipId,
        organizationId: session.organizationId,
        organizationName: "Organización",
        role: session.role,
      },
    });
  }
}
