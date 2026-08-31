/**
 * ContextController — S-003 (Contexto activo)
 * GET /contexts: Lista membresías activas del usuario autenticado
 * POST /contexts/actions/activate: Cambia contexto (revalida permisos, ADR-026)
 */
import { Controller, Get, Post, Body, Req, HttpException, HttpStatus } from "@nestjs/common";
import { Request } from "express";

// Mock de membresías por usuario
const MOCK_MEMBERSHIPS = new Map<string, any[]>([
  [
    "user-1",
    [
      {
        membershipId: "membership-1",
        organizationId: "org-andes",
        organizationName: "Universidad de los Andes",
        role: "admin",
        status: "active",
      },
      {
        membershipId: "membership-2",
        organizationId: "org-health",
        organizationName: "Ministerio de Salud",
        role: "member",
        status: "active",
      },
    ],
  ],
  [
    "mock-user",
    [
      {
        membershipId: "membership-demo",
        organizationId: "org-demo",
        organizationName: "Demo Organization",
        role: "admin",
        status: "active",
      },
    ],
  ],
]);

@Controller("contexts")
export class ContextController {
  /**
   * GET /api/v1/contexts
   * Lista todos los contextos (membresías) disponibles del usuario autenticado
   *
   * Requisitos S-003:
   * - Requiere autenticación (vt_sid cookie)
   * - Retorna solo membresías activas
   * - Indica cuál es el contexto activo actual
   * - ADR-026: organizationId viene del servidor (sesión), no del cliente
   */
  @Get()
  listContexts(@Req() req: Request) {
    try {
      // Obtener identidad del usuario de RequestContext
      const ctx = (req as any).requestContext;
      if (!ctx?.identityId) {
        throw new HttpException("Not authenticated", HttpStatus.UNAUTHORIZED);
      }

      const userId = ctx.identityId;
      const currentOrgId = ctx.organizationId;

      // Obtener membresías del usuario
      const memberships = MOCK_MEMBERSHIPS.get(userId) || [];

      if (memberships.length === 0) {
        throw new HttpException("No active memberships found", HttpStatus.NOT_FOUND);
      }

      // Filtrar activas y mapear respuesta
      const contexts = memberships
        .filter((m) => m.status === "active")
        .map((m) => ({
          membershipId: m.membershipId,
          organizationId: m.organizationId,
          organizationName: m.organizationName,
          role: m.role,
          isActive: m.organizationId === currentOrgId,
        }));

      console.log(`[ContextController] Listed ${contexts.length} contexts for user ${userId}`);

      return {
        contexts,
        activeContext: currentOrgId,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException("Failed to list contexts", HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * POST /api/v1/contexts/actions/activate
   * Cambia el contexto activo a una organización diferente
   *
   * Body: { organizationId: string }
   *
   * Requisitos S-003 / ADR-026:
   * 1. organizationId SOLO puede ser uno donde el usuario tiene membresía
   * 2. El servidor valida (cliente NO tiene autoridad sobre organizationId)
   * 3. Cambiar contexto REVALIDA permisos (no otorga nuevos)
   * 4. Actualiza session.organizationId en RequestContext
   */
  @Post("actions/activate")
  activateContext(
    @Body() body: { organizationId: string },
    @Req() req: Request,
  ) {
    try {
      const ctx = (req as any).requestContext;
      if (!ctx?.identityId) {
        throw new HttpException("Not authenticated", HttpStatus.UNAUTHORIZED);
      }

      const { organizationId } = body;
      if (!organizationId) {
        throw new HttpException(
          "organizationId is required",
          HttpStatus.BAD_REQUEST,
        );
      }

      const userId = ctx.identityId;
      const previousOrgId = ctx.organizationId;

      // ===== ADR-026: Server validates membership =====
      // El cliente NUNCA puede cambiar a organizationId arbitrario
      // El servidor valida que el usuario tiene membresía activa en esa org

      const memberships = MOCK_MEMBERSHIPS.get(userId) || [];
      const targetMembership = memberships.find(
        (m) => m.organizationId === organizationId && m.status === "active",
      );

      if (!targetMembership) {
        console.warn(
          `[ContextController] User ${userId} tried to activate unauthorized org ${organizationId}`,
        );
        throw new HttpException(
          "You do not have access to this organization",
          HttpStatus.FORBIDDEN,
        );
      }

      // ===== Cambiar contexto y revalidar permisos =====
      // Actualizar RequestContext (sesión en memoria)
      ctx.organizationId = organizationId;
      ctx.membershipId = targetMembership.membershipId;
      ctx.role = targetMembership.role;

      console.log(
        `[ContextController] User ${userId} switched from ${previousOrgId} to ${organizationId}`,
      );

      // En VS-01 real:
      // - Aquí se registraría audit_event de tipo ContextSwitched
      // - Se revalidarían todos los permisos del usuario en el nuevo contexto
      // - Se verificaría que el usuario aún puede acceder a recursos del nuevo contexto

      // Retornar nuevo estado
      const contexts = memberships
        .filter((m) => m.status === "active")
        .map((m) => ({
          membershipId: m.membershipId,
          organizationId: m.organizationId,
          organizationName: m.organizationName,
          role: m.role,
          isActive: m.organizationId === organizationId,
        }));

      return {
        success: true,
        message: `Context switched to ${targetMembership.organizationName}`,
        activeContext: organizationId,
        previousContext: previousOrgId,
        contexts,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        "Failed to activate context",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
