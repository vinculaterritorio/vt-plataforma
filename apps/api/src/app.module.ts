/**
 * AppModule — configuración principal de NestJS.
 * Registra middleware de RequestContext, guards de policy, controladores.
 * ADR-068: NestJS 10+ reemplaza Node.js nativo de demo (L-033).
 */
import { Module, MiddlewareConsumer, NestModule, ExceptionFilter, Catch, ArgumentsHost } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { Response } from "express";
import { RequestContextMiddleware } from "./request-context";
import { correlacionDeLaPeticion } from "./request-context/request-context.middleware";
import { LimiteDePeticionesMiddleware } from "./guards/limite-de-peticiones.middleware";
import { LoggerMiddleware } from "./common/logging";
import { lineaDeError } from "./common/logging/linea-de-error";
import { errorDeCuerpo, type ErrorDeCuerpo } from "./common/errores-de-cuerpo";
import { PolicyGuard } from "./guards/policy.guard";
import { IdempotenciaInterceptor } from "./interceptors/idempotencia.interceptor";
import { TextoSinMarcasPipe } from "./common/texto-sin-marcas.pipe";
import { AuthModule } from "./modules/auth/auth.module";
import { SessionController } from "./controllers/session.controller";
import { ContextController } from "./controllers/context.controller";
import { NeedsController } from "./controllers/needs.controller";
import { CanalTerritorialController } from "./controllers/canal-territorial.controller";
import { ChallengesController } from "./controllers/challenges.controller";
import { ProjectsController, ProjectItemsController } from "./controllers/projects.controller";
import { OrganizationsController } from "./controllers/organizations.controller";
import { TerritorioController } from "./controllers/territorio.controller";
import { DatosPersonalesController } from "./controllers/datos-personales.controller";
import { UnitsController } from "./controllers/units.controller";
import { ExportsController } from "./controllers/exports.controller";
import { PortabilidadController } from "./controllers/portabilidad.controller";
import { IncidentsController } from "./controllers/incidents.controller";
import { HealthController } from "./controllers/health.controller";
import { BandejaController } from "./controllers/bandeja.controller";
import { BusquedaController } from "./controllers/busqueda.controller";
import { NetworkController } from "./controllers/network.controller";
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
import { RegionalObservationController } from "./controllers/regional-observation.controller";
import { AnalyticsController } from "./controllers/analytics.controller";
import { IndicatorsController } from "./controllers/indicators.controller";
import { DocumentsController } from "./controllers/documents.controller";
import { TestSessionController, hayAcunacionDePruebas } from "./controllers/test-session.controller";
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
    // Sólo los DomainError traen `details` (nombres de campo, nunca valores).
    let details: ReadonlyArray<Record<string, string>> = [];
    // Uno solo, calculado antes de nada: el log y la respuesta tienen que citar
    // EL MISMO. Antes el log de un error no controlado escribía «-» si faltaba
    // y la respuesta inventaba otro, así que no se podían cruzar (#278).
    const correlationId: string = request.correlationId || correlacionDeLaPeticion(request);
    let cuerpo: ErrorDeCuerpo | null;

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
        // Misma degradación controlada que structure-with-ai (VT-AI-ARCH-003):
        // la IA no está; se puede seguir trabajando a mano.
        VT_AI_PROVIDER_UNAVAILABLE: 503,
      };
      status = POR_CODIGO[exception.code] ?? 403;
      code = exception.code;
      message = exception.message;
      details = exception.details ?? [];
    } else if ((cuerpo = errorDeCuerpo(exception, request))) {
      // Cuerpo demasiado grande, JSON roto, codificación no admitida: un error
      // del CLIENTE que se rechaza antes de llegar a ningún controlador. El
      // demasiado grande era un 500 y el JSON roto un 400 con el mensaje del
      // analizador en inglés (#278, QA de #219). Va ANTES de la rama de
      // HttpException porque Nest ya convirtió el JSON roto en una
      // BadRequestException. Ver `common/errores-de-cuerpo.ts`.
      status = cuerpo.status;
      code = "VT_VALIDATION_FAILED";
      message = cuerpo.message;
      console.warn(
        `[error-de-cuerpo] ${lineaDeError(exception, request, { code, status, correlationId, causa: cuerpo.tipo })}`,
      );
    } else if (exception?.response) {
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
    } else {
      // `else` a secas, no `else if (exception.message)` (#278, H-B): un throw
      // SIN mensaje —`new Error()`, un objeto, una cadena vacía, `undefined`—
      // no entraba en ninguna rama, salía 500 con código VT_CONFLICT y sin una
      // línea de log. Toda excepción que no es de dominio ni HTTP es no
      // controlada, lleve mensaje o no.
      //
      // Excepcion no controlada. NO se propaga su mensaje: el de PostgreSQL trae
      // nombres de tabla y de restriccion, y el contrato exige "Sin stack traces,
      // SQL ni rutas internas (B3 s32)". Y tampoco se registra (#278): el mensaje
      // de pg repite valores de la fila (un correo en `Key (email)=(…)`). Al log
      // van código, SQLSTATE, clase, estado, patrón de ruta y correlationId; al
      // cliente, el genérico con el mismo correlationId para poder cruzarlo.
      //
      // Y el codigo sale del status: un 500 etiquetado VT_CONFLICT le decia al
      // cliente "conflicto", que es un 409 y sugiere reintentar con otros datos.
      code = STATUS_TO_CODE[status] ?? code;
      console.error(
        `[error-no-controlado] ${lineaDeError(exception, request, { code, status, correlationId })}`,
      );
    }

    /*
     * El «Cannot GET /api/v1/…» de Express no es un mensaje para una persona.
     *
     * Una ruta que no existe llega aquí como `NotFoundException` con el texto
     * por defecto de Express: `Cannot GET /api/v1/admin/users`. `STATUS_TO_CODE`
     * le pone el código correcto y deja el mensaje tal cual, así que salía a
     * producción en inglés y repitiendo la ruta cruda (#177). CLAUDE.md prohíbe
     * expresamente los mensajes y códigos sin traducción.
     *
     * Se sustituye SÓLO esa forma exacta. Un 404 de dominio —«esa necesidad no
     * existe»— ya trae su texto escrito y no se toca: lo que se reemplaza es el
     * relleno del framework, no el del producto.
     */
    if (status === 404 && /^Cannot [A-Z]+ \//.test(message)) {
      message = "Esa dirección no existe en el API. Revisa la ruta y vuelve a intentarlo.";
    }

    /*
     * SI LA RESPUESTA YA SALIO, ESCRIBIR OTRA VEZ MATA EL PROCESO.
     *
     * Anadido el 09-09-2026 tras tumbar el API usandolo. `response.json()` sobre
     * una respuesta ya enviada lanza `ERR_HTTP_HEADERS_SENT` DESDE DENTRO del
     * filtro, y un throw aqui no lo recoge nadie: Node se lleva el proceso
     * entero, con todas las peticiones en vuelo de todos los demas. Medido:
     * cambiar de organizacion por segunda vez desde la interfaz bastaba
     * (`idempotencia-respuesta-propia.test.ts` reproduce la cadena completa).
     *
     * Que un error llegue tarde -despues de que el handler haya respondido- es
     * raro pero legitimo: pasa con `@Res()`, con streams y con cualquier trabajo
     * posterior al envio. Lo que no puede pasar es que el precio sea el
     * servidor. Aqui la peticion ya tiene su respuesta; lo unico que queda por
     * hacer es DEJAR CONSTANCIA, que si no el fallo desaparece sin rastro.
     *
     * No se intenta cambiar el estado: los encabezados ya viajaron y `status()`
     * sobre una respuesta enviada no llega a ningun sitio. Mentiria el log sin
     * cambiar nada en el cable.
     */
    if (response.headersSent) {
      // Sin mensaje (#278): aquí llega cualquier excepción, también las que
      // llevan valores de la petición. `status` es el que se pretendía enviar.
      console.error(
        `[error-tras-responder] ${lineaDeError(exception, request, { code, status, correlationId })}`,
      );
      // `writableEnded` y no `headersSent`: si el cuerpo se quedo a medias hay
      // que cerrarlo o el cliente espera hasta el timeout, pero cerrar dos veces
      // vuelve a lanzar y estariamos en el mismo sitio.
      if (!response.writableEnded) response.end();
      return;
    }

    // Si el middleware de contexto no llegó a correr —el lector del cuerpo
    // rechaza antes—, la cabecera no está: se pone aquí, con el mismo id del
    // envelope, para que quien reporte el fallo tenga qué citar (#278).
    if (typeof response.getHeader === "function" && !response.getHeader("X-Correlation-Id")) {
      response.setHeader("X-Correlation-Id", correlationId);
    }

    response.status(status).json({
      error: {
        code,
        message,
        correlationId,
        details,
      },
    });
  }
}

@Module({
  imports: [AuthModule],
  controllers: [
    TerritorioController,
    RegionalObservationController,
    AnalyticsController,
    DatosPersonalesController,
    SessionController,
    ContextController,
    NeedsController,
    CanalTerritorialController,
    ChallengesController,
    ProjectsController,
    ProjectItemsController,
    OrganizationsController,
    UnitsController,
    ExportsController,
    PortabilidadController,
    IncidentsController,
    HealthController,
    BandejaController,
    BusquedaController,
    NetworkController,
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
    /*
     * `POST /api/v1/test/session` — acuñación de sesión para las pruebas de
     * navegador. Llega con el merge del 07-09-2026 y SE CONSERVA por decisión
     * del dueño (07-09-2026), en contra de la recomendación del análisis, que
     * pedía reescribir los cinco specs del remoto sobre `entrarComo`.
     *
     * NO SE REGISTRA EN PRODUCCIÓN, y el guardia es este `NODE_ENV` y no el
     * `throw` del constructor del controlador. La diferencia importa: un
     * controlador registrado que revienta al construirse tumba el arranque
     * ENTERO de la aplicación —`NestFactory.create` instancia todo antes de
     * escuchar—, así que el mismo despiste que hoy da 404 daría una API que no
     * levanta. Aquí la ruta simplemente no existe.
     *
     * LO QUE ESTE ARCHIVO NO DECIDE: el secreto compartido por cabecera. Vive en
     * `test-session.controller.ts` y es el que distingue «no configurado» (404,
     * la ruta no está) de «cabecera equivocada» (403). Se deja ahí, y no aquí,
     * para que las dos respuestas salgan del MISMO sitio y se puedan probar por
     * los dos lados en un solo archivo. Si esa comprobación no llega, lo que
     * queda registrado en desarrollo y en la suite es acuñación de sesión sin
     * OAuth: mucho menos que el `test-routes.ts` que se borró —aquí la identidad
     * tiene que existir ya en `authentication_identity` y el rol no se elige
     * desde el cuerpo—, pero sigue siendo una puerta.
     */
    ...(hayAcunacionDePruebas() ? [TestSessionController] : []),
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
    // #219 (VT-07): ningún cuerpo JSON con marcas HTML ejecutables llega a un
    // servicio. Global por la misma razón que la idempotencia: por ruta, la
    // ruta siguiente nace sin protección (fue lo que pasó con el PATCH).
    { provide: APP_PIPE, useClass: TextoSinMarcasPipe },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // El orden manda: el límite cuenta la IDENTIDAD, y la identidad la resuelve
    // el middleware de contexto. Al revés, todo se contaría por IP y una oficina
    // entera detrás de un NAT compartiría cupo.
    //
    // El registro operacional (VT-NFR-OBS-001) va DESPUÉS de los dos, por el
    // mismo motivo: lee `organizationId` e `identityId` del contexto, y antes de
    // `RequestContextMiddleware` ese contexto está vacío — registraría todas las
    // peticiones sin dueño.
    //
    // CONSECUENCIA ASUMIDA, NO DESCUIDO: con el límite delante, las peticiones
    // que él corta (429) no llegan al registro y no dejan línea. Se prefiere así
    // —quien te está inundando es justo quien más líneas generaría, y el registro
    // dejaría de servir para leer nada— sabiendo que el precio es no ver los 429
    // en el log operacional. El día que haga falta verlos, el sitio es el propio
    // `LimiteDePeticionesMiddleware`, contándolos, no invertir este orden.
    consumer
      .apply(RequestContextMiddleware, LimiteDePeticionesMiddleware)
      .forRoutes("*")
      .apply(LoggerMiddleware)
      .forRoutes("*");
  }
}
