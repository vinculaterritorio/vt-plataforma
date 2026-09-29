/**
 * LoggerMiddleware — T-01, intercepta TODAS las rutas.
 * Registra latencia DESPUÉS del response (status real).
 * Excluye health checks si es muy ruidoso.
 * ADR-042/ADR-026: identityId y organizationId desde RequestContext,
 * jamás del cliente.
 */

import { Injectable, NestMiddleware } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { LoggerService } from "./logger.service";
import { requestContextNamespace } from "../../request-context/request-context.middleware";
import type { RequestContext } from "@vt/contracts";
import { caminoSinDatos, patronSinMetodo } from "./linea-de-error";

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private readonly logger = new LoggerService();

  use(req: Request, res: Response, next: NextFunction) {
    /*
     * AQUÍ NO SE PUEDE USAR `req.path`. MEDIDO, 07-09-2026.
     *
     * Este middleware se registra con `forRoutes("*")`, y Nest lo monta en
     * Express como `app.use("/*", mw)`. Para Express eso es un PUNTO DE MONTAJE:
     * dentro de `use()` la ruta ya está consumida y las propiedades quedan así
     * —sonda puesta en este mismo sitio, pidiendo /api/v1/health/live—:
     *
     *   originalUrl = /api/v1/health/live
     *   baseUrl     = /api/v1/health/live
     *   url         = /
     *   path        = /            ← siempre, para TODAS las peticiones
     *
     * O sea que la exclusión de salud que traía el merge —`req.path === "/health"
     * || req.path === "/api/v1/health"`— no excluía nada: `"/"` no es igual a
     * ninguna de las dos. Y cambiarlo a `startsWith` tampoco arregla nada, que
     * es lo que parecía a simple vista: `"/"` empieza por "/" pero no por
     * "/health". Se comprobó con las cuatro rutas y las cuatro seguían dejando
     * su línea. El defecto no estaba en el operador, estaba en la propiedad.
     *
     * `originalUrl` es la única que sobrevive al montaje. Se le corta la cadena
     * de consulta porque una sonda con `?probe=1` no deja de ser una sonda —y
     * porque una consulta puede traer datos que no queremos en el log.
     *
     * Desde #278 hay prueba del REGISTRO (`logger-sin-datos.test.ts`: código y
     * patrón, nunca mensaje ni camino real). La exclusión de salud sigue sin
     * prueba propia.
     */
    const ruta = (req.originalUrl || req.url || "").split("?")[0] ?? "";

    // Las sondas de salud no se registran: llegan cada pocos segundos y para
    // siempre, así que ahogarían cualquier otra línea del log. Son TRES rutas y
    // no una: `/health` (el alias), `/health/live` y `/health/ready`.
    if (ruta.startsWith("/health") || ruta.startsWith("/api/v1/health")) {
      next();
      return;
    }

    const startTime = Date.now();
    const originalSend = res.send;
    const logger = this.logger;

    res.send = function (data: any) {
      const latencyMs = Date.now() - startTime;
      const status = res.statusCode;

      // Acceder al contexto de RequestContext
      const ctx: RequestContext | undefined = requestContextNamespace.get("ctx");

      logger.logOperation({
        timestamp: new Date().toISOString(),
        correlationId: (req as any).correlationId || "",
        organizationId: ctx?.organizationId ?? null,
        userId: ctx?.identityId ?? null,
        method: req.method,
        // El PATRÓN de la ruta (`/api/v1/needs/:id`), no el camino real (#278).
        // El camino lleva ids y lo que quien llama quiera poner —un correo en
        // un parámetro—. Cuando no hubo ruta resuelta (404, cuerpo rechazado)
        // se registra el camino reducido: palabras y versión, y `:param` en
        // cualquier otro tramo. La exclusión de salud de arriba sigue mirando
        // `originalUrl`, que es lo único que sobrevive al montaje; eso no se
        // escribe en ningún sitio.
        endpoint: patronSinMetodo(req) ?? caminoSinDatos(ruta),
        status,
        latencyMs,
        // El CÓDIGO del envelope y no su mensaje (#278, data/privacidad.md §2):
        // el mensaje de un 4xx puede repetir lo que la persona escribió.
        errorCode: status >= 400 ? extraerCodigoDeError(data) : null,
      });

      return originalSend.call(this, data);
    };

    next();
  }
}

/**
 * El `error.code` del envelope VT_*, validado por forma; `null` si la respuesta
 * no es un envelope o el código no tiene forma de código. Nunca el mensaje.
 */
function extraerCodigoDeError(data: unknown): string | null {
  let cuerpo = data;
  if (typeof cuerpo === "string") {
    try {
      cuerpo = JSON.parse(cuerpo);
    } catch {
      return null;
    }
  }
  const code = (cuerpo as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code) ? code : null;
}
