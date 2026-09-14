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

/**
 * A dónde vuelve el navegador. **Única fuente: `APP_BASE_URL` del `.env` raíz.**
 *
 * ─────────────────────────────────────────────── POR QUÉ NO HAY VALOR POR DEFECTO
 *
 * Había dos `process.env.APP_BASE_URL || "http://localhost:3000"` sueltos, uno en
 * el retorno del callback y otro en el cierre de sesión. Con la variable puesta
 * —y en Railway lo está— no se notan. Sin ella, el despliegue arranca en verde,
 * responde a todo, y lo único que falla es lo último de cada trayecto: quien
 * termina de autenticarse desde Chillán aterriza en `localhost:3000`, que en su
 * máquina no es nada. Un fallo así no aparece en ningún log del servidor porque
 * el servidor hizo su trabajo; aparece como «la plataforma no me deja entrar».
 *
 * Un literal de localhost dentro del código es justamente eso: producción
 * fingiendo estar configurada. Así que en producción esto revienta al arrancar
 * con el nombre de la variable puesto, y en desarrollo devuelve el mismo valor
 * que `.env` documenta, avisando una vez de que lo está deduciendo.
 */
const BASE_LOCAL_DE_DESARROLLO = "http://localhost:3000";
let yaSeAvisoDeLaBase = false;

export function baseDeLaAplicacion(): string {
  const declarada = process.env.APP_BASE_URL?.trim();
  if (declarada) return normalizeBaseUrl(declarada);

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "APP_BASE_URL no está definida. Es el origen público al que vuelve el " +
        "navegador tras autenticarse y tras cerrar sesión; sin ella no hay a dónde " +
        "volver y no se puede adivinar desde el servidor. Defínela en el entorno " +
        "del despliegue (por ejemplo https://www.vinculaterritorio.cl).",
    );
  }

  if (!yaSeAvisoDeLaBase) {
    yaSeAvisoDeLaBase = true;
    console.warn(
      `APP_BASE_URL no está definida; en desarrollo se asume ${BASE_LOCAL_DE_DESARROLLO}. ` +
        "Declárala en el .env de la raíz para que no se deduzca.",
    );
  }
  return BASE_LOCAL_DE_DESARROLLO;
}

function normalizeBaseUrl(baseUrl: string): string {
  const raw = baseUrl.trim();
  if (!raw) return "";
  const withScheme = raw.includes("://") ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

function resolveRedirectUri(): string {
  const explicit = process.env.OIDC_REDIRECT_URI?.trim();
  if (explicit) return explicit;

  return `${baseDeLaAplicacion()}/api/v1/auth/callback`;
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

    // El callback tiene que responder en el MISMO ORIGEN público que la app.
    // La cookie de sesión es HttpOnly, SameSite=Lax y se emite sin atributo
    // `domain`: queda ligada al host que respondió el callback. Con el callback
    // en el host de la API, Google acepta, el usuario vuelve — y vuelve
    // deslogueado, sin error y sin log. Por eso apps/web/next.config.js
    // reescribe /api/v1/:path* hacia API_ORIGIN.
    // Solo se comprueba si APP_BASE_URL está definida: sin ella no hay con qué
    // comparar y bloquear tumbaría un despliegue que hoy funciona.
    const appBaseUrl = process.env.APP_BASE_URL?.trim();
    if (appBaseUrl) {
      const origenDe = (u: string) => {
        try {
          return new URL(u).origin;
        } catch {
          return null;
        }
      };
      const origenApp = origenDe(appBaseUrl);
      const origenCallback = origenDe(config.redirectUri);
      if (origenApp && origenCallback && origenApp !== origenCallback) {
        throw new Error(
          `OIDC_REDIRECT_URI apunta a ${origenCallback} pero la aplicación vive en ${origenApp}. ` +
            "La cookie de sesión se emite en el host que responde el callback, así que la app " +
            "no la vería: el login terminaría bien y el usuario volvería deslogueado. " +
            "Haz que el callback salga por el origen público de la app (API_ORIGIN reescribe /api/v1).",
        );
      }
    }
  }

  return config;
}

export function oidcIsLocalMock(): boolean {
  return isLoopbackHost(resolveOidcConfig().domain);
}
