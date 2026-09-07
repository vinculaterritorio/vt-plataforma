/**
 * AppModule — configuración principal de NestJS.
 * Registra middleware de RequestContext, guards de policy, controladores.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 */
import { Module, MiddlewareConsumer, NestModule, ExceptionFilter, Catch, ArgumentsHost } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { Response } from "express";
import { randomUUID } from "crypto";
import { RequestContextMiddleware } from "./request-context";
import { LimiteDePeticionesMiddleware } from "./guards/limite-de-peticiones.middleware";
import { PolicyGuard } from "./guards/policy.guard";
import { IdempotenciaInterceptor } from "./interceptors/idempotencia.interceptor";
import { AuthModule } from "./modules/auth/auth.module";
import { SessionController } from "./controllers/session.controller";
import { ContextController } from "./controllers/context.controller";
import { NeedsController } from "./controllers/needs.controller";
import { ChallengesController } from "./controllers/challenges.controller";
import { ProjectsController, ProjectItemsController } from "./controllers/projects.controller";
import { OrganizationsController } from "./controllers/organizations.controller";
import { UnitsController } from "./controllers/units.controller";
import { ExportsController } from "./controllers/exports.controller";
import { IncidentsController } from "./controllers/incidents.controller";
import { HealthController } from "./controllers/health.controller";
import { BandejaController } from "./controllers/bandeja.controller";
import { BusquedaController } from "./controllers/busqueda.controller";
import { CapabilitiesController } from "./controllers/capabilities.controller";
import { CapabilityTaxonomyController } from "./controllers/capability-taxonomy.controller";
import { MatchingController, MatchItemsController } from "./controllers/matching.controller";
import { IndicatorsM10Controller } from "./controllers/indicators-m10.controller";
import { MeetingsController, MeetingAgreementsController } from "./controllers/meetings.controller";
import { AgreementsController } from "./controllers/agreements.controller";
import { FundingController } from "./controllers/funding.controller";
import { InternshipsController } from "./controllers/internships.controller";
import { KnowledgeController } from "./controllers/knowledge.controller";
import { TrainingController } from "./controllers/training.controller";
import { AuditController } from "./controllers/audit.controller";
import { AdminMembershipsController } from "./controllers/admin-memberships.controller";
import { PlatformAdminController } from "./controllers/platform-admin.controller";
import { IndicatorsController } from "./controllers/indicators.controller";
import { DocumentsController } from "./controllers/documents.controller";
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
      // Tabla y no ternarios anidados: el anidamiento escondia que VT_CONFLICT
      // caia en el 403 por defecto, asi que un conflicto de dominio -"ese
      // proyecto ya esta cerrado"- le decia al cliente "no tienes permiso". Son
      // dos cosas distintas: una se resuelve reintentando con otros datos y la
      // otra no se resuelve. Nadie mas lanzaba VT_CONFLICT como DomainError -los
      // otros 409 van por ConflictException, que conserva su estado-, asi que
      // esto no cambia ninguna respuesta existente.
      const POR_CODIGO: Record<string, number> = {
        VT_NOT_FOUND: 404,
        VT_VALIDATION_FAILED: 400,
        VT_CONFLICT: 409,
        VT_NEED_ALREADY_CONVERTED: 409,
      };
      status = POR_CODIGO[exception.code] ?? 403;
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
      // Excepcion no controlada. NO se propaga su mensaje: el de PostgreSQL trae
      // nombres de tabla y de restriccion, y el contrato exige "Sin stack traces,
      // SQL ni rutas internas (B3 s32)". Se registra entero del lado del servidor
      // y al cliente le llega el generico con su correlationId para poder cruzarlo.
      //
      // Y el codigo sale del status: un 500 etiquetado VT_CONFLICT le decia al
      // cliente "conflicto", que es un 409 y sugiere reintentar con otros datos.
      code = STATUS_TO_CODE[status] ?? code;
      console.error(
        `[error-no-controlado] status=${status} correlationId=${request.correlationId ?? "-"} ` +
          `mensaje=${exception.message}`,
      );
    }

    const correlationId = request.correlationId || randomUUID();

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
  imports: [AuthModule],
  controllers: [
    SessionController,
    ContextController,
    NeedsController,
    ChallengesController,
    ProjectsController,
    ProjectItemsController,
    OrganizationsController,
    UnitsController,
    ExportsController,
    IncidentsController,
    HealthController,
    BandejaController,
    BusquedaController,
    CapabilitiesController,
    CapabilityTaxonomyController,
    MatchingController,
    MatchItemsController,
    IndicatorsM10Controller,
    MeetingsController,
    MeetingAgreementsController,
    AgreementsController,
    FundingController,
    InternshipsController,
    KnowledgeController,
    TrainingController,
    AuditController,
    // R-2: mantenedor de membresías de la org del contexto (membership.manage).
    AdminMembershipsController,
    PlatformAdminController,
    IndicatorsController,
    // GD-1a: documentos adjuntos a la necesidad (file_asset, 0007).
    DocumentsController,
  ],
  providers: [
    // T-07: PolicyGuard registrado GLOBAL de verdad (antes era provider muerto).
    // Handlers sin @RequirePolicy (auth/session/contexts) pasan sin evaluación;
    // los de dominio exigen contexto activo (roles.md §2, regla honesta).
    { provide: APP_GUARD, useClass: PolicyGuard },
    // T-01: filtro global registrado de verdad (antes estaba definido y muerto).
    // R-07: VT_AUTH_REQUIRED → 401 · R-03: VT_CONTEXT_INVALID → 403.
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    // VT-INT-ARCH-004 (P0). Global y no por ruta: una operación repetida es el
    // mismo hecho en cualquier POST, y una lista de rutas se queda corta el día
    // que alguien añada la número once sin acordarse. Sin cabecera
    // `Idempotency-Key` no hace nada, así que estar en todas no cuesta nada.
    { provide: APP_INTERCEPTOR, useClass: IdempotenciaInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // El orden manda: el límite cuenta la IDENTIDAD, y la identidad la resuelve
    // el middleware de contexto. Al revés, todo se contaría por IP y una oficina
    // entera detrás de un NAT compartiría cupo.
    consumer.apply(RequestContextMiddleware, LimiteDePeticionesMiddleware).forRoutes("*");
  }
}
