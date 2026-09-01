/**
 * Guard de política de acceso — ADR-068, T-07.
 * Especificación: VT-SEC-API-001, VT-IAM-RF-011, VT-ES-0015.
 *
 * Evalúa sobre `req.context` (inyectado por RequestContextMiddleware desde la
 * cookie de sesión — jamás del cliente, ADR-026):
 *   1. Sin identidad → 401 VT_AUTH_REQUIRED.
 *   2. Policy de dominio sin contexto activo válido → 403 VT_CONTEXT_INVALID.
 *
 * REGLA HONESTA (data/roles.md §2): en VS-01 cualquier membresía ACTIVA del
 * contexto puede crear/ver/convertir en SU organización. Este guard NO
 * diferencia permisos por rol (`gestor_institucional` vs `gestor_regional` vs
 * `representante_empresarial`): la visibilidad ST / admisibilidad / permisos
 * finos por rol son P-05 (pregunta abierta del dueño) y NO se inventan aquí.
 * Lo que sí se exige: que el rol del contexto pertenezca al catálogo canónico
 * (roles.md §1, CHECK físico en 0004) — un contexto con rol fuera de catálogo
 * es un contexto inválido, no un permiso distinto.
 *
 * El aislamiento por organización lo garantiza RLS (0003, ADR-042); este guard
 * garantiza que ninguna operación de dominio llegue al servicio sin contexto.
 */
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { RequestContext } from "@vt/contracts";

export const REQUIRE_POLICY = "vt:policy";

/** Declara la política exigida por un handler: `@RequirePolicy("need.create")`. */
export const RequirePolicy = (policy: DomainPolicy) => SetMetadata(REQUIRE_POLICY, policy);

/** Políticas de dominio VS-01: exigen contexto de organización activo. */
const DOMAIN_POLICIES = [
  "need.create",
  "need.view",
  "need.convert",
  "challenge.view",
  "audit.view",
  "membership.manage",
] as const;
export type DomainPolicy = (typeof DOMAIN_POLICIES)[number];

/**
 * PROPUESTA operativa R-2 (gobernanza/OBJETIVO_SAAS.md R-2) — ratificable por
 * el dueño, primera diferenciación por rol del catálogo. NO es P-05 (no toca
 * visibilidad ST / admisibilidad / bandejas): decide únicamente QUIÉN
 * administra membresías de SU propia organización. Regla propuesta: los
 * gestores (institucional y regional) administran; `representante_empresarial`
 * no. Si el dueño decide otra matriz, este set es el único punto a tocar.
 */
const MEMBERSHIP_ADMIN_ROLES = ["gestor_institucional", "gestor_regional"] as const;

/** Catálogo canónico de membership.role (roles.md §1 = CHECK 0004). */
const ROLE_CATALOG = [
  "gestor_institucional",
  "gestor_regional",
  "representante_empresarial",
] as const;

@Injectable()
export class PolicyGuard implements CanActivate {
  // @Inject explícito: tsx/esbuild no emite design:paramtypes (igual que
  // RequestContextMiddleware con SessionService) — sin esto, reflector llega undefined.
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPolicy = this.reflector.get<string>(REQUIRE_POLICY, context.getHandler());
    if (!requiredPolicy) return true; // Handler sin policy (auth/session/contexts operan pre-contexto)

    const req = context.switchToHttp().getRequest<{
      context?: RequestContext;
      correlationId?: string;
    }>();
    const ctx = req.context;
    const correlationId = req.correlationId || "";

    // 1. Identidad: sin sesión no hay evaluación posible.
    if (!ctx?.identityId) {
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Sesión requerida.",
          correlationId,
        },
      });
    }

    // Fail-closed: una policy que no está en el catálogo es un error de
    // configuración, no un permiso implícito.
    if (!(DOMAIN_POLICIES as readonly string[]).includes(requiredPolicy)) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: "No tienes permiso para esta acción.",
          correlationId,
        },
      });
    }

    // 2. Contexto activo con membresía real: organizationId + membershipId +
    //    rol del catálogo. Falta cualquiera → el contexto no habilita dominio.
    //    (Regla honesta roles.md §2: NO se mira CUÁL rol es — eso es P-05.)
    const hasActiveContext =
      Boolean(ctx.organizationId) &&
      Boolean(ctx.membershipId) &&
      (ROLE_CATALOG as readonly string[]).includes(ctx.role);

    if (!hasActiveContext) {
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "Activa un contexto para continuar.",
          correlationId,
        },
      });
    }

    // 3. membership.manage: única policy que hoy mira CUÁL rol es (PROPUESTA
    //    R-2, ver MEMBERSHIP_ADMIN_ROLES). Mensaje sin PII ni detalles internos.
    if (
      requiredPolicy === "membership.manage" &&
      !(MEMBERSHIP_ADMIN_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: "Tu rol no permite administrar membresías.",
          correlationId,
        },
      });
    }

    return true;
  }
}
