/**
 * Mock OIDC Server — IdP local de desarrollo (bloqueo A6).
 *
 * R-4: firma RS256 con un par de claves generado al vuelo y publica la pública
 * en /.well-known/jwks.json (kid fijo). Así el API ejercita EXACTAMENTE el
 * camino de producción: discovery → jwks → verify. HS256 con secret MURIÓ.
 *
 * Endpoints:
 * - GET /.well-known/openid-configuration (issuer dinámico por Host)
 * - GET /.well-known/jwks.json
 * - GET /authorize (sin login_hint → página «Quién ingresa» con tokens del DS)
 * - POST /token (id_token RS256; aud = client_id del request)
 * - GET /userinfo
 *
 * S-002: un login_hint con forma `provider|subject` que NO esté en el corpus
 * también entra (como haría cualquier cuenta Google real) — es el camino del
 * provisioning JIT del primer login.
 *
 * NUNCA usar en producción.
 */

import * as http from "http";
import * as url from "url";
import { generateKeyPairSync, randomUUID } from "crypto";
import { readFileSync } from "fs";
import { resolve } from "path";
import * as jwt from "jsonwebtoken";

/**
 * Par RS256 del proceso (efímero por diseño: reiniciar rota la clave).
 *
 * La privada se EXPORTA para las pruebas: firmar a mano un id_token bien formado
 * pero con el nonce equivocado es la única manera de comprobar que el callback lo
 * rechaza, y hacerlo así evita meter un interruptor de «rompe esto» en el camino
 * del producto. Es una clave que nace y muere con el proceso del mock.
 */
const { publicKey: MOCK_PUBLIC_KEY, privateKey: MOCK_PRIVATE_KEY } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
export { MOCK_PRIVATE_KEY };
export const MOCK_KID = "vt-mock-rs256-1";

interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  email_verified: boolean;
  aud: string;
  iss: string;
  iat: number;
  exp: number;
}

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

const CORPUS_PICKER: { sub: string; name: string; detail: string }[] = [
  { sub: "google-oauth2|123456", name: "María Fuentes", detail: "UnACh · ST Ñuble" },
  { sub: "google-oauth2|rodrigo", name: "Rodrigo Pérez", detail: "Agrícola Las Vegas Ltda." },
  { sub: "google-oauth2|carla", name: "Carla Muñoz", detail: "Universidad del Biobío" },
];

/** `provider|subject` — cualquier cuenta con esa forma entra (camino JIT S-002). */
const SUB_SHAPE = /^[a-z0-9][a-z0-9._-]*\|.+$/i;

/*
 * El `nonce` viaja con el código: el proveedor lo recibe en /authorize y lo
 * devuelve DENTRO del id_token, que es lo que permite atar ese token a esta
 * petición. Un mock que no lo devuelve hace pasar por verde un cliente que no lo
 * comprueba, así que aquí se comporta como el proveedor real.
 */
const authorizationCodes = new Map<string, { sub: string; exp: number; nonce?: string }>();
const pkceStore = new Map<string, { challenge: string; exp: number }>();

/**
 * tokens.css del sistema visual, leído de disco al iniciar (ruta resuelta
 * desde ESTE archivo, no desde cwd) e inyectado en <style>: la página usa
 * var(--vt-sem-*) reales y queda sincronizada sola con el design system.
 */
function loadTokensCss(): string {
  try {
    const tokensPath = resolve(__dirname, "../../../../..", "packages/ui/src/styles/tokens.css");
    return readFileSync(tokensPath, "utf-8");
  } catch (err) {
    console.warn("[mock-oidc] tokens.css no disponible:", (err as Error).message);
    return "";
  }
}

/** Página «Quién ingresa» — solo tokens del DS; cero literales de color. */
function renderPickerPage(tokensCss: string, links: string): string {
  return `<!DOCTYPE html>
<html lang="es" data-vt-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Acceso — VinculaTerritorio (dev)</title>
<style>
${tokensCss}
/* Espejo de apps/web login page.module.css — misma tarjeta, mismos tokens. */
.vt-login{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:var(--vt-space-lg)}
.vt-card{display:flex;flex-direction:column;gap:var(--vt-space-xl);background:var(--vt-sem-bg-surface);border:var(--vt-border-hair) solid var(--vt-sem-border-subtle);border-radius:var(--vt-radius-lg);box-shadow:var(--vt-sem-elev-raised);padding:var(--vt-space-3xl);width:100%;max-width:var(--vt-measure-form)}
.vt-header{display:flex;flex-direction:column;gap:var(--vt-space-sm);text-align:center}
.vt-title{margin:0;font-size:28px;font-weight:700;line-height:1.2;color:var(--vt-sem-text-primary)}
.vt-subtitle{margin:0;font-size:16px;font-weight:400;line-height:1.5;color:var(--vt-sem-text-secondary)}
.vt-help{margin:0;font-size:14px;line-height:1.6;color:var(--vt-sem-text-tertiary);text-align:center}
.vt-personas{display:flex;flex-direction:column;gap:var(--vt-space-sm);margin:0;padding:0;list-style:none}
.vt-persona{display:flex;flex-direction:column;justify-content:center;gap:var(--vt-space-hair);min-height:var(--vt-density-row);padding:var(--vt-space-sm) var(--vt-space-lg);background:var(--vt-sem-int-subtle-rest);border:var(--vt-border-hair) solid var(--vt-sem-border-default);border-radius:var(--vt-radius-md);text-decoration:none;color:var(--vt-sem-text-primary)}
.vt-persona:hover{background:var(--vt-sem-int-subtle-hover);border-color:var(--vt-sem-border-strong)}
.vt-persona:active{background:var(--vt-sem-int-subtle-active)}
.vt-persona-name{font-weight:600;font-size:14px}
.vt-persona-detail{color:var(--vt-sem-text-secondary);font-size:12px}
@media (max-width:767px){.vt-card{padding:var(--vt-space-xl)}.vt-title{font-size:24px}.vt-subtitle{font-size:14px}.vt-login{padding:var(--vt-space-sm)}}
</style>
</head>
<body>
<main class="vt-login">
  <section class="vt-card" aria-labelledby="vt-login-title">
    <div class="vt-header">
      <h1 class="vt-title" id="vt-login-title">VinculaTerritorio</h1>
      <p class="vt-subtitle">Necesidades del territorio · Región de Ñuble</p>
    </div>
    <p class="vt-help">Entorno de desarrollo: elige con quién ingresar. Proveedor de identidad simulado; el ingreso de producción es Google.</p>
    <ul class="vt-personas">${links}</ul>
  </section>
</main>
</body>
</html>`;
}

/**
 * Inicia servidor OIDC mock en puerto 9090 (o el indicado; 0 = efímero).
 *
 * `host`: las pruebas pasan `127.0.0.1`, que es a donde apuntan AUTH0_DOMAIN.
 * Sin dirección escucha en `::`, que no reserva 127.0.0.1 en ese puerto y deja
 * que otro proceso se quede con las peticiones (#266). Sin `host`, como antes.
 */
export function startOIDCMockServer(port: number = 9090, host?: string): http.Server {
  const tokensCss = loadTokensCss();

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

    const host = String(req.headers.host || `localhost:${port}`);
    const issuer = `http://${host}`;

    // GET /.well-known/openid-configuration
    if (pathname === "/.well-known/openid-configuration") {
      const config = {
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`,
        jwks_uri: `${issuer}/.well-known/jwks.json`,
        id_token_signing_alg_values_supported: ["RS256"],
      };
      res.writeHead(200);
      res.end(JSON.stringify(config));
      return;
    }

    // GET /.well-known/jwks.json — clave pública RS256 del proceso.
    if (pathname === "/.well-known/jwks.json") {
      const jwk = MOCK_PUBLIC_KEY.export({ format: "jwk" });
      res.writeHead(200);
      res.end(
        JSON.stringify({ keys: [{ ...jwk, kid: MOCK_KID, alg: "RS256", use: "sig" }] }),
      );
      return;
    }

    // GET /authorize
    if (pathname === "/authorize") {
      const state = (query.state as string) || randomUUID();
      const codeChallenge = (query.code_challenge as string) || "";
      const hint = typeof query.login_hint === "string" ? query.login_hint : "";

      // Sin login_hint utilizable: página de elección (solo dev).
      // Un hint con forma provider|subject SIEMPRE entra (camino JIT S-002).
      if (!hint || !SUB_SHAPE.test(hint)) {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(query)) {
          if (typeof v === "string" && k !== "login_hint") q.set(k, v);
        }
        const links = CORPUS_PICKER.map((p) => {
          const href = `/authorize?${q.toString()}&login_hint=${encodeURIComponent(p.sub)}`;
          return `<li><a class="vt-persona" href="${href}"><span class="vt-persona-name">${p.name}</span><span class="vt-persona-detail">${p.detail}</span></a></li>`;
        }).join("");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.writeHead(200);
        res.end(renderPickerPage(tokensCss, links));
        return;
      }

      const code = randomUUID();
      const nonceRecibido = typeof query.nonce === "string" ? query.nonce : undefined;
      authorizationCodes.set(code, {
        sub: hint,
        exp: Date.now() + 10 * 60 * 1000, // 10 min
        ...(nonceRecibido ? { nonce: nonceRecibido } : {}),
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
        const clientId = params.get("client_id") || "vt-local-dev";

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

        const user = mockUsers[codeData.sub];

        const payload: TokenPayload = {
          sub: codeData.sub,
          // Sub fuera del corpus (camino JIT): claims mínimos, sin inventar
          // nombres — S-002 provisiona full_name = claim name o cadena vacía.
          email: user?.email || "",
          name: user?.name || "",
          email_verified: Boolean(user),
          aud: clientId, // el verify del API exige aud = client_id
          iss: issuer,
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
          ...(codeData.nonce ? { nonce: codeData.nonce } : {}),
        };

        // RS256 con kid — verificable SOLO vía el JWKS publicado.
        const idToken = jwt.sign(payload, MOCK_PRIVATE_KEY, {
          algorithm: "RS256",
          keyid: MOCK_KID,
        });
        const accessToken = jwt.sign(payload, MOCK_PRIVATE_KEY, {
          algorithm: "RS256",
          keyid: MOCK_KID,
        });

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
        const decoded = jwt.verify(token, MOCK_PUBLIC_KEY, {
          algorithms: ["RS256"],
        }) as TokenPayload;
        const userinfo = {
          sub: decoded.sub,
          email: decoded.email,
          name: decoded.name,
          email_verified: decoded.email_verified,
        };
        res.writeHead(200);
        res.end(JSON.stringify(userinfo));
      } catch {
        res.writeHead(401);
        res.end(JSON.stringify({ error: "invalid_token" }));
      }
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: "not_found" }));
  });

  // EADDRINUSE llega como evento asíncrono: sin este listener, tumba el
  // proceso pese al try/catch del bootstrap. Ya hay un mock corriendo → se
  // avisa y se sigue (dev), en vez de matar el API.
  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.warn(`[mock-oidc] puerto ${port} ocupado; se omite el mock embebido.`);
    } else {
      console.warn("[mock-oidc] error:", err.message);
    }
  });

  const alEscuchar = () => {
    console.log(`✓ Mock OIDC server (RS256, kid=${MOCK_KID}) on http://localhost:${port}`);
  };
  if (host) server.listen(port, host, alEscuchar);
  else server.listen(port, alEscuchar);

  return server;
}

/**
 * Exporta función para limpiar stores en tests.
 */
export function clearMockOIDCState() {
  authorizationCodes.clear();
  pkceStore.clear();
}
