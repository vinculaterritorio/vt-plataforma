/**
 * Configuración del BFF OIDC — S-001, ADR-069.
 *
 * Auth0 autentica; VinculaTerritorio autoriza (Anexo §12 del STACK). Google entra
 * como conexión social del tenant, no como proveedor aparte: por eso aquí sólo hay
 * un emisor y `connection` decide con qué se autentica a la persona.
 *
 * Nada de esto tiene valor por defecto en producción. Si falta una variable, el
 * arranque falla con el nombre exacto de la que falta; no se inventa un tenant.
 */
import { isJitProvisioningEnabled } from "./jit";

export interface OidcConfig {
  /** Dominio del tenant Auth0, sin esquema: 'vt-dev.us.auth0.com'. */
  domain: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** Origen público de la app: de aquí se deriva el redirect_uri registrado en Auth0. */
  appBaseUrl: string;
  redirectUri: string;
  /** Conexión por defecto del botón «Continuar con Google». */
  googleConnection: string;
  /** A dónde vuelve la persona tras un login correcto. */
  postLoginPath: string;
  postLogoutUrl: string;
  scope: string;
  /**
   * Crear identidad canónica en el primer login correcto.
   *
   * **Falso por defecto EN PRODUCCIÓN**, que es donde importa: en B2B el acceso
   * lo concede una membresía, no tener una cuenta de Google. Fuera de producción
   * nace encendido para que desarrollo y pruebas puedan entrar. Esa asimetría es
   * deliberada y su precio está pagado en `db/identity.repository.ts`: como el
   * JIT nace apagado en producción, las invitaciones por correo se materializan
   * por preautorización y no por el JIT.
   *
   * El decir «falso por defecto» a secas era lo que había aquí, y describía esta
   * lectura --que hacía `=== "true"`-- y no la del camino vivo. Ver `auth/jit.ts`.
   */
  allowJitProvisioning: boolean;
  sessionIdleTtlSeconds: number;
  sessionAbsoluteTtlSeconds: number;
  loginTransactionTtlSeconds: number;
  cookieSecure: boolean;
}

export class OidcConfigError extends Error {
  constructor(public readonly missing: string[]) {
    super(
      `Faltan variables de entorno para el login: ${missing.join(", ")}. ` +
        `Revisa docs/auth0-google-setup.md.`,
    );
    this.name = "OidcConfigError";
  }
}

const REQUERIDAS = ["AUTH0_DOMAIN", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET", "APP_BASE_URL"] as const;

function entero(valor: string | undefined, porDefecto: number): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : porDefecto;
}

/** Quita la barra final para que las concatenaciones no produzcan '//'. */
function sinBarraFinal(url: string): string {
  return url.replace(/\/+$/, "");
}

export function loadOidcConfig(env: NodeJS.ProcessEnv = process.env): OidcConfig {
  const faltan = REQUERIDAS.filter((clave) => !env[clave]?.trim());
  if (faltan.length > 0) throw new OidcConfigError(faltan);

  const domain = env.AUTH0_DOMAIN!.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const appBaseUrl = sinBarraFinal(env.APP_BASE_URL!.trim());

  return {
    domain,
    issuer: `https://${domain}/`,
    clientId: env.AUTH0_CLIENT_ID!.trim(),
    clientSecret: env.AUTH0_CLIENT_SECRET!.trim(),
    appBaseUrl,
    // Tiene que coincidir carácter por carácter con la Allowed Callback URL de Auth0.
    redirectUri: env.AUTH0_REDIRECT_URI?.trim() || `${appBaseUrl}/api/v1/auth/callback`,
    googleConnection: env.AUTH0_GOOGLE_CONNECTION?.trim() || "google-oauth2",
    postLoginPath: env.AUTH0_POST_LOGIN_PATH?.trim() || "/",
    postLogoutUrl: env.AUTH0_POST_LOGOUT_URL?.trim() || appBaseUrl,
    // Sin offline_access: el BFF no guarda refresh tokens porque no vuelve a Auth0.
    scope: env.AUTH0_SCOPE?.trim() || "openid profile email",
    /*
     * La MISMA lectura que usa el camino vivo, no una propia.
     *
     * Aquí decía `=== "true"`: con `AUTH_ALLOW_JIT_PROVISIONING=1` este camino
     * contestaba NO y el otro SÍ, y sin variable discrepaban también fuera de
     * producción. Dos lecturas de un interruptor que decide si un desconocido
     * entra son, en la práctica, la más permisiva de las dos el día que alguien
     * cablee la que hoy cuelga de código no alcanzable. Ver `auth/jit.ts`.
     */
    allowJitProvisioning: isJitProvisioningEnabled(env),
    sessionIdleTtlSeconds: entero(env.SESSION_IDLE_TTL_SECONDS, 60 * 60),
    sessionAbsoluteTtlSeconds: entero(env.SESSION_ABSOLUTE_TTL_SECONDS, 12 * 60 * 60),
    loginTransactionTtlSeconds: entero(env.LOGIN_TRANSACTION_TTL_SECONDS, 10 * 60),
    cookieSecure: env.NODE_ENV === "production",
  };
}

/** True cuando hay tenant configurado. Mientras A6 siga bloqueado, es false y el
 *  login responde 503 con un mensaje que dice qué falta, no un stack. */
export function oidcConfigurado(env: NodeJS.ProcessEnv = process.env): boolean {
  return REQUERIDAS.every((clave) => Boolean(env[clave]?.trim()));
}
