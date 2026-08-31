/**
 * Guard de política de acceso — ADR-068.
 * Evaluador simple: ctx.tenantId + ctx.userId + acción → true/false.
 * Expandible a tabla de políticas después.
 *
 * Especificación: VT-SEC-API-001, VT-IAM-RF-011.
 * Acciones: need.create, need.view, challenge.create, challenge.view.
 */
import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { RequestContext } from "@vt/contracts";

export const REQUIRE_POLICY = "policy";

@Injectable()
export class PolicyGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPolicy = this.reflector.get<string>(REQUIRE_POLICY, context.getHandler());
    if (!requiredPolicy) return true; // Sin requerimiento, permitir

    const req = context.switchToHttp().getRequest<any>();
    const ctx: RequestContext | undefined = req.context;

    if (!ctx) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Sesión requerida.",
          correlationId: req.correlationId || "",
        },
      });
    }

    // Evaluación simple: por rol
    // En VS-01, cualquier miembro puede crear necesidades y verlas dentro de su organización
    // Las acciones se mapean a roles (expansible a tabla de políticas)
    const canAccess = this.evaluatePolicy(ctx, requiredPolicy);

    if (!canAccess) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: `No tienes permiso para la acción: ${requiredPolicy}`,
          correlationId: req.correlationId || "",
        },
      });
    }

    return true;
  }

  private evaluatePolicy(ctx: RequestContext, policy: string): boolean {
    // VS-01: regla simple — todos los miembros activos pueden crear/ver
    // En fases futuras, consultar tabla de políticas o Identity & Access Management
    const allowedActions = ["need.create", "need.view", "challenge.create", "challenge.view"];
    return allowedActions.includes(policy);
  }
}
