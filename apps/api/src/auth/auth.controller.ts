/**
 * AuthController — S-001. Rutas del BFF bajo /api/v1/auth.
 *
 *   GET  /auth/login            → Universal Login del tenant
 *   GET  /auth/login/google     → directo a Google (connection=google-oauth2)
 *   GET  /auth/callback         → retorno de Auth0: abre sesión y redirige a la app
 *   POST /auth/logout           → revoca la sesión y devuelve la URL de cierre
 *   GET  /auth/status           → qué mecanismos hay disponibles (para la pantalla de acceso)
 *
 * La conexión no se toma de la query: hay una ruta por mecanismo. Aceptar
 * `?connection=` sería dejar que el cliente elija con qué se autentica.
 */
import { Controller, Get, Post, Req, Res, ServiceUnavailableException } from "@nestjs/common";
import type { Request, Response } from "express";
import { loadOidcConfig, oidcConfigurado, type OidcConfig } from "./oidc.config";
import { crearProveedorJwksRemoto } from "./id-token";
import { AuthService, crearCanjeAuth0, MENSAJE_DE_FALLO } from "./auth.service";
import { sessionStore } from "./session.store";
import { loginTransactionStore } from "./login-transaction.store";
import { identityRepository } from "./identity.service";
import { cookieBorrada, cookieDeSesion, leerSid } from "./cookies";
import {
  entradaDeDesarrolloHabilitada,
  existeIdentidad,
  personasDeDesarrollo,
} from "./dev-login";
import { registrarAuthEvent } from "./auth.events";

let servicio: AuthService | null = null;
let configCacheada: OidcConfig | null = null;

/** Se construye al primer uso: así la API arranca aunque A6 siga sin tenant. */
function obtenerServicio(): { servicio: AuthService; config: OidcConfig } {
  if (!servicio || !configCacheada) {
    const config = loadOidcConfig();
    configCacheada = config;
    servicio = new AuthService({
      config,
      sesiones: sessionStore,
      transacciones: loginTransactionStore,
      identidades: identityRepository,
      claves: crearProveedorJwksRemoto(config.issuer),
      canjear: crearCanjeAuth0(config),
    });
  }
  return { servicio, config: configCacheada };
}

/** Permite a las pruebas y al arranque local sustituir las dependencias reales. */
export function fijarAuthService(nuevo: AuthService | null, config: OidcConfig | null): void {
  servicio = nuevo;
  configCacheada = config;
}

function exigirConfiguracion(): void {
  if (!oidcConfigurado() && !servicio) {
    // Qué pasó y qué hacer; sin nombrar el servicio ni volcar variables.
    throw new ServiceUnavailableException({
      error: {
        code: "VT_AUTH_UNAVAILABLE",
        message:
          "El acceso con cuenta institucional todavía no está habilitado en este entorno. " +
          "Avisa a quien administra la plataforma.",
        correlationId: "",
      },
    });
  }
}

@Controller("auth")
export class AuthController {
  @Get("status")
  async estado() {
    const disponible = oidcConfigurado() || servicio !== null;
    // La pantalla de acceso pinta sus botones con esto, en vez de ofrecer enlaces
    // muertos: los mecanismos los declara el servidor, no el HTML.
    const mecanismos = disponible
      ? [{ id: "google", etiqueta: "Continuar con Google", ruta: "/api/v1/auth/login/google" }]
      : [];

    const personas = await personasDeDesarrollo();
    return {
      disponible,
      mecanismos,
      // Presente sólo con AUTH_DEV_LOGIN=true fuera de producción. La pantalla lo
      // dibuja aparte y rotulado, para que nadie lo confunda con un acceso real.
      desarrollo: personas.map((persona) => ({
        ...persona,
        ruta: `/api/v1/auth/dev/login?identityId=${encodeURIComponent(persona.identityId)}`,
      })),
    };
  }

  /**
   * Puerta de servicio: abre sesión como una persona sembrada, sin comprobar nada.
   * Existe únicamente porque sin tenant (A6) no hay otra forma de entrar.
   */
  @Get("dev/login")
  async loginDeDesarrollo(@Req() req: Request, @Res() res: Response) {
    if (!entradaDeDesarrolloHabilitada()) {
      throw new ServiceUnavailableException({
        error: {
          code: "VT_AUTH_UNAVAILABLE",
          message: "El acceso con cuenta institucional todavía no está habilitado en este entorno.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const identityId = typeof req.query.identityId === "string" ? req.query.identityId : "";
    const nombre = await existeIdentidad(identityId);
    if (!nombre) {
      registrarAuthEvent({ eventType: "LoginFailed", outcomeCode: "VT_DEV_LOGIN_IDENTIDAD_INVALIDA" });
      return res.redirect(302, "/login?reason=VT_AUTH_FAILED");
    }

    // Igual que el login real: la sesión nace SIN contexto activo (ADR-026).
    const sesion = await sessionStore.crear(
      { identityId, displayName: nombre, connection: "dev" },
      { idleSeconds: 60 * 60, absoluteSeconds: 12 * 60 * 60 },
    );

    registrarAuthEvent({
      eventType: "LoginSucceeded",
      vtIdentityId: identityId,
      connection: "dev",
      // Código propio: una sesión de servicio no debe confundirse con una legítima.
      outcomeCode: "VT_DEV_LOGIN",
    });

    res.setHeader("cache-control", "no-store");
    res.setHeader(
      "set-cookie",
      cookieDeSesion(sesion.sid, {
        secure: process.env.NODE_ENV === "production",
        maxAgeSeconds: 12 * 60 * 60,
      }),
    );
    return res.redirect(302, "/contexto");
  }

  @Get("login")
  async login(@Req() req: Request, @Res() res: Response) {
    return this.redirigirAAutorizar(req, res, false);
  }

  @Get("login/google")
  async loginGoogle(@Req() req: Request, @Res() res: Response) {
    return this.redirigirAAutorizar(req, res, true);
  }

  private async redirigirAAutorizar(req: Request, res: Response, conGoogle: boolean) {
    exigirConfiguracion();
    const { servicio: svc } = obtenerServicio();
    const destino = typeof req.query.redirect_to === "string" ? req.query.redirect_to : undefined;
    const url = await svc.iniciarLogin({ conGoogle, redirectTo: destino });
    // Sin caché: la URL lleva state y nonce de un solo uso.
    res.setHeader("cache-control", "no-store");
    return res.redirect(302, url);
  }

  @Get("callback")
  async callback(@Req() req: Request, @Res() res: Response) {
    exigirConfiguracion();
    const { servicio: svc, config } = obtenerServicio();

    const resultado = await svc.completarCallback({
      code: typeof req.query.code === "string" ? req.query.code : undefined,
      state: typeof req.query.state === "string" ? req.query.state : undefined,
      error: typeof req.query.error === "string" ? req.query.error : undefined,
    });

    res.setHeader("cache-control", "no-store");

    if (!resultado.ok) {
      // La pantalla de callback (26-callback) muestra el estado de error con este código.
      const parametros = new URLSearchParams({ status: "error", code: resultado.codigo });
      return res.redirect(302, `${config.appBaseUrl}/auth/callback?${parametros.toString()}`);
    }

    res.setHeader(
      "set-cookie",
      cookieDeSesion(resultado.sesion.sid, {
        secure: config.cookieSecure,
        maxAgeSeconds: config.sessionAbsoluteTtlSeconds,
      }),
    );
    const parametros = new URLSearchParams({ status: "ok", next: resultado.redirectTo });
    return res.redirect(302, `${config.appBaseUrl}/auth/callback?${parametros.toString()}`);
  }

  @Post("logout")
  async logout(@Req() req: Request, @Res() res: Response) {
    exigirConfiguracion();
    const { servicio: svc, config } = obtenerServicio();
    const sid = leerSid(req.headers.cookie);
    const logoutUrl = await svc.cerrarSesion(sid);

    res.setHeader("cache-control", "no-store");
    res.setHeader("set-cookie", cookieBorrada({ secure: config.cookieSecure }));
    // El cliente navega a esta URL para cerrar también la sesión del proveedor.
    return res.status(200).json({ logoutUrl });
  }
}

export { MENSAJE_DE_FALLO };
