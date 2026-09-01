/**
 * AuthController — endpoints OAuth + sesión BFF
 * Requisito: S-001 (Autenticación y sesión, VT-INT-IAM-001, VT-SEC-API-001)
 * Spec: RFC 6234 (PKCE), OpenID Connect 1.0 Core
 *
 * Endpoints:
 * - GET /api/v1/auth/login
 * - GET /api/v1/auth/callback
 * - GET /api/v1/auth/logout
 * - GET /api/v1/auth/status
 */

import { Controller, Get, Req, Res, Query, HttpException, HttpStatus, Inject } from "@nestjs/common";
import { Request, Response } from "express";
import { randomUUID } from "crypto";
import { OAuthService, SessionService, DecodedIdToken } from "@vt/auth";
import { resolveOidcConfig } from "./oidc.config";
import { resolveIdentity } from "../../db/identity.repository";
import { findActiveMembership, toContextOption } from "../../db/membership.repository";

/**
 * Almacenamiento de PKCE en flight (código → { codeVerifier, state }).
 * In-process: válido en dev local; en serverless requiere store durable (TBD ARQ).
 */
const pkceInFlight = new Map<
  string,
  { codeVerifier: string; state: string; expiresAt: number }
>();

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(OAuthService) private readonly oauthService: OAuthService,
    @Inject(SessionService) private readonly sessionService: SessionService
  ) {}

  /**
   * GET /api/v1/auth/login
   *
   * Inicia flujo OAuth:
   * 1. Genera PKCE (code_challenge, code_verifier)
   * 2. Redirige a OIDC_DOMAIN/authorize con code_challenge y state
   *
   * Respuesta: 302 redirect a OIDC provider
   */
  @Get("login")
  login(
    @Res() res: Response,
    @Query("redirect_to") redirectTo?: string,
    @Query("login_hint") loginHint?: string,
  ) {
    try {
      const pkce = this.oauthService.generatePKCE();
      const state = this.generateState();

      // Almacena PKCE y state para validación en /callback
      pkceInFlight.set(state, {
        codeVerifier: pkce.codeVerifier,
        state,
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 min
      });

      // Construye URL de autorización (defaults coherentes: API :3001, mock :9090)
      const cfg = resolveOidcConfig();
      const authUrl = new URL(`${cfg.domain}/authorize`);
      authUrl.searchParams.set("client_id", cfg.clientId);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", "openid profile email");
      authUrl.searchParams.set("redirect_uri", cfg.redirectUri);
      authUrl.searchParams.set("code_challenge", pkce.codeChallenge);
      authUrl.searchParams.set("code_challenge_method", "S256");
      authUrl.searchParams.set("state", state);

      if (redirectTo) {
        authUrl.searchParams.set("redirect_to", redirectTo);
      }
      // Solo dev: el mock OIDC elige persona del corpus con login_hint.
      if (loginHint) {
        authUrl.searchParams.set("login_hint", loginHint);
      }

      return res.redirect(authUrl.toString());
    } catch (error) {
      console.error("Login error:", error);
      throw new HttpException("Login failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * GET /api/v1/auth/callback?code=...&state=...
   *
   * Callback del OIDC provider:
   * 1. Valida state (CSRF protection)
   * 2. Intercambia código por token
   * 3. Valida PKCE
   * 4. Decodifica id_token
   * 5. Crea sesión vt_sid
   * 6. Redirige a home
   *
   * Respuesta: 302 redirect a / con vt_sid cookie
   */
  @Get("callback")
  async callback(
    @Req() req: Request,
    @Res() res: Response,
    @Query("code") code?: string,
    @Query("state") state?: string,
    @Query("error") error?: string,
    @Query("redirect_to") redirectTo?: string
  ) {
    try {
      // CF3-6: no se propaga el código crudo del proveedor al usuario;
      // el detalle queda en el log del servidor.
      if (error) {
        console.error("OIDC provider error:", error);
        throw new HttpException(
          "No se pudo completar el ingreso. Intenta nuevamente.",
          HttpStatus.BAD_REQUEST,
        );
      }

      if (!code || !state) {
        throw new HttpException("Missing code or state", HttpStatus.BAD_REQUEST);
      }

      // Valida state (CSRF)
      const pkceData = pkceInFlight.get(state);
      if (!pkceData) {
        throw new HttpException("Invalid or expired state", HttpStatus.UNAUTHORIZED);
      }

      if (pkceData.expiresAt < Date.now()) {
        pkceInFlight.delete(state);
        throw new HttpException("State expired", HttpStatus.UNAUTHORIZED);
      }

      // Intercambia código por token
      const tokens = await this.oauthService.exchangeCodeForToken(
        code,
        pkceData.codeVerifier
      );

      // Decodifica id_token (sin validación de firma en dev)
      const idToken: DecodedIdToken = this.oauthService.decodeIdToken(
        tokens.id_token,
        process.env.NODE_ENV !== "production"
      );

      // displayName del seed (person.full_name), no del claim name del id_token (CB2-4).
      const identity = await resolveIdentity(idToken.sub);
      const vt_sid = this.sessionService.createSession(
        idToken.sub,
        idToken.email,
        identity?.displayName || idToken.name || "",
        tokens.expires_in
      );

      // Limpia PKCE
      pkceInFlight.delete(state);

      // Setea cookie vt_sid
      res.cookie("vt_sid", vt_sid, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: tokens.expires_in * 1000,
      });

      // Redirige a la web app (el callback vive en :3001; un redirect relativo
      // dejaría al navegador en el API, que solo sirve /api/v1 → 404).
      const appBase = process.env.APP_BASE_URL || "http://localhost:3000";
      const target = redirectTo || `${appBase}/`;
      return res.redirect(target);
    } catch (error) {
      console.error("Callback error:", error);
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException("Callback failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * GET /api/v1/auth/logout
   *
   * Invalida sesión:
   * 1. Extrae vt_sid de cookie
   * 2. Destruye sesión en servidor
   * 3. Borra cookie
   * 4. Redirige a / con mensaje
   *
   * Respuesta: 302 redirect a /
   */
  @Get("logout")
  logout(@Req() req: Request, @Res() res: Response) {
    try {
      const cookie = req.headers.cookie || "";
      const sidMatch = /vt_sid=([a-f0-9-]+)/.exec(cookie);
      const vt_sid = sidMatch?.[1];

      if (vt_sid) {
        this.sessionService.destroySession(vt_sid);
      }

      res.clearCookie("vt_sid");
      const appBase = process.env.APP_BASE_URL || "http://localhost:3000";
      return res.redirect(`${appBase}/?message=logged_out`);
    } catch (error) {
      console.error("Logout error:", error);
      return res.redirect(process.env.APP_BASE_URL || "http://localhost:3000");
    }
  }

  /**
   * GET /api/v1/auth/status
   *
   * Retorna sesión actual o 401.
   * Usado por frontend para verificar autenticación.
   *
   * Respuesta: 200 { session } o 401
   */
  @Get("status")
  async status(@Req() req: Request) {
    try {
      const cookie = req.headers.cookie || "";
      const sidMatch = /vt_sid=([a-f0-9-]+)/.exec(cookie);
      const vt_sid = sidMatch?.[1];

      if (!vt_sid) {
        throw new HttpException("No has iniciado sesión. Ingresa para continuar.", HttpStatus.UNAUTHORIZED);
      }

      const session = this.sessionService.getSession(vt_sid);

      if (!session) {
        throw new HttpException("Tu sesión expiró. Vuelve a ingresar para continuar.", HttpStatus.UNAUTHORIZED);
      }

      // T-03: forma contractual Session (openapi.yaml) desde PG — vista
      // active_membership + person del seed (displayName, no id_token CB2-4).
      const identity = await resolveIdentity(session.identityId);
      const membership =
        identity && session.membershipId
          ? await findActiveMembership(identity.vtIdentityId, session.membershipId)
          : null;

      // Solo la forma contractual: el FE ya consume GET /session (T-02);
      // el bloque legado {authenticated, session:{email…}} exponía email
      // en el wire (CB-2) sin ningún consumidor restante.
      return {
        identityId: session.identityId,
        displayName: identity?.displayName ?? session.displayName,
        activeContext: membership ? toContextOption(membership) : null,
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
