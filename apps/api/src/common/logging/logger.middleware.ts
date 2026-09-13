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
     * ESTO NO LO MIDE NINGUNA PRUEBA: `LoggerMiddleware` no aparece en ningún
     * .test.ts del repositorio (medido con grep sobre apps, packages y scripts).
     * Entra sin red.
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
        // La misma `ruta` de arriba y no `req.path`. Aquí `req.path` SÍ da el
        // camino completo —para cuando corre este `send`, la petición ya está
        // dentro del router del controlador—, pero que el filtro y el registro
        // midieran propiedades distintas es justo lo que dejó pasar el defecto:
        // el log decía "/api/v1/health/live" mientras el filtro veía "/".
        endpoint: ruta,
        status,
        latencyMs,
        errorMessage: status >= 400 ? extractErrorMessage(data) : null,
      });

      return originalSend.call(this, data);
    };

    next();
  }
}

function extractErrorMessage(data: any): string | null {
  if (!data) return null;

  // Intenta parsear si es string JSON
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }

  if (typeof data === "object") {
    // Envelope VT_*
    if (data.error?.code && data.error?.message) {
      return data.error.message;
    }
    // Fallback a message
    if (data.message) {
      return data.message;
    }
  }

  return null;
}
