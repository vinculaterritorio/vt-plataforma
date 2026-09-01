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

// Personas del corpus (db/seed-dev.sql / data/roles.md §3). El displayName
// real sale de `person` en PG; estos claims son solo el vehículo del sub.
// Personas del corpus C1 (data/roles.md §3 / db/seed-dev.sql).
// El displayName en /session sale de person.full_name (PG), no de estos claims.
const mockUsers: Record<string, { sub: string; email: string; name: string }> = {
  "google-oauth2|123456": {
    sub: "google-oauth2|123456",
    email: "maria.fuentes@localhost",
    name: "María Fuentes",
  },
  "google-oauth2|rodrigo": {
    sub: "google-oauth2|rodrigo",
    email: "rodrigo.perez@localhost",
    name: "Rodrigo Pérez",
  },
  "google-oauth2|carla": {
    sub: "google-oauth2|carla",
    email: "carla.munoz@localhost",
    name: "Carla Muñoz",
  },
};

const CORPUS_PICKER: { sub: string; label: string }[] = [
  { sub: "google-oauth2|123456", label: "María Fuentes — UnACh / ST Ñuble" },
  { sub: "google-oauth2|rodrigo", label: "Rodrigo Pérez — Agrícola Las Vegas" },
  { sub: "google-oauth2|carla", label: "Carla Muñoz — Universidad del Biobío" },
];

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
      const hint = typeof query.login_hint === "string" ? query.login_hint : "";

      // Sin login_hint: pantalla de elección (dev). Con hint válido: 302 al callback.
      if (!hint || !(hint in mockUsers)) {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(query)) {
          if (typeof v === "string" && k !== "login_hint") q.set(k, v);
        }
        const links = CORPUS_PICKER.map((p) => {
          const href = `/authorize?${q.toString()}&login_hint=${encodeURIComponent(p.sub)}`;
          return `<li><a href="${href}">${p.label}</a></li>`;
        }).join("");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.writeHead(200);
        res.end(
          `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Ingresar — VinculaTerritorio (dev)</title></head><body><h1>Quién ingresa</h1><p>Mock OIDC local. No es Auth0.</p><ul>${links}</ul></body></html>`,
        );
        return;
      }

      const code = randomUUID();
      authorizationCodes.set(code, {
        sub: hint,
        exp: Date.now() + 10 * 60 * 1000, // 10 min
      });

      if (codeChallenge) {
        pkceStore.set(code, { challenge: codeChallenge, exp: Date.now() + 10 * 60 * 1000 });
      }

      const redirectUri = (query.redirect_uri as string) || "http://localhost:3001/api/v1/auth/callback";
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
          name: user?.name || "María Fuentes",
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
