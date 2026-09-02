/**
 * Auth Controller Tests
 * Requisito: S-001 (Autenticación y sesión, VT-INT-IAM-001)
 * Suite: CODE-05 OAuth + sesión BFF
 *
 * Criterio de aceptación:
 * - GET /auth/login: redirige a OIDC con code_challenge
 * - GET /auth/callback: intercambia código, crea vt_sid cookie
 * - GET /auth/logout: borra cookie
 * - GET /auth/status: retorna sesión o 401
 */

import { Test, TestingModule } from "@nestjs/testing";
import { AuthController } from "./auth.controller";
import { OAuthService, SessionService, PKCEPair } from "@vt/auth";
import { Response, Request } from "express";

describe("AuthController", () => {
  let controller: AuthController;
  let oauthService: OAuthService;
  let sessionService: SessionService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: OAuthService,
          useValue: {
            generatePKCE: jest.fn((): PKCEPair => ({
              codeVerifier: "mock-verifier-" + Math.random(),
              codeChallenge: "mock-challenge-" + Math.random(),
            })),
            exchangeCodeForToken: jest.fn(),
            verifyIdToken: jest.fn(),
            buildAuthorizeUrl: jest.fn(async () => "http://localhost:9090/authorize?code_challenge=x"),
          },
        },
        {
          provide: SessionService,
          useValue: {
            createSession: jest.fn().mockResolvedValue("vt-sid-uuid"),
            getSession: jest.fn(),
            destroySession: jest.fn(),
            setContext: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    oauthService = module.get<OAuthService>(OAuthService);
    sessionService = module.get<SessionService>(SessionService);
  });

  describe("login", () => {
    it("should redirect to OIDC with PKCE parameters", async () => {
      const res = {
        redirect: jest.fn(),
      } as any as Response;

      await controller.login(res, undefined);

      expect(oauthService.generatePKCE).toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith(expect.stringContaining("code_challenge"));
    });
  });

  describe("callback", () => {
    it("should create session and redirect on success", async () => {
      const mockCode = "auth-code-123";
      const mockState = "state-123";
      const mockToken = "id-token-jwt";

      // Mock PKCE en flight
      (controller as any).pkceInFlight = {
        get: jest.fn((state: string) => ({
          codeVerifier: "verifier-123",
          state,
          expiresAt: Date.now() + 10 * 60 * 1000,
        })),
        delete: jest.fn(),
      };

      // Mock oauth service
      (oauthService.exchangeCodeForToken as jest.Mock).mockResolvedValue({
        access_token: "access-123",
        id_token: mockToken,
        token_type: "Bearer",
        expires_in: 3600,
      });

      (oauthService.verifyIdToken as jest.Mock).mockResolvedValue({
        sub: "google-oauth2|123456",
        email: "user@example.com",
        name: "Mock User",
        aud: "client-id",
        iss: "http://localhost:9090",
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      });

      (sessionService.createSession as jest.Mock).mockResolvedValue("vt-sid-uuid");

      const res = {
        cookie: jest.fn(),
        redirect: jest.fn(),
      } as any as Response;

      const req = {
        headers: {},
      } as any as Request;

      await controller.callback(req, res, mockCode, mockState, undefined);

      expect(sessionService.createSession).toHaveBeenCalledWith(
        "google-oauth2|123456",
        "user@example.com",
        "Mock User",
        3600
      );

      expect(res.cookie).toHaveBeenCalledWith(
        "vt_sid",
        "vt-sid-uuid",
        expect.objectContaining({
          httpOnly: true,
          sameSite: "lax",
        })
      );

      expect(res.redirect).toHaveBeenCalledWith("/");
    });

    it("should reject missing code or state", async () => {
      const res = {
        status: jest.fn(() => ({ json: jest.fn() })),
      } as any as Response;

      const req = {} as any as Request;

      await expect(controller.callback(req, res, undefined, undefined)).rejects.toThrow(
        /Falta información del proveedor de identidad/
      );
    });
  });

  describe("logout", () => {
    it("should clear session and redirect", () => {
      const res = {
        clearCookie: jest.fn(),
        redirect: jest.fn(),
      } as any as Response;

      const req = {
        headers: {
          cookie: "vt_sid=test-sid-123",
        },
      } as any as Request;

      controller.logout(req, res);

      expect(sessionService.destroySession).toHaveBeenCalledWith("test-sid-123");
      expect(res.clearCookie).toHaveBeenCalledWith("vt_sid");
      expect(res.redirect).toHaveBeenCalledWith("/?message=logged_out");
    });
  });

  describe("status", () => {
    it("should return session if authenticated", () => {
      (sessionService.getSession as jest.Mock).mockReturnValue({
        identityId: "identity-123",
        email: "user@example.com",
        displayName: "Mock User",
        organizationId: "org-456",
        role: "gestor",
      });

      const req = {
        headers: {
          cookie: "vt_sid=test-sid-123",
        },
      } as any as Request;

      const result = controller.status(req);

      expect(result).toEqual({
        authenticated: true,
        session: {
          identityId: "identity-123",
          email: "user@example.com",
          displayName: "Mock User",
          organizationId: "org-456",
          role: "gestor",
        },
      });
    });

    it("should return 401 if not authenticated", () => {
      (sessionService.getSession as jest.Mock).mockReturnValue(undefined);

      const req = {
        headers: {
          cookie: "vt_sid=expired-sid",
        },
      } as any as Request;

      expect(() => controller.status(req)).toThrow(/Session expired/);
    });
  });
});
