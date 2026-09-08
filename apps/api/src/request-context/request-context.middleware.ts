/**
 * Middleware de RequestContext — ADR-026, ADR-042.
 * Inyecta contexto de tenant desde cookie de sesión, crea RequestContext.
 * Usa cls-hooked para aislar contexto por request (compatible con async).
 * T-01: SessionService ÚNICO (@vt/auth), provisto por DI desde AuthModule.
 * La sesión que escribe el login OAuth es la misma que se lee aquí.
 *
 * E2E Testing (dev mode): sesiones "mock-test-*" sin lookup en BD.
 */
import { Injectable, NestMiddleware, Inject } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { createNamespace } from "cls-hooked";
import type { RequestContext } from "@vt/contracts";
import { SessionService, readSessionCookie, type VTSession } from "@vt/auth";
import { isPlatformAdmin } from "../db/platform-admin.repository";

export const requestContextNamespace = createNamespace<RequestContext>("request-context");

/** E2E test session store (development mode only). */
export const VT_SESSION_CONFIG = new Map<
  string,
  { identityId: string; displayName: string; membershipId?: string; organizationId?: string; role?: string }
>();

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(@Inject(SessionService) private readonly sessionService: SessionService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const correlationId = randomUUID();
    (req as any).correlationId = correlationId;

    // E2E test session registration via headers (development mode)
    if (process.env.NODE_ENV === "development") {
      const testSid = req.headers["x-vt-test-sid"] as string | undefined;
      if (testSid?.startsWith("mock-test-")) {
        const testIdentity = req.headers["x-vt-test-identity"] as string | undefined;
        if (testIdentity) {
          const testConfig: {
            identityId: string;
            displayName: string;
            membershipId?: string;
            organizationId?: string;
            role?: string;
          } = {
            identityId: testIdentity,
            displayName: (req.headers["x-vt-test-displayname"] as string) || "",
          };
          const membership = req.headers["x-vt-test-membership"] as string | undefined;
          if (membership) testConfig.membershipId = membership;
          const org = req.headers["x-vt-test-organization"] as string | undefined;
          if (org) testConfig.organizationId = org;
          const role = req.headers["x-vt-test-role"] as string | undefined;
          if (role) testConfig.role = role;

          VT_SESSION_CONFIG.set(testSid, testConfig);
        }
      }
    }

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
          sessionId: sid || undefined,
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

    // E2E test session (development mode): "mock-test-*" → skip BD lookup
    if (process.env.NODE_ENV === "development" && sid.startsWith("mock-test-")) {
      const testData = VT_SESSION_CONFIG.get(sid);
      if (testData) {
        const now = Date.now();
        const mockSession: VTSession = {
          identityId: testData.identityId,
          displayName: testData.displayName,
          membershipId: testData.membershipId,
          organizationId: testData.organizationId,
          role: testData.role,
          createdAt: now,
          expiresAt: now + 8 * 3600 * 1000, // 8 horas
        };
        attach(mockSession, false);
        return;
      }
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
