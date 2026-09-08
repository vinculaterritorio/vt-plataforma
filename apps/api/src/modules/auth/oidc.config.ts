/**
 * Configuración OIDC — Google Identity o mock local (R-4).
 * Discovery: `{domain}/.well-known/openid-configuration`.
 * Google: AUTH0_DOMAIN=https://accounts.google.com (el token no vive en {domain}/token).
 * Mock: http://localhost:9090 — solo desarrollo / e2e.
 *
 * No importar @vt/auth aquí: AuthModule carga este archivo y un import circular
 * duplica SessionService (fixtures vs middleware → 401 masivo).
 */

export interface OidcConfig {
  /** Issuer base, siempre con esquema. */
  domain: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

const DEFAULT_DOMAIN = "https://accounts.google.com";
const DEFAULT_CLIENT_ID = "vt-local-dev";
const DEFAULT_CLIENT_SECRET = "vt-local-dev-secret";
const DEFAULT_REDIRECT_URI = "http://localhost:3000/api/v1/auth/callback";

function normalizeBaseUrl(baseUrl: string): string {
  const raw = baseUrl.trim();
  if (!raw) return "";
  const withScheme = raw.includes("://") ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

function resolveRedirectUri(): string {
  const explicit = process.env.OIDC_REDIRECT_URI?.trim();
  if (explicit) return explicit;

  const appBase = process.env.APP_BASE_URL?.trim();
  if (appBase) {
    return `${normalizeBaseUrl(appBase)}/api/v1/auth/callback`;
  }

  return DEFAULT_REDIRECT_URI;
}

function isLoopbackHost(domain: string): boolean {
  try {
    const host = new URL(domain.includes("://") ? domain : `http://${domain}`).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return domain.includes("localhost") || domain.includes("127.0.0.1");
  }
}

/** http:// solo para loopback; el resto es https (accounts.google.com). */
export function normalizeOidcDomain(domain: string): string {
  const trimmed = domain.trim();
  if (trimmed.includes("://")) return trimmed.replace(/\/$/, "");
  if (isLoopbackHost(trimmed)) return `http://${trimmed}`.replace(/\/$/, "");
  return `https://${trimmed}`.replace(/\/$/, "");
}

export function resolveOidcConfig(): OidcConfig {
  const config: OidcConfig = {
    domain: normalizeOidcDomain(process.env.AUTH0_DOMAIN || DEFAULT_DOMAIN),
    clientId: process.env.AUTH0_CLIENT_ID || DEFAULT_CLIENT_ID,
    clientSecret: process.env.AUTH0_CLIENT_SECRET || DEFAULT_CLIENT_SECRET,
    redirectUri: resolveRedirectUri(),
  };

  // R-4 fail-loud: en producción NO se arranca con defaults mock. La factory
  // de OAuthService (AuthModule) evalúa esto en bootstrap → el proceso muere
  // con mensaje claro en vez de aceptar sesiones contra un IdP de juguete.
  if (process.env.NODE_ENV === "production") {
    const faltantes: string[] = [];
    if (!process.env.AUTH0_DOMAIN || isLoopbackHost(config.domain)) faltantes.push("AUTH0_DOMAIN");
    if (!process.env.AUTH0_CLIENT_ID || config.clientId === DEFAULT_CLIENT_ID) faltantes.push("AUTH0_CLIENT_ID");
    if (!process.env.AUTH0_CLIENT_SECRET || config.clientSecret === DEFAULT_CLIENT_SECRET) faltantes.push("AUTH0_CLIENT_SECRET");
    if (faltantes.length > 0) {
      throw new Error(
        `Configuración OIDC de producción incompleta o con defaults de desarrollo: ${faltantes.join(", ")}. ` +
          "Define credenciales reales del IdP (no loopback, no vt-local-dev) antes de arrancar.",
      );
    }
  }

  return config;
}

export function oidcIsLocalMock(): boolean {
  return isLoopbackHost(resolveOidcConfig().domain);
}
