/**
 * Configuración OIDC — fuente única de defaults para el flujo OAuth (T-01).
 * Defaults coherentes con el server real: API en :3001, mock OIDC en :9090.
 * client_id default es un identificador mock rotulado (nunca un client real).
 */

export interface OidcConfig {
  /** Dominio del OIDC provider, siempre con esquema (http:// en dev). */
  domain: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

const DEFAULT_DOMAIN = "http://localhost:9090";
const DEFAULT_CLIENT_ID = "vt-local-dev";
const DEFAULT_CLIENT_SECRET = "vt-local-dev-secret";
const DEFAULT_REDIRECT_URI = "http://localhost:3001/api/v1/auth/callback";

/** Antepone http:// si el dominio viene sin esquema (ej. "localhost:9090"). */
function normalizeDomain(domain: string): string {
  return domain.includes("://") ? domain : `http://${domain}`;
}

export function resolveOidcConfig(): OidcConfig {
  return {
    domain: normalizeDomain(process.env.AUTH0_DOMAIN || DEFAULT_DOMAIN),
    clientId: process.env.AUTH0_CLIENT_ID || DEFAULT_CLIENT_ID,
    clientSecret: process.env.AUTH0_CLIENT_SECRET || DEFAULT_CLIENT_SECRET,
    redirectUri: process.env.OIDC_REDIRECT_URI || DEFAULT_REDIRECT_URI,
  };
}
