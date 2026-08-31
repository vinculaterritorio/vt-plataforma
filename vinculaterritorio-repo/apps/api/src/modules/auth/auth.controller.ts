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

import { Controller, Get, Req, Res, Query, HttpException, HttpStatus } from "@nestjs/common";
import { Request, Response } from "express";
import { OAuthService, SessionService, DecodedIdToken } from "./services";

/**
 * Almacenamiento de PKCE en flight (código → { codeVerifier, state }).
 * En producción: usar sesión con soporte a estado distribuido (Redis).
 */
const pkceInFlight = new Map<
  string,
  { codeVerifier: string; state: string; expiresAt: number }
>();

// Instancias globales de servicios
const oauthService = new OAuthService(
  process.env.AUTH0_DOMAIN || "http://localhost:9090",
  process.env.AUTH0_CLIENT_ID || "mock-client-id",
  process.env.AUTH0_CLIENT_SECRET || "mock-client-secret",
  process.env.OIDC_REDIRECT_URI || "http://localhost:3000/api/v1/auth/callback"
);

const sessionService = new SessionService();

@Controller("auth")
export class AuthController {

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
  login(@Res() res: Response, @Query("redirect_to") redirectTo?: string) {
    try {
      const pkce = oauthService.generatePKCE();
      const state = this.generateState();

      // Almacena PKCE y state para validación en /callback
      pkceInFlight.set(state, {
        codeVerifier: pkce.codeVerifier,
        state,
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 min
      });

      // Construye URL de autorización
      const domain = process.env.AUTH0_DOMAIN || "localhost:9090";
      const protocol = domain.includes("://") ? "" : "http://";
      const authUrl = new URL(`${protocol}${domain}/authorize`);
      authUrl.searchParams.set("client_id", process.env.AUTH0_CLIENT_ID || "mock-client-id");
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", "openid profile email");
      authUrl.searchParams.set("redirect_uri", process.env.OIDC_REDIRECT_URI || "http://localhost:3000/api/v1/auth/callback");
      authUrl.searchParams.set("code_challenge", pkce.codeChallenge);
      authUrl.searchParams.set("code_challenge_method", "S256");
      authUrl.searchParams.set("state", state);

      if (redirectTo) {
        authUrl.searchParams.set("redirect_to", redirectTo);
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
      // Manejo de errores del OIDC provider
      if (error) {
        throw new HttpException(`Auth error: ${error}`, HttpStatus.BAD_REQUEST);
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
      const tokens = await oauthService.exchangeCodeForToken(
        code,
        pkceData.codeVerifier
      );

      // Decodifica id_token (sin validación de firma en dev)
      const idToken: DecodedIdToken = oauthService.decodeIdToken(
        tokens.id_token,
        process.env.NODE_ENV !== "production"
      );

      // Crea sesión en servidor
      const vt_sid = sessionService.createSession(
        idToken.sub,
        idToken.email,
        idToken.name || "User",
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

      // Redirige a home (o redirectTo si fue especificado)
      const target = redirectTo || "/";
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
        sessionService.destroySession(vt_sid);
      }

      res.clearCookie("vt_sid");
      return res.redirect("/?message=logged_out");
    } catch (error) {
      console.error("Logout error:", error);
      return res.redirect("/");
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
  status(@Req() req: Request) {
    try {
      const cookie = req.headers.cookie || "";
      const sidMatch = /vt_sid=([a-f0-9-]+)/.exec(cookie);
      const vt_sid = sidMatch?.[1];

      if (!vt_sid) {
        throw new HttpException("Not authenticated", HttpStatus.UNAUTHORIZED);
      }

      const session = sessionService.getSession(vt_sid);

      if (!session) {
        throw new HttpException("Session expired", HttpStatus.UNAUTHORIZED);
      }

      return {
        authenticated: true,
        session: {
          identityId: session.identityId,
          email: session.email,
          displayName: session.displayName,
          organizationId: session.organizationId,
          role: session.role,
        },
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException("Status check failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private generateState(): string {
    const { randomUUID } = require("crypto");
    return randomUUID();
  }
}
