/**
 * Middleware de RequestContext — ADR-026, ADR-042.
 * Inyecta contexto de tenant desde cookie de sesión, crea RequestContext.
 * Usa cls-hooked para aislar contexto por request (compatible con async).
 * T-01: SessionService ÚNICO (@vt/auth), provisto por DI desde AuthModule.
 * La sesión que escribe el login OAuth es la misma que se lee aquí.
 *
 * C-02: el contexto sale siempre de la fila de `session` en PostgreSQL. Aquí no se
 * admite ninguna vía por la que el cliente declare su identidad, su organización o
 * su rol — tampoco en desarrollo, porque la imagen de la API arranca con
 * NODE_ENV=development y cualquier despliegue heredaría el agujero. ADR-026: el
 * organizationId jamás viaja del cliente como autoridad.
 *
 * Las sesiones de las pruebas E2E se siembran con SessionService.registerFixture,
 * que escribe una fila real y se niega a ejecutarse en producción.
 */
import { Injectable, NestMiddleware, Inject } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { createNamespace } from "cls-hooked";
import type { RequestContext } from "@vt/contracts";
import { SessionService, readSessionCookie, type VTSession } from "@vt/auth";
import { isPlatformAdmin } from "../db/platform-admin.repository";

export const requestContextNamespace = createNamespace<RequestContext>("request-context");

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(@Inject(SessionService) private readonly sessionService: SessionService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const correlationId = randomUUID();
    (req as any).correlationId = correlationId;

    const sid = readSessionCookie(req.headers.cookie);

    const attach = (session?: VTSession, platformAdmin = false) => {
      if (session) {
        const ctx: RequestContext = {
          requestId: randomUUID(),
          correlationId,
          identityId: session.identityId,
          membershipId: session.membershipId ?? "",
          organizationId: session.organizationId ?? "",
          displayName: session.displayName,
          role: session.role ?? "",
          scope: [],
          platformAdmin,
        };
        requestContextNamespace.run(() => {
          requestContextNamespace.set("ctx", ctx);
          (req as any).context = ctx;
          next();
        });
        return;
      }
      next();
    };

    if (!sid) {
      attach();
      return;
    }

    this.sessionService
      .getSession(sid)
      .then(async (session) => {
        const platformAdmin = session ? await isPlatformAdmin(session.identityId) : false;
        attach(session, platformAdmin);
      })
      .catch((err) => {
        console.error("RequestContext middleware error:", err instanceof Error ? err.message : "unknown");
        next();
      });
  }
}
