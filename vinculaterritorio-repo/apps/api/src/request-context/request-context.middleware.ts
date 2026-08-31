/**
 * Middleware de RequestContext — ADR-026, ADR-042.
 * Inyecta contexto de tenant desde cookie de sesión, crea RequestContext.
 * Usa cls-hooked para aislar contexto por request (compatible con async).
 * Integración CODE-05: usa SessionService en lugar de mockSessions en-memoria.
 */
import { Injectable, NestMiddleware, Inject, Optional } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { createNamespace } from "cls-hooked";
import type { RequestContext } from "@vt/contracts";
import { SessionService } from "@vt/auth";

export const requestContextNamespace = createNamespace<RequestContext>("request-context");

/**
 * Mock de sesión local para fixtures/demo (cuando SessionService no está disponible).
 * CODE-05: reemplazado por SessionService en endpoints OAuth.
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
  constructor(@Optional() @Inject(SessionService) private sessionService?: SessionService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const correlationId = randomUUID();

    requestContextNamespace.run(() => {
      try {
        // Extraer cookie vt_sid
        const cookie = req.headers.cookie ?? "";
        const sidMatch = /vt_sid=([a-f0-9-]+)/.exec(cookie);
        const sid = sidMatch?.[1];

        if (sid) {
          // Intenta SessionService (si está disponible, código producción)
          if (this.sessionService) {
            const session = this.sessionService.getSession(sid);

            if (session) {
              const ctx: RequestContext = {
                requestId: randomUUID(),
                correlationId,
                identityId: session.identityId,
                membershipId: session.membershipId || "",
                organizationId: session.organizationId || "",
                displayName: session.displayName,
                role: session.role || "",
                scope: [],
              };

              requestContextNamespace.set("ctx", ctx);
              (req as any).context = ctx;
            }
          } else if (mockSessions.has(sid)) {
            // Fallback a mockSessions (fixtures en tests)
            const mockSession = mockSessions.get(sid)!;

            const ctx: RequestContext = {
              requestId: randomUUID(),
              correlationId,
              identityId: mockSession.identityId,
              membershipId: mockSession.membershipId,
              organizationId: mockSession.organizationId,
              displayName: mockSession.displayName,
              role: mockSession.role,
              scope: [],
            };

            requestContextNamespace.set("ctx", ctx);
            (req as any).context = ctx;
          }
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
