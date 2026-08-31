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
        status: "active",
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
        status: "active",
      },
      {
        membershipId: "membership-revoked",
        organizationId: "org-3",
        organizationName: "Organización Revocada",
        role: "member",
        ecosystemId: null,
        ecosystemName: null,
        lastUsed: false,
        status: "revoked",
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

    // R-03: Validar que membershipId existe y no está revocado
    let membership = null;
    let userId = null;

    // Buscar la membresía en el mock
    for (const [uid, memberships] of MOCK_MEMBERSHIPS.entries()) {
      const found = memberships.find((m) => m.membershipId === membershipId);
      if (found) {
        membership = found;
        userId = uid;
        break;
      }
    }

    if (!membership || membership.status === "revoked") {
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "Membresía inválida o revocada.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const sid = randomUUID();
    const session = {
      identityId: userId || "user-1",
      membershipId,
      organizationId: membership.organizationId,
      displayName: "Usuario Demo",
      role: membership.role,
    };

    RequestContextMiddleware.registerSession(sid, session);

    // Auditar ContextSwitched (en VS-01, mock)
    // TODO: registrar en audit_event

    // R-04: Cookie Secure flag condicional a NODE_ENV === 'production'
    const isProduction = process.env.NODE_ENV === 'production';
    const secureFlag = isProduction ? '; Secure' : '';
    res.setHeader("set-cookie", `vt_sid=${sid}; Path=/; HttpOnly; SameSite=Lax${secureFlag}`);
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
