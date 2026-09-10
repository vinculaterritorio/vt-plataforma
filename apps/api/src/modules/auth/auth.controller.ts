/**
 * AuthController — endpoints OAuth + sesión BFF
 * Requisito: S-001 (Autenticación y sesión, VT-INT-IAM-001, VT-SEC-API-001)
 * Spec: RFC 6234 (PKCE), OpenID Connect 1.0 Core
 *
 * Endpoints:
 * - GET /api/v1/auth/providers
 * - GET /api/v1/auth/login
 * - GET /api/v1/auth/callback
 * - GET /api/v1/auth/logout
 * - GET /api/v1/auth/status
 */

import { Controller, Get, Post, Req, Res, Query, HttpException, HttpStatus, Inject } from "@nestjs/common";
import { Request, Response } from "express";
import { randomUUID } from "crypto";
import { OAuthService, SessionService, DecodedIdToken, readSessionCookie, withTx } from "@vt/auth";
import { oidcIsLocalMock } from "./oidc.config";
import { isJitProvisioningEnabled, resolveIdentity, resolveOrProvisionIdentity } from "../../db/identity.repository";
import { findActiveMembership, toContextOption } from "../../db/membership.repository";
import { findOrganization, isPlatformAdmin } from "../../db/platform-admin.repository";
import { registrarEventoSesion } from "../audit/audit.service";

function isInfraDbError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  if (!code) return false;
  // PG network/auth/bootstrap failures más comunes en desarrollo local.
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "28P01" ||
    code.startsWith("08")
  );
}

/**
 * Almacenamiento de PKCE en flight (state → verifier).
 * In-process: válido en dev local; en serverless requiere store durable (P-25).
 */
const pkceInFlight = new Map<
  string,
  { codeVerifier: string; state: string; expiresAt: number; redirectTo?: string }
>();

const PKCE_COOKIE = "vt_login";

function parsePkceCookie(cookieHeader: string | undefined): { state: string; codeVerifier: string } | null {
  if (!cookieHeader) return null;
  const part = cookieHeader
    .split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${PKCE_COOKIE}=`));
  if (!part) return null;
  const raw = decodeURIComponent(part.slice(PKCE_COOKIE.length + 1));
  const [state, codeVerifier] = raw.split(".", 2);
  if (!state || !codeVerifier) return null;
  return { state, codeVerifier };
}

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(OAuthService) private readonly oauthService: OAuthService,
    @Inject(SessionService) private readonly sessionService: SessionService
  ) {}

  /**
   * GET /api/v1/auth/providers — modo del IdP para la UI (sin secretos).
   * No exige sesión: la pantalla de acceso pregunta aquí si puede entrar.
   */
  @Get("providers")
  providers() {
    const mock = oidcIsLocalMock();
    const disponible = !mock;
    return {
      mode: mock ? "mock" : "google",
      jitProvisioning: isJitProvisioningEnabled(),
      disponible,
      mecanismos: disponible
        ? [{ id: "google", etiqueta: "Continuar con Google", ruta: "/api/v1/auth/login" }]
        : [],
    };
  }

  /**
   * GET /api/v1/auth/login
   * PKCE + redirect al authorization_endpoint del discovery (Google o mock).
   */
  @Get("login")
  async login(
    @Res() res: Response,
    @Query("redirect_to") redirectTo?: string,
    @Query("login_hint") loginHint?: string,
  ) {
    try {
      const pkce = this.oauthService.generatePKCE();
      const state = this.generateState();
      const inFlight: {
        codeVerifier: string;
        state: string;
        expiresAt: number;
        redirectTo?: string;
      } = {
        codeVerifier: pkce.codeVerifier,
        state,
        expiresAt: Date.now() + 10 * 60 * 1000,
      };
      if (redirectTo?.startsWith("/") && !redirectTo.startsWith("//") && !/[\\\x00-\x20]/.test(redirectTo)) {
        inFlight.redirectTo = redirectTo;
      }
      pkceInFlight.set(state, inFlight);

      const authParams: { state: string; codeChallenge: string; loginHint?: string } = {
        state,
        codeChallenge: pkce.codeChallenge,
      };
      if (oidcIsLocalMock() && loginHint) authParams.loginHint = loginHint;
      const authUrl = await this.oauthService.buildAuthorizeUrl(authParams);

      res.cookie(PKCE_COOKIE, `${state}.${pkce.codeVerifier}`, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 10 * 60 * 1000,
        path: "/api/v1/auth",
      });

      return res.redirect(authUrl);
    } catch (error) {
      console.error("Login error:", error instanceof Error ? error.message : "unknown");
      throw new HttpException(
        "No se pudo iniciar el ingreso. Intenta nuevamente.",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * GET /api/v1/auth/callback?code=...&state=...
   */
  @Get("callback")
  async callback(
    @Req() req: Request,
    @Res() res: Response,
    @Query("code") code?: string,
    @Query("state") state?: string,
    @Query("error") error?: string,
  ) {
    try {
      if (error) {
        console.error("OIDC provider error:", error);
        throw new HttpException(
          "No se pudo completar el ingreso. Intenta nuevamente.",
          HttpStatus.BAD_REQUEST,
        );
      }

      // QA2-01: los fallos del callback hablan español y salen por el filtro
      // global como envelope VT_* — jamás el detalle técnico del proveedor.
      if (!code || !state) {
        throw new HttpException(
          "Falta información del proveedor de identidad. Vuelve a intentar el ingreso.",
          HttpStatus.BAD_REQUEST,
        );
      }

      let pkceData = pkceInFlight.get(state);
      // Consume before any await: retries and concurrent callbacks cannot reuse it.
      pkceInFlight.delete(state);
      if (!pkceData) {
        const cookiePkce = parsePkceCookie(req.headers.cookie);
        if (cookiePkce?.state === state) {
          pkceData = {
            state,
            codeVerifier: cookiePkce.codeVerifier,
            expiresAt: Date.now() + 5 * 60 * 1000,
          };
        }
      }
      if (!pkceData) {
        res.cookie(PKCE_COOKIE, "", {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 0,
          path: "/api/v1/auth",
        });
        throw new HttpException(
          "El intento de ingreso no es válido o ya expiró. Vuelve a intentarlo.",
          HttpStatus.UNAUTHORIZED,
        );
      }

      if (pkceData.expiresAt < Date.now()) {
        pkceInFlight.delete(state);
        res.cookie(PKCE_COOKIE, "", {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 0,
          path: "/api/v1/auth",
        });
        throw new HttpException(
          "El intento de ingreso expiró. Vuelve a intentarlo.",
          HttpStatus.UNAUTHORIZED,
        );
      }

      // R-4/CB-4: intercambio + verificación REAL de firma (JWKS). Un token
      // con firma, issuer, audiencia o expiración inválida NO entra: 401 con
      // mensaje claro; el porqué exacto queda solo en el log del servidor.
      let idToken: DecodedIdToken;
      let sessionTtl: number;
      try {
        const tokens = await this.oauthService.exchangeCodeForToken(code, pkceData.codeVerifier);
        idToken = await this.oauthService.verifyIdToken(tokens.id_token);
        sessionTtl = tokens.expires_in;
      } catch (err) {
        console.error(
          "OIDC token exchange/verify failed:",
          err instanceof Error ? err.message : "unknown",
        );
        throw new HttpException(
          "No pudimos validar tu identidad con el proveedor. Vuelve a intentar el ingreso.",
          HttpStatus.UNAUTHORIZED,
        );
      }

      const claims: { email?: string; name?: string; emailVerified?: boolean } = {};
      if (idToken.email) claims.email = idToken.email;
      if (idToken.name) claims.name = idToken.name;
      if (idToken.emailVerified) claims.emailVerified = true;

      let identity;
      try {
        identity = await resolveOrProvisionIdentity(idToken.sub, claims);
      } catch (err) {
        if (isInfraDbError(err)) {
          throw new HttpException(
            "No se pudo completar el ingreso porque la base de datos no está disponible.",
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        }
        throw err;
      }

      if (!identity) {
        throw new HttpException(
          "Tu cuenta no tiene acceso a VinculaTerritorio. Un gestor de tu organización debe asignarte una membresía.",
          HttpStatus.FORBIDDEN,
        );
      }

      if (identity.deactivated) {
        throw new HttpException(
          "Tu cuenta está deshabilitada. Quien administra la plataforma debe volver a habilitarla.",
          HttpStatus.FORBIDDEN,
        );
      }

      let vt_sid: string;
      try {
        vt_sid = await this.sessionService.createSession(
          identity.vtIdentityId,
          sessionTtl,
        );

        // T-02: Registra evento SessionStarted para MAU (M-02: distinct PersonIds con SessionStarted)
        try {
          await withTx(async (tx) => {
            await registrarEventoSesion(
              tx,
              identity.vtIdentityId,
              "SessionStarted",
              {
                provider: oidcIsLocalMock() ? "mock" : "google",
                timestamp: new Date().toISOString(),
              },
            );
          });
        } catch (auditErr) {
          // Logging de error de auditoría NO bloquea el login exitoso
          console.error(
            "Auditoría SessionStarted falló:",
            auditErr instanceof Error ? auditErr.message : "unknown",
          );
        }
      } catch (err) {
        if (isInfraDbError(err)) {
          throw new HttpException(
            "No se pudo iniciar sesión porque la base de datos no está disponible.",
            HttpStatus.SERVICE_UNAVAILABLE,
          );
        }
        throw err;
      }

      pkceInFlight.delete(state);

      res.cookie("vt_sid", vt_sid, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: sessionTtl * 1000,
      });
      res.cookie(PKCE_COOKIE, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 0,
        path: "/api/v1/auth",
      });

      const appBase = (process.env.APP_BASE_URL || "http://localhost:3000").replace(
        /\/+$/,
        "",
      );
      // JIT no otorga membresía (C-16). La landing pública en `/` salta el reclamo.
      const path =
        !pkceData.redirectTo || pkceData.redirectTo === "/"
          ? "/contexto"
          : pkceData.redirectTo;
      return res.redirect(new URL(path, appBase).toString());
    } catch (error) {
      console.error("Callback error:", error instanceof Error ? error.message : "unknown");
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        "No se pudo completar el ingreso. Intenta nuevamente.",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post("logout")
  async logoutPost(@Req() req: Request, @Res() res: Response) {
    const logoutUrl = await this.revokeSession(req, res);
    return res.status(200).json({ logoutUrl });
  }

  private async revokeSession(req: Request, res: Response): Promise<string> {
    const sid = readSessionCookie(req.headers.cookie);
    if (sid) await this.sessionService.destroySession(sid);
    res.setHeader("cache-control", "no-store");
    res.clearCookie("vt_sid", {
      path: "/", httpOnly: true, sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    return `${process.env.APP_BASE_URL || "http://localhost:3000"}/login?message=logged_out`;
  }

  @Get("logout")
  async logout(@Req() req: Request, @Res() res: Response) {
    return res.redirect(await this.revokeSession(req, res));
  }

  @Get("status")
  async status(@Req() req: Request) {
    try {
      const cookie = req.headers.cookie || "";
      const sidMatch = /vt_sid=([a-f0-9-]+)/.exec(cookie);
      const vt_sid = sidMatch?.[1];

      if (!vt_sid) {
        throw new HttpException("No has iniciado sesión. Ingresa para continuar.", HttpStatus.UNAUTHORIZED);
      }

      const session = await this.sessionService.getSession(vt_sid);

      if (!session) {
        throw new HttpException("Tu sesión expiró. Vuelve a ingresar para continuar.", HttpStatus.UNAUTHORIZED);
      }

      const identity = await resolveIdentity(session.identityId);
      const membership =
        identity && session.membershipId
          ? await findActiveMembership(identity.vtIdentityId, session.membershipId)
          : null;
      const platformAdmin = await isPlatformAdmin(session.identityId);
      const acting =
        platformAdmin && session.organizationId && !membership
          ? await findOrganization(session.organizationId)
          : null;

      return {
        identityId: session.identityId,
        displayName: identity?.displayName ?? session.displayName,
        activeContext: membership ? toContextOption(membership) : null,
        platformAdmin,
        actingOrganization: acting
          ? {
              organizationId: acting.organizationId,
              organizationName: acting.legalName,
              kind: acting.kind,
            }
          : null,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException("Status check failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private generateState(): string {
    return randomUUID();
  }
}
