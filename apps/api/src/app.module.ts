/**
 * AppModule — configuración principal de NestJS.
 * Registra middleware de RequestContext, guards de policy, controladores.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 */
import { Module, MiddlewareConsumer, NestModule, ExceptionFilter, Catch, ArgumentsHost } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { Response } from "express";
import { randomUUID } from "crypto";
import { RequestContextMiddleware } from "./request-context";
import { LoggerMiddleware } from "./common/logging";
import { PolicyGuard } from "./guards/policy.guard";
import { AuthModule } from "./modules/auth/auth.module";
import { AdminModule } from "./modules/admin/admin.module";
import { SessionController } from "./controllers/session.controller";
import { ContextController } from "./controllers/context.controller";
import { NeedsController } from "./controllers/needs.controller";
import { ChallengesController } from "./controllers/challenges.controller";
import { AuditController } from "./controllers/audit.controller";
import { AdminMembershipsController } from "./controllers/admin-memberships.controller";
import { PlatformAdminController } from "./controllers/platform-admin.controller";
import { IndicatorsController } from "./controllers/indicators.controller";
import { DocumentsController } from "./controllers/documents.controller";
import { HealthController } from "./controllers/health.controller";
import { DomainError } from "@vt/contracts";

/**
 * Filtro de excepciones global — envelope de error VT_*.
 * Convención B3 §30-31: códigos estables, sin stack ni SQL.
 */
const STATUS_TO_CODE: Record<number, string> = {
  400: "VT_VALIDATION_FAILED",
  401: "VT_AUTH_REQUIRED",
  403: "VT_AUTH_FORBIDDEN",
  404: "VT_NOT_FOUND",
  405: "VT_CONFLICT",
  409: "VT_CONFLICT",
  // GD1a-H2: payload sobre el límite → código del CONTRATO (el enum del
  // OpenAPI no tiene PAYLOAD_TOO_LARGE; no se inventan códigos).
  413: "VT_VALIDATION_FAILED",
  500: "VT_INTERNAL_ERROR",
  503: "VT_SERVICE_UNAVAILABLE",
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<any>();

    let status = 500;
    let code = "VT_CONFLICT";
    let message = "Error interno del servidor.";

    if (exception instanceof DomainError) {
      status =
        exception.code === "VT_NOT_FOUND"
          ? 404
          : exception.code === "VT_NEED_ALREADY_CONVERTED" || exception.code === "VT_CONFLICT"
            ? 409
            : exception.code === "VT_VALIDATION_FAILED"
              ? 400
              : exception.code === "VT_AUTH_REQUIRED"
                ? 401
                : exception.code === "VT_AI_PROVIDER_UNAVAILABLE"
                  ? 503
                  : 403;
      code = exception.code;
      message = exception.message;
    } else if (exception.response) {
      // Excepciones de NestJS (BadRequestException, NotFoundException, etc.)
      status = exception.getStatus?.() || 500;
      const exceptionResponse = exception.getResponse?.();

      if (typeof exceptionResponse === "object" && exceptionResponse !== null) {
        const errorObj = exceptionResponse as Record<string, any>;
        if (errorObj.error?.code) {
          code = errorObj.error.code;
          message = errorObj.error.message || message;

          // R-07: VT_AUTH_REQUIRED retorna 401, no 400
          if (code === "VT_AUTH_REQUIRED") {
            status = 401;
          }
          // R-03: VT_CONTEXT_INVALID retorna 403
          else if (code === "VT_CONTEXT_INVALID") {
            status = 403;
          }
        } else {
          code = STATUS_TO_CODE[status] ?? "VT_CONFLICT";
          message = errorObj.message || message;
        }
      } else if (typeof exceptionResponse === "string") {
        // HttpException("texto", status): el código sale del status, no se
        // degrada a VT_CONFLICT genérico (un 401 jamás debe decir "conflicto").
        code = STATUS_TO_CODE[status] ?? "VT_CONFLICT";
        message = exceptionResponse;
      }
    } else if (exception.message) {
      message = exception.message;
    }

    const correlationId = request.correlationId || randomUUID();

    // El callback OIDC es navegación del browser (Accept: text/html). Un JSON 403
    // deja la pantalla en crudo. Los tests de API piden */* y siguen recibiendo envelope.
    const accept = String(request.headers?.accept ?? "");
    const ruta = String(request.originalUrl ?? request.url ?? "");
    const esNavegador = accept.includes("text/html");
    const esRetornoOidc = ruta.includes("/auth/callback") || ruta.includes("/auth/login");
    if (esNavegador && esRetornoOidc && status >= 400) {
      const appBase = (process.env.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
      const reason =
        status === 403 || code === "VT_AUTH_FORBIDDEN"
          ? "VT_AUTH_NO_MEMBERSHIP"
          : status === 401
            ? "VT_AUTH_STATE_INVALID"
            : "VT_AUTH_PROVIDER_ERROR";
      response.redirect(302, `${appBase}/login?reason=${encodeURIComponent(reason)}`);
      return;
    }

    response.status(status).json({
      error: {
        code,
        message,
        correlationId,
        details: [],
      },
    });
  }
}

@Module({
  imports: [AuthModule, AdminModule],
  controllers: [
    HealthController,
    SessionController,
    ContextController,
    NeedsController,
    ChallengesController,
    AuditController,
    // R-2: mantenedor de membresías de la org del contexto (membership.manage).
    AdminMembershipsController,
    PlatformAdminController,
    IndicatorsController,
    // GD-1a: documentos adjuntos a la necesidad (file_asset, 0007).
    DocumentsController,
  ] as any,
  providers: [
    // T-07: PolicyGuard registrado GLOBAL de verdad (antes era provider muerto).
    // Handlers sin @RequirePolicy (auth/session/contexts) pasan sin evaluación;
    // los de dominio exigen contexto activo (roles.md §2, regla honesta).
    { provide: APP_GUARD, useClass: PolicyGuard },
    // T-01: filtro global registrado de verdad (antes estaba definido y muerto).
    // R-07: VT_AUTH_REQUIRED → 401 · R-03: VT_CONTEXT_INVALID → 403.
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // T-01: RequestContext PRIMERO (inyecta organizationId/userId)
    consumer
      .apply(RequestContextMiddleware)
      .forRoutes("*")
      // T-01: Logger DESPUÉS (accede a RequestContext para registrar organizationId/userId)
      .apply(LoggerMiddleware)
      .forRoutes("*");
  }
}
