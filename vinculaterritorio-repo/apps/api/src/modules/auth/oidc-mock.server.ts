/**
 * Mock OIDC Server — simula Auth0 localmente
 * Resuelve bloqueo A6 (tenant Auth0 DV) en desarrollo.
 *
 * Endpoints:
 * - GET /.well-known/openid-configuration
 * - GET /authorize
 * - POST /token
 * - GET /userinfo
 *
 * Diseño: no necesita BD; genera JWT en memoria.
 * NUNCA usar en producción.
 */

import * as http from "http";
import * as url from "url";
import { randomUUID } from "crypto";
import * as jwt from "jsonwebtoken";

const MOCK_SECRET = "mock-secret-key-dev-only";

interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  aud: string;
  iss: string;
  iat: number;
  exp: number;
}

const mockUsers = {
  "google-oauth2|123456": {
    sub: "google-oauth2|123456",
    email: "user@example.com",
    name: "Mock User",
  },
  "google-oauth2|654321": {
    sub: "google-oauth2|654321",
    email: "admin@example.com",
    name: "Mock Admin",
  },
};

const authorizationCodes = new Map<string, { sub: string; exp: number }>();
const pkceStore = new Map<string, { challenge: string; exp: number }>();

/**
 * Inicia servidor OIDC mock en puerto 9090.
 */
export function startOIDCMockServer(port: number = 9090): http.Server {
  const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.writeHead(200);
      res.end();
      return;
    }

    const parsedUrl = url.parse(req.url || "", true);
    const pathname = parsedUrl.pathname || "";
    const query = parsedUrl.query;

    // GET /.well-known/openid-configuration
    if (pathname === "/.well-known/openid-configuration") {
      const config = {
        issuer: "http://localhost:9090",
        authorization_endpoint: "http://localhost:9090/authorize",
        token_endpoint: "http://localhost:9090/token",
        userinfo_endpoint: "http://localhost:9090/userinfo",
        jwks_uri: "http://localhost:9090/.well-known/jwks.json",
      };
      res.writeHead(200);
      res.end(JSON.stringify(config));
      return;
    }

    // GET /authorize
    if (pathname === "/authorize") {
      const state = (query.state as string) || randomUUID();
      const codeChallenge = (query.code_challenge as string) || "";

      const code = randomUUID();
      authorizationCodes.set(code, {
        sub: "google-oauth2|123456",
        exp: Date.now() + 10 * 60 * 1000, // 10 min
      });

      if (codeChallenge) {
        pkceStore.set(code, { challenge: codeChallenge, exp: Date.now() + 10 * 60 * 1000 });
      }

      const redirectUri = (query.redirect_uri as string) || "http://localhost:3000/api/v1/auth/callback";
      const location = `${redirectUri}?code=${code}&state=${state}`;

      res.writeHead(302, { Location: location });
      res.end();
      return;
    }

    // POST /token
    if (pathname === "/token") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString();
      });

      req.on("end", () => {
        const params = new URLSearchParams(body);
        const code = params.get("code");
        const grantType = params.get("grant_type");

        if (grantType !== "authorization_code") {
          res.writeHead(400);
          res.end(JSON.stringify({ error: "invalid_grant" }));
          return;
        }

        if (!code || !authorizationCodes.has(code)) {
          res.writeHead(400);
          res.end(JSON.stringify({ error: "invalid_code" }));
          return;
        }

        const codeData = authorizationCodes.get(code)!;
        authorizationCodes.delete(code);

        if (codeData.exp < Date.now()) {
          res.writeHead(400);
          res.end(JSON.stringify({ error: "code_expired" }));
          return;
        }

        const user = (mockUsers as any)[codeData.sub];

        const payload: TokenPayload = {
          sub: codeData.sub,
          email: user?.email || "user@example.com",
          name: user?.name || "Mock User",
          aud: "mock-client-id",
          iss: "http://localhost:9090",
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        };

        const idToken = jwt.sign(payload, MOCK_SECRET);
        const accessToken = jwt.sign(payload, MOCK_SECRET);

        const response = {
          access_token: accessToken,
          id_token: idToken,
          token_type: "Bearer",
          expires_in: 3600,
        };

        res.writeHead(200);
        res.end(JSON.stringify(response));
      });
      return;
    }

    // GET /userinfo
    if (pathname === "/userinfo") {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.replace("Bearer ", "");

      try {
        const decoded = jwt.verify(token, MOCK_SECRET) as TokenPayload;
        const userinfo = {
          sub: decoded.sub,
          email: decoded.email,
          name: decoded.name,
          email_verified: true,
        };
        res.writeHead(200);
        res.end(JSON.stringify(userinfo));
      } catch (err) {
        res.writeHead(401);
        res.end(JSON.stringify({ error: "invalid_token" }));
      }
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: "not_found" }));
  });

  server.listen(port, () => {
    console.log(`✓ Mock OIDC server running on http://localhost:${port}`);
  });

  return server;
}

/**
 * Exporta función para limpiar stores en tests.
 */
export function clearMockOIDCState() {
  authorizationCodes.clear();
  pkceStore.clear();
}

/**
 * Obtiene la clave pública para verificación de tokens (en tests).
 */
export function getMockSecret(): string {
  return MOCK_SECRET;
}
