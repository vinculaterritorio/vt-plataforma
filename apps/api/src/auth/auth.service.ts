/**
 * Flujo BFF de acceso — S-001, ADR-069.
 *
 * Authorization Code + PKCE contra el tenant Auth0, con `connection=google-oauth2`
 * para el botón «Continuar con Google». El navegador nunca ve un token: recibe una
 * cookie opaca y el ID token muere en este proceso (Anexo §12: no JWT en cliente).
 *
 * La clase no toca HTTP ni cookies; eso es del controlador. Aquí sólo está la
 * secuencia, que es lo que hay que poder probar.
 *
 * NO TIENE CONSUMIDOR EN PRODUCCIÓN, y es a propósito (#145). El controlador que
 * la usaba —`auth/auth.controller.ts`— se retiró el 16-09-2026: nunca estuvo en
 * el array `controllers` de ningún módulo, así que ninguna ruta lo alcanzaba,
 * pero seguía siendo una clase `@Controller` a un `import` de distancia de
 * revivir. Las rutas vivas de `/api/v1/auth` son las de `modules/auth`, sobre
 * `OAuthService` y `SessionService` de `@vt/auth`.
 *
 * Se queda porque sus pruebas son la única cobertura viva de dos invariantes que
 * no se prueban en otro sitio: que `auth_event` no lleva PII (`data/privacidad.md`
 * §2) y que ningún mensaje de fallo nombra al proveedor. Lo que sí se fue con el
 * controlador es `cerrarSesion()`, que construía la URL `/v2/logout` de Auth0: el
 * cierre de sesión vive hoy en `modules/auth` y termina en `?reason=cerrada`
 * (#143). Tener aquí una segunda versión, verde en la suite, era una prueba
 * defendiendo el comportamiento que #143 vino a quitar.
 */
import { Injectable } from "@nestjs/common";
import type { OidcConfig } from "./oidc.config";
import {
  crearCodeChallenge,
  crearCodeVerifier,
  crearNonce,
  crearState,
} from "./pkce";
import type { LoginTransactionStore } from "./login-transaction.store";
import type { SessionStore, VtSession } from "./session.store";
import {
  resolverIdentidad,
  type IdentidadAutenticada,
  type IdentityRepository,
} from "./identity.service";
import { verificarIdToken, type ProveedorDeClaves } from "./id-token";
import { registrarAuthEvent } from "./auth.events";
import { nombreVisibleSeguro } from "../common/sanitize";

/** Canje del código por tokens. Se inyecta para poder probar sin salir a la red. */
export type CanjeDeCodigo = (parametros: {
  code: string;
  codeVerifier: string;
}) => Promise<{ id_token?: string; access_token?: string; token_type?: string }>;

export interface DependenciasAuth {
  config: OidcConfig;
  sesiones: SessionStore;
  transacciones: LoginTransactionStore;
  identidades: IdentityRepository;
  claves: ProveedorDeClaves;
  canjear: CanjeDeCodigo;
}

export type CodigoDeFallo =
  | "VT_AUTH_STATE_INVALID"
  | "VT_AUTH_FAILED"
  | "VT_AUTH_LINK_PENDING"
  | "VT_AUTH_NO_MEMBERSHIP"
  | "VT_AUTH_PROVIDER_ERROR";

export type ResultadoCallback =
  | { ok: true; sesion: VtSession; redirectTo: string }
  | { ok: false; codigo: CodigoDeFallo; redirectTo: string };

/**
 * Mensajes de cara a la persona: qué pasó y qué hacer. Sin nombres de servicio.
 *
 * La vinculación y el acceso se piden a la administración de la PLATAFORMA: desde
 * L-196 (decisión del dueño, 07-10-2026) ningún rol de organización da membresías
 * ni resuelve vinculaciones (N4 del CONTRA de #337). El espejo de estos textos en
 * la web —`app/auth/callback/page.tsx` y `app/login/motivos.ts`— dice lo mismo.
 */
export const MENSAJE_DE_FALLO: Record<CodigoDeFallo, string> = {
  VT_AUTH_STATE_INVALID:
    "El enlace de acceso caducó o ya se usó. Vuelve a la pantalla de acceso e inténtalo otra vez.",
  VT_AUTH_FAILED:
    "No pudimos verificar tus credenciales. Vuelve a la pantalla de acceso e inténtalo otra vez.",
  VT_AUTH_LINK_PENDING:
    "Tu cuenta coincide con una identidad existente y necesita revisión de un administrador. " +
    "Escribe a quien administra la plataforma para completar la vinculación.",
  VT_AUTH_NO_MEMBERSHIP:
    "Tu cuenta es válida pero todavía no pertenece a ninguna organización de la plataforma. " +
    "Pide a quien administra la plataforma que te dé acceso.",
  VT_AUTH_PROVIDER_ERROR:
    "El acceso no se completó. Vuelve a la pantalla de acceso e inténtalo otra vez.",
};

/** Sólo rutas internas: '//evil.com' y 'https://evil.com' no son destinos válidos. */
export function rutaInternaSegura(destino: string | undefined, porDefecto: string): string {
  if (!destino) return porDefecto;
  if (!destino.startsWith("/") || destino.startsWith("//")) return porDefecto;
  if (destino.includes("\\")) return porDefecto;
  return destino;
}

@Injectable()
export class AuthService {
  constructor(private readonly deps: DependenciasAuth) {}

  /** Paso 1: guarda la transacción y devuelve la URL de /authorize. */
  async iniciarLogin(opciones: {
    conGoogle: boolean;
    // `| undefined` explícito: con exactOptionalPropertyTypes, `?:` no admite que
    // se pase undefined a propósito, y el controlador lo pasa cuando no hay query.
    redirectTo?: string | undefined;
  }): Promise<string> {
    const { config } = this.deps;
    const codeVerifier = crearCodeVerifier();
    const state = crearState();
    const nonce = crearNonce();
    const connection = opciones.conGoogle ? config.googleConnection : null;

    await this.deps.transacciones.guardar(state, {
      codeVerifier,
      nonce,
      connection,
      redirectTo: rutaInternaSegura(opciones.redirectTo, config.postLoginPath),
      expiresAt: new Date(Date.now() + config.loginTransactionTtlSeconds * 1000),
    });

    registrarAuthEvent({ eventType: "LoginStarted", connection });

    const parametros = new URLSearchParams({
      response_type: "code",
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      scope: config.scope,
      state,
      nonce,
      code_challenge: crearCodeChallenge(codeVerifier),
      code_challenge_method: "S256",
    });
    // Con connection se va directo a Google; sin ella aparece el Universal Login.
    if (connection) parametros.set("connection", connection);

    return `https://${config.domain}/authorize?${parametros.toString()}`;
  }

  /** Paso 2: valida el retorno, resuelve la identidad y abre la sesión. */
  async completarCallback(entrada: {
    code?: string | undefined;
    state?: string | undefined;
    error?: string | undefined;
  }): Promise<ResultadoCallback> {
    const { config } = this.deps;
    const porDefecto = config.postLoginPath;

    if (!entrada.state) return this.fallo("VT_AUTH_STATE_INVALID", porDefecto, null);

    // El state se consume aunque el resto falle: un reintento nace de /auth/login.
    const transaccion = await this.deps.transacciones.consumir(entrada.state);
    if (!transaccion) return this.fallo("VT_AUTH_STATE_INVALID", porDefecto, null);

    const destino = transaccion.redirectTo ?? porDefecto;
    const connection = transaccion.connection;

    // El proveedor puede volver con error (consentimiento denegado, cuenta bloqueada).
    if (entrada.error) return this.fallo("VT_AUTH_PROVIDER_ERROR", destino, connection);
    if (!entrada.code) return this.fallo("VT_AUTH_PROVIDER_ERROR", destino, connection);

    let idToken: string | undefined;
    try {
      const tokens = await this.deps.canjear({
        code: entrada.code,
        codeVerifier: transaccion.codeVerifier,
      });
      idToken = tokens.id_token;
    } catch {
      return this.fallo("VT_AUTH_FAILED", destino, connection);
    }
    if (!idToken) return this.fallo("VT_AUTH_FAILED", destino, connection);

    let claims;
    try {
      claims = await verificarIdToken(idToken, this.deps.claves, {
        issuer: config.issuer,
        audience: config.clientId,
        nonceEsperado: transaccion.nonce,
      });
    } catch {
      // El detalle del fallo criptográfico no sale de aquí.
      return this.fallo("VT_AUTH_FAILED", destino, connection);
    }

    const autenticada: IdentidadAutenticada = {
      provider: "auth0",
      // El sub de Auth0 ya trae la conexión: 'google-oauth2|117…'.
      subject: claims.sub,
      connection: connection ?? claims.sub.split("|")[0] ?? null,
      email: typeof claims.email === "string" ? claims.email : null,
      emailVerified: claims.email_verified === true,
      // #219: el claim no pasa por el pipe de cuerpos; con marcas, el respaldo.
      displayName: nombreVisibleSeguro(claims.name, "Usuario"),
    };

    const resolucion = await resolverIdentidad(this.deps.identidades, autenticada, {
      permitirAprovisionamiento: config.allowJitProvisioning,
    });

    if (resolucion.tipo === "requiere_revision") {
      registrarAuthEvent({
        eventType: "LinkRequested",
        connection: autenticada.connection,
        outcomeCode: resolucion.motivo,
      });
      return this.fallo("VT_AUTH_LINK_PENDING", destino, autenticada.connection, false);
    }
    if (resolucion.tipo === "sin_identidad") {
      return this.fallo("VT_AUTH_NO_MEMBERSHIP", destino, autenticada.connection, false);
    }

    if (resolucion.vinculada) {
      registrarAuthEvent({
        eventType: "IdentityLinked",
        vtIdentityId: resolucion.vtIdentityId,
        connection: autenticada.connection,
      });
    }

    // Sesión sin contexto activo: el contexto lo elige la persona en WF-02 y se
    // revalida contra el servidor (ADR-026). El organizationId no lo trae nadie de fuera.
    const sesion = await this.deps.sesiones.crear(
      {
        identityId: resolucion.vtIdentityId,
        displayName: autenticada.displayName,
        connection: autenticada.connection,
      },
      {
        idleSeconds: config.sessionIdleTtlSeconds,
        absoluteSeconds: config.sessionAbsoluteTtlSeconds,
      },
    );

    registrarAuthEvent({
      eventType: "LoginSucceeded",
      vtIdentityId: resolucion.vtIdentityId,
      connection: autenticada.connection,
    });

    return { ok: true, sesion, redirectTo: destino };
  }

  private fallo(
    codigo: CodigoDeFallo,
    destino: string,
    connection: string | null,
    registrar = true,
  ): ResultadoCallback {
    if (registrar) {
      registrarAuthEvent({ eventType: "LoginFailed", connection, outcomeCode: codigo });
    }
    return { ok: false, codigo, redirectTo: destino };
  }
}

/** Canje real contra Auth0. Cliente confidencial + PKCE (aplicación Regular Web App). */
export function crearCanjeAuth0(config: OidcConfig): CanjeDeCodigo {
  return async ({ code, codeVerifier }) => {
    const respuesta = await fetch(`https://${config.domain}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        code_verifier: codeVerifier,
        redirect_uri: config.redirectUri,
      }).toString(),
    });
    if (!respuesta.ok) throw new Error(`token endpoint ${respuesta.status}`);
    return (await respuesta.json()) as { id_token?: string };
  };
}
