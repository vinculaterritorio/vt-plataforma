/**
 * Middleware de RequestContext — ADR-026, ADR-042.
 * Inyecta contexto de tenant desde cookie de sesión, crea RequestContext.
 * Usa cls-hooked para aislar contexto por request (compatible con async).
 */
import { Injectable, NestMiddleware } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { createNamespace } from "cls-hooked";
import type { RequestContext } from "@vt/contracts";

export const requestContextNamespace = createNamespace<RequestContext>("request-context");

/**
 * Mock de sesión para VS-01 (AUTH0 es CODE-05, bloqueo A6).
 * La cookie vt_sid mapea a sesión fake con identityId, membershipId, etc.
 */
type MockSession = {
  identityId: string;
  membershipId: string;
  organizationId: string;
  displayName: string;
  role: string;
};

const mockSessions = new Map<string, MockSession>();

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const correlationId = randomUUID();

    requestContextNamespace.run(() => {
      try {
        // Extraer cookie vt_sid
        const cookie = req.headers.cookie ?? "";
        const sidMatch = /vt_sid=([a-f0-9-]+)/.exec(cookie);
        const sid = sidMatch?.[1];

        if (sid && mockSessions.has(sid)) {
          const session = mockSessions.get(sid)!;

          const ctx: RequestContext = {
            requestId: randomUUID(),
            correlationId,
            identityId: session.identityId,
            membershipId: session.membershipId,
            organizationId: session.organizationId,
            role: session.role,
            scope: [],
          };

          requestContextNamespace.set("ctx", ctx);
          (req as any).context = ctx;
        }

        (req as any).correlationId = correlationId;
        next();
      } catch (err) {
        console.error("RequestContext middleware error:", err);
        next();
      }
    });
  }

  /**
   * Registra una sesión fake para pruebas/demo.
   * Usado por endpoint POST /contexts/actions/activate.
   */
  static registerSession(sid: string, session: MockSession) {
    mockSessions.set(sid, session);
  }

  /**
   * Obtiene sesión registrada (para tests).
   */
  static getSession(sid: string): MockSession | undefined {
    return mockSessions.get(sid);
  }

  /**
   * Limpia sesiones (para tests).
   */
  static clearSessions() {
    mockSessions.clear();
  }
}
