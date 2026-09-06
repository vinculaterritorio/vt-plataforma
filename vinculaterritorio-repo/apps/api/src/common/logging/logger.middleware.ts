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
    // Excluir /api/v1/health si es demasiado ruidoso
    if (req.path === "/health" || req.path === "/api/v1/health") {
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
        endpoint: req.path,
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
