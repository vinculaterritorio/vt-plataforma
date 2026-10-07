/**
 * AuthController — endpoints OAuth + sesión BFF
 * Requisito: S-001 (Autenticación y sesión, VT-INT-IAM-001, VT-SEC-API-001)
 * Spec: RFC 6234 (PKCE), OpenID Connect 1.0 Core
 *
 * Endpoints:
 * - GET /api/v1/auth/providers
 * - GET /api/v1/auth/login
 * - GET /api/v1/auth/callback
 * - GET /api/v1/auth/logout
 * - GET /api/v1/auth/status
 */

import { Controller, Get, Post, Req, Res, Query, HttpException, HttpStatus, Inject } from "@nestjs/common";
import { Request, Response } from "express";
import { randomUUID } from "crypto";
import { OAuthService, SessionService, DecodedIdToken, readSessionCookie } from "@vt/auth";
import { createHash } from "node:crypto";
import {
  guardarTransaccionLogin,
  consumirTransaccionLogin,
} from "../../db/auth-transaction.repository";
import { baseDeLaAplicacion, oidcIsLocalMock } from "./oidc.config";
import { isJitProvisioningEnabled, resolveIdentity, resolveOrProvisionIdentity } from "../../db/identity.repository";
import { findActiveMembership, toContextOption } from "../../db/membership.repository";
import {
  concederPlataformaPendiente,
  findOrganization,
  isPlatformAdmin,
} from "../../db/platform-admin.repository";
import { concederMembresiasPendientes } from "../../db/membresia-pendiente.repository";
// La emisión de SessionStarted vive FUERA de modules/ a propósito: importar
// "../audit/audit.service" desde aquí es la arista auth -> audit, que
// `scripts/check-boundaries.mjs` marca como infracción (ARISTAS_MAXIMAS = 12,
// las 12 en uso: no se puede publicar una decimotercera sin quitar otra). El
// porqué completo, y por qué no vale registrarAuthEvent, está en auth.events.ts.
import {
  registrarSesionIniciada,
  registrarMembresiasPorInvitacion,
  registrarInvitacionesNoAplicadas,
  registrarInvitacionesFueraDeRegla,
  registrarPlataformaNoAplicada,
  codigoDeError,
  AVISO_INVITACION_NO_APLICADA,
  AVISO_INVITACION_NO_COMPROBADA,
} from "../../auth/auth.events";

function isInfraDbError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  if (!code) return false;
  // PG network/auth/bootstrap failures más comunes en desarrollo local.
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "28P01" ||
    code.startsWith("08")
  );
}

/**
 * Motivos que `/login` sabe pintar en castellano (MOTIVOS en login/page.tsx).
 * El código viaja en la URL, pero quien lo lee es la pantalla, no la persona.
 */
type MotivoDeIngreso =
  | "VT_AUTH_PROVIDER_ERROR"
  | "VT_AUTH_STATE_INVALID"
  | "VT_AUTH_FAILED"
  | "VT_AUTH_NO_MEMBERSHIP"
  | "VT_AUTH_CUENTA_DESHABILITADA"
  | "VT_AUTH_SERVICIO_NO_DISPONIBLE"
  | "VT_AUTH_ERROR_INESPERADO";

/**
 * Un ingreso que falla NO es una respuesta de API: es una NAVEGACIÓN.
 *
 * `/auth/login` y `/auth/callback` sólo se alcanzan como navegación de nivel
 * superior —la segunda es el destino al que el proveedor devuelve el navegador—.
 * Cuando ahí se lanzaba una HttpException, el filtro global la convertía en el
 * envelope JSON, y la persona terminaba leyendo esto en la pestaña:
 *
 *     {"error":{"code":"VT_VALIDATION_FAILED","message":"Falta información del
 *      proveedor de identidad...","correlationId":"dc2c17c9-…","details":[]}}
 *
 * El mensaje estaba bien escrito y aun así la pantalla estaba mal: CLAUDE.md
 * prohíbe enseñar identificadores internos y códigos sin traducir, y ADR-070
 * dice que el sitio donde se comunica un acceso fallido es `/login`. El envelope
 * sigue siendo lo correcto para quien llama al API de verdad; para estas dos
 * rutas, no.
 *
 * El destino sólo se conserva si es una ruta propia: un parámetro de la URL no
 * es autoridad y aquí no se abre un redirect a otro sitio (ADR-026).
 */
function ingresoFallido(res: Response, motivo: MotivoDeIngreso, destino?: string): void {
  const url = new URL(`${baseDeLaAplicacion()}/login`);
  url.searchParams.set("reason", motivo);
  if (esRutaPropia(destino)) url.searchParams.set("redirect_to", destino!);
  res.redirect(url.toString());
}

/**
 * Almacenamiento de PKCE en flight (state → verifier).
 * In-process: válido en dev local; en serverless requiere store durable (P-25).
 *
 * ────────────────────────── POR QUÉ SE PURGA Y POR QUÉ TIENE TOPE (18-09-2026)
 *
 * `GET /api/v1/auth/login` es una ruta PÚBLICA y mete aquí una entrada con su
 * `codeVerifier`. Sólo se borraba cuando volvía el callback, y nada purgaba lo
 * caducado: cada ingreso que no termina —la pestaña que se cierra, el proveedor
 * que no vuelve, un rastreador que toca la ruta— dejaba un secreto en memoria
 * para siempre. En una demo no se nota; a escala nacional son una fuga
 * proporcional a los ingresos abandonados y una superficie que se empuja desde
 * fuera sin autenticarse, porque para crecer el mapa basta con pedir login.
 *
 * Dos mitades, y hacen falta las dos: se purga lo vencido en cada escritura, y
 * hay un TOPE que no se puede pasar ni aunque todo siga vigente —diez mil logins
 * en el mismo minuto están todos vivos y la purga no tendría nada que tirar—.
 * Al desalojar se va el que caduca ANTES.
 *
 * Esto NO sustituye al store durable de P-25: sigue siendo memoria del proceso,
 * y lo que hace que el ingreso sobreviva a otra instancia es la cookie de
 * contingencia de más abajo. Lo que cierra es el crecimiento sin freno.
 */
type PkceEnVuelo = {
  codeVerifier: string;
  state: string;
  expiresAt: number;
  redirectTo?: string;
  /** Hash del nonce enviado en /authorize; nunca el nonce en claro. */
  nonceHash?: string;
};

const pkceInFlight = new Map<string, PkceEnVuelo>();

/**
 * Cuántas transacciones de login caben a la vez.
 *
 * Diez mil entradas son unos dos megabytes. Es holgado para los ingresos
 * simultáneos reales de una plataforma nacional —que se cuentan por centenares—
 * y acotado frente a quien pida la ruta en bucle.
 */
export const TOPE_PKCE_EN_VUELO = 10_000;

/** Guarda una transacción, purgando lo vencido y respetando el tope. */
export function recordarPkce(state: string, dato: PkceEnVuelo, ahora: number = Date.now()): void {
  for (const [clave, fila] of pkceInFlight) {
    if (fila.expiresAt <= ahora) pkceInFlight.delete(clave);
  }
  // Aunque no hubiera nada que purgar: el tope es lo que cierra el empujón.
  while (pkceInFlight.size >= TOPE_PKCE_EN_VUELO) {
    let victima: string | null = null;
    let menor = Infinity;
    for (const [clave, fila] of pkceInFlight) {
      if (fila.expiresAt < menor) {
        menor = fila.expiresAt;
        victima = clave;
      }
    }
    if (victima === null) break;
    pkceInFlight.delete(victima);
  }
  pkceInFlight.set(state, dato);
}

/**
 * Devuelve la transacción y la borra. UNA sola vez: un callback repetido no la
 * reusa. Devuelve también la CADUCADA —quien decide qué hacer con ella es el
 * callback, que distingue «no está» (cae a la cookie) de «venció» (rechaza)—.
 */
export function tomarPkce(state: string): PkceEnVuelo | null {
  const dato = pkceInFlight.get(state) ?? null;
  pkceInFlight.delete(state);
  return dato;
}

/** Borra sin devolver. No falla si no estaba. */
export function olvidarPkce(state: string): void {
  pkceInFlight.delete(state);
}

/** Sólo para pruebas: cuántas hay y vaciarlas. */
export function cuantosPkceEnVuelo(): number {
  return pkceInFlight.size;
}
export function vaciarPkceEnVuelo(): void {
  pkceInFlight.clear();
}

const PKCE_COOKIE = "vt_login";

/**
 * Una ruta de vuelta aceptable: propia, no un destino en otro dominio.
 *
 * Empieza por "/", no por "//" —que seria otro host—, no lleva barra invertida,
 * y no tiene ningun caracter por debajo del espacio, que es donde viven los de
 * control con los que se parte una cabecera.
 *
 * Estaba escrito en linea dentro de `login`. Se extrae porque ahora hay DOS
 * sitios que reciben un `redirectTo` de fuera —la query y la cookie de
 * contingencia— y una comprobacion de seguridad duplicada es una comprobacion
 * que se va a desincronizar. Lo que vuelve en la cookie se valida otra vez: que
 * lo hayamos escrito nosotros no lo convierte en confiable.
 */
function esRutaPropia(destino: string | undefined): destino is string {
  return (
    destino?.startsWith("/") === true &&
    !destino.startsWith("//") &&
    !destino.includes("\\") &&
    [...destino].every((c) => (c.codePointAt(0) ?? 0) > 0x20)
  );
}

/**
 * Serializa el PKCE en flight para la cookie de contingencia.
 *
 * El destino va en base64url y no en claro: el separador es ".", y una ruta
 * puede traer cualquier cosa. base64url no produce puntos ni signos de
 * porcentaje, asi que no se pelea ni con el separador ni con la codificacion que
 * Express aplica al valor de la cookie.
 */
export function serializePkceCookie(
  state: string,
  codeVerifier: string,
  redirectTo?: string,
  nonceHash?: string,
): string {
  const base = `${state}.${codeVerifier}`;
  if (!redirectTo && !nonceHash) return base;
  // El destino puede faltar y el hash del nonce estar: el hueco se deja VACÍO en
  // vez de correr los campos, que es como se desincronizan los formatos.
  const destino = redirectTo ? Buffer.from(redirectTo, "utf8").toString("base64url") : "";
  if (!nonceHash) return `${base}.${destino}`;
  return `${base}.${destino}.${nonceHash}`;
}

export function parsePkceCookie(
  cookieHeader: string | undefined,
): { state: string; codeVerifier: string; redirectTo?: string; nonceHash?: string } | null {
  if (!cookieHeader) return null;
  const part = cookieHeader
    .split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${PKCE_COOKIE}=`));
  if (!part) return null;
  const raw = decodeURIComponent(part.slice(PKCE_COOKIE.length + 1));
  const [state, codeVerifier, destinoCodificado, nonceHash] = raw.split(".", 4);
  if (!state || !codeVerifier) return null;
  /*
   * Una cookie de DOS campos es de antes del nonce (18-09-2026): sigue sirviendo
   * para recuperar el ingreso, sólo que sin nonce que comprobar. Vale la pena
   * aceptarla: si no, todo el que estuviera en la pantalla de Google durante el
   * despliegue se quedaría fuera.
   */
  if (!destinoCodificado && !nonceHash) return { state, codeVerifier };
  if (!destinoCodificado) return { state, codeVerifier, ...(nonceHash ? { nonceHash } : {}) };

  /*
   * Se descodifica dentro de un try y se REVALIDA: esta cookie la escribimos
   * nosotros, pero llega del navegador y alli ha podido cambiar. Si no sale una
   * ruta propia se ignora el destino y se sigue con el ingreso — perder la ruta
   * de vuelta es un incordio, rechazar el login entero es una regresion.
   */
  try {
    const destino = Buffer.from(destinoCodificado, "base64url").toString("utf8");
    if (esRutaPropia(destino)) {
      return { state, codeVerifier, redirectTo: destino, ...(nonceHash ? { nonceHash } : {}) };
    }
  } catch {
    /* cookie manipulada: se ignora el destino, no el ingreso */
  }
  return { state, codeVerifier, ...(nonceHash ? { nonceHash } : {}) };
}

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(OAuthService) private readonly oauthService: OAuthService,
    @Inject(SessionService) private readonly sessionService: SessionService
  ) {}

  /**
   * GET /api/v1/auth/providers — modo del IdP para la UI (sin secretos).
   * No exige sesión: la pantalla de acceso pregunta aquí si puede entrar.
   */
  @Get("providers")
  providers() {
    const mock = oidcIsLocalMock();
    const disponible = !mock;
    return {
      mode: mock ? "mock" : "google",
      jitProvisioning: isJitProvisioningEnabled(),
      disponible,
      mecanismos: disponible
        ? [{ id: "google", etiqueta: "Continuar con Google", ruta: "/api/v1/auth/login" }]
        : [],
    };
  }

  /**
   * GET /api/v1/auth/login
   * PKCE + redirect al authorization_endpoint del discovery (Google o mock).
   */
  @Get("login")
  async login(
    @Res() res: Response,
    @Query("redirect_to") redirectTo?: string,
    @Query("login_hint") loginHint?: string,
  ) {
    try {
      const pkce = this.oauthService.generatePKCE();
      const state = this.generateState();
      /*
       * El `nonce` ata el id_token a ESTA petición: el proveedor lo devuelve
       * dentro del token y el callback comprueba que es el mismo. Hasta hoy no se
       * enviaba ninguno, así que un id_token válido conseguido en otra parte no
       * se distinguía del nuestro. Se guarda HASHEADO en los tres sitios donde
       * puede sobrevivir —memoria, base y cookie—: lo que está en reposo no sirve
       * para fabricar una petición.
       */
      const nonce = this.generateState();
      const nonceHash = createHash("sha256").update(nonce).digest("hex");
      const inFlight: PkceEnVuelo = {
        codeVerifier: pkce.codeVerifier,
        state,
        expiresAt: Date.now() + 10 * 60 * 1000,
        nonceHash,
      };
      if (esRutaPropia(redirectTo)) {
        inFlight.redirectTo = redirectTo;
      }
      recordarPkce(state, inFlight);

      /*
       * Y en la BASE, que es lo que hace que el ingreso sobreviva a OTRA
       * instancia: con un balanceador delante, el callback puede caer en la que
       * no atendió el login, y el `Map` de arriba es de este proceso. Es el
       * bloqueo P-25; la tabla estaba diseñada desde el DDL 0004 y no la escribía
       * nadie.
       */
      await guardarTransaccionLogin(state, {
        codeVerifier: pkce.codeVerifier,
        nonceHash,
        connection: null,
        redirectTo: inFlight.redirectTo ?? null,
        expiresAt: inFlight.expiresAt,
      });

      const authParams: { state: string; codeChallenge: string; loginHint?: string; nonce: string } = {
        state,
        nonce,
        codeChallenge: pkce.codeChallenge,
      };
      if (oidcIsLocalMock() && loginHint) authParams.loginHint = loginHint;
      const authUrl = await this.oauthService.buildAuthorizeUrl(authParams);

      /*
       * El destino viaja TAMBIEN en la cookie, no solo en `pkceInFlight`.
       *
       * `pkceInFlight` es un Map en memoria del proceso. En local se pierde cada
       * vez que la API se reinicia, y en desarrollo eso pasa con cada recarga en
       * caliente — justo mientras la persona esta en la pantalla de Google, que
       * es cuando mas tiempo pasa fuera. Al volver, el `state` se recuperaba de
       * esta cookie (por eso el ingreso funcionaba) pero el destino no estaba en
       * ella, asi que se caia al `/mi-trabajo` por defecto.
       *
       * Ese es el sintoma de «el sistema no respeta redirect_to»: no es que el
       * parametro no llegue, es que se evapora con el proceso. Ahora sobrevive
       * al reinicio porque vive donde vive el resto del intento.
       *
       * Sigue siendo HttpOnly y acotada a /api/v1/auth: no es un dato que el
       * navegador deba leer ni mandar a ninguna otra ruta.
       */
      res.cookie(PKCE_COOKIE, serializePkceCookie(state, pkce.codeVerifier, inFlight.redirectTo, nonceHash), {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 10 * 60 * 1000,
        path: "/api/v1/auth",
      });

      return res.redirect(authUrl);
    } catch (error) {
      // Sólo el código (#275): el mensaje puede reflejar el `login_hint`, que
      // con Google suele ser un correo.
      console.error("[auth] Falló el inicio del ingreso:", codigoDeError(error));
      return ingresoFallido(res, "VT_AUTH_ERROR_INESPERADO", redirectTo);
    }
  }

  /**
   * GET /api/v1/auth/callback?code=...&state=...
   */
  @Get("callback")
  async callback(
    @Req() req: Request,
    @Res() res: Response,
    @Query("code") code?: string,
    @Query("state") state?: string,
    @Query("error") error?: string,
  ) {
    try {
      if (error) {
        console.error("OIDC provider error:", error);
        return ingresoFallido(res, "VT_AUTH_PROVIDER_ERROR");
      }

      // QA2-01: los fallos del callback hablan español y jamás enseñan el detalle
      // técnico del proveedor. Desde el 16-09-2026 tampoco salen como envelope
      // JSON: vuelven a `/login` con un motivo, que es donde se comunican
      // (ADR-070). Ver `ingresoFallido`.
      if (!code || !state) {
        return ingresoFallido(res, "VT_AUTH_PROVIDER_ERROR");
      }

      /*
       * Se consumen LOS DOS almacenes, siempre, y antes de nada.
       *
       * El de memoria primero y en síncrono: entre leerlo y borrarlo no cabe otro
       * callback. El de la base después, con un UPDATE atómico.
       *
       * Consumir sólo el que responde NO vale, y lo cazó la suite de aceptación
       * al primer intento: el primer callback tomaba la fila del `Map` y dejaba la
       * de la base sin consumir, así que un callback REPETIDO la encontraba y
       * llegaba hasta el canje —donde fallaba por otro motivo, con otro mensaje—.
       * Dos almacenes y un solo consumo es un state que ya no es de un solo uso.
       */
      const enMemoria = tomarPkce(state);
      const enBase = await consumirTransaccionLogin(state);
      let pkceData: PkceEnVuelo | null =
        enMemoria ??
        (enBase
          ? {
              state,
              codeVerifier: enBase.codeVerifier,
              expiresAt: enBase.expiresAt,
              ...(enBase.redirectTo ? { redirectTo: enBase.redirectTo } : {}),
              nonceHash: enBase.nonceHash,
            }
          : null);
      if (!pkceData) {
        const cookiePkce = parsePkceCookie(req.headers.cookie);
        if (cookiePkce?.state === state) {
          pkceData = {
            state,
            codeVerifier: cookiePkce.codeVerifier,
            expiresAt: Date.now() + 5 * 60 * 1000,
          };
          // Sin esto, recuperarse del reinicio costaba la ruta de vuelta.
          if (cookiePkce.redirectTo) pkceData.redirectTo = cookiePkce.redirectTo;
          if (cookiePkce.nonceHash) pkceData.nonceHash = cookiePkce.nonceHash;
        }
      }
      if (!pkceData) {
        res.cookie(PKCE_COOKIE, "", {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 0,
          path: "/api/v1/auth",
        });
        return ingresoFallido(res, "VT_AUTH_STATE_INVALID");
      }

      if (pkceData.expiresAt < Date.now()) {
        olvidarPkce(state);
        res.cookie(PKCE_COOKIE, "", {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          maxAge: 0,
          path: "/api/v1/auth",
        });
        return ingresoFallido(res, "VT_AUTH_STATE_INVALID");
      }

      // R-4/CB-4: intercambio + verificación REAL de firma (JWKS). Un token
      // con firma, issuer, audiencia o expiración inválida NO entra: 401 con
      // mensaje claro; el porqué exacto queda solo en el log del servidor.
      let idToken: DecodedIdToken;
      let sessionTtl: number;
      try {
        const tokens = await this.oauthService.exchangeCodeForToken(code, pkceData.codeVerifier);
        idToken = await this.oauthService.verifyIdToken(tokens.id_token, {
          // Sólo si la transacción trae hash: una cookie de antes del nonce no lo
          // tiene, y rechazar ahí dejaría fuera a quien estuviera ingresando
          // durante el despliegue.
          ...(pkceData.nonceHash ? { nonceHashEsperado: pkceData.nonceHash } : {}),
        });
        sessionTtl = tokens.expires_in;
      } catch (err) {
        // Sólo el código (#275): el mensaje puede traer el `error_description`
        // del proveedor o valores de los claims del token.
        console.error(
          "[auth] Falló el canje o la verificación del token OIDC:",
          codigoDeError(err),
        );
        return ingresoFallido(res, "VT_AUTH_FAILED", pkceData.redirectTo);
      }

      const claims: { email?: string; name?: string; emailVerified?: boolean } = {};
      if (idToken.email) claims.email = idToken.email;
      if (idToken.name) claims.name = idToken.name;
      if (idToken.emailVerified) claims.emailVerified = true;

      let identity;
      try {
        identity = await resolveOrProvisionIdentity(idToken.sub, claims);
      } catch (err) {
        if (isInfraDbError(err)) {
          return ingresoFallido(res, "VT_AUTH_SERVICIO_NO_DISPONIBLE", pkceData.redirectTo);
        }
        throw err;
      }

      if (!identity) {
        return ingresoFallido(res, "VT_AUTH_NO_MEMBERSHIP");
      }

      if (identity.deactivated) {
        return ingresoFallido(res, "VT_AUTH_CUENTA_DESHABILITADA");
      }

      // 0052: otorgamiento pendiente de capacidad de plataforma. Solo con correo
      // VERIFICADO por el IdP; los correos los registra operación, no el código.
      // Va antes de crear la sesión para que este mismo ingreso ya sea de
      // plataforma (la capacidad se resuelve por petición). Un fallo aquí no
      // tumba el ingreso: se reintenta en el próximo. Del error sale solo el
      // código: el mensaje de pg puede traer el valor de la clave (el correo).
      //
      // #267: no tumbar el ingreso NO es callarse (el mismo arreglo que #253).
      // Si había un otorgamiento vivo —o no se pudo saber—, queda
      // `PlatformGrantNotApplied` en `auth_event` y la pantalla recibe `aviso=`.
      // A quien no tenía ninguno no se le habla de un permiso de plataforma.
      const avisos: string[] = [];
      try {
        await concederPlataformaPendiente(
          identity.vtIdentityId,
          claims.email,
          claims.emailVerified === true,
        );
      } catch (err) {
        console.error(
          "[auth] No se pudo aplicar el otorgamiento pendiente de plataforma:",
          codigoDeError(err),
        );
        const aviso = await registrarPlataformaNoAplicada(
          identity.vtIdentityId,
          claims.email,
          claims.emailVerified === true,
        );
        if (aviso) avisos.push(aviso);
      }

      /*
       * 0060: las invitaciones a organizaciones de esta persona. Mismas
       * condiciones que la de arriba --sólo correo VERIFICADO-- y mismo trato al
       * fallo: no tumba el ingreso, se reintenta en el próximo.
       *
       * Va aquí, ANTES de crear la sesión, porque si fuera después la persona
       * entraría una vez a un producto vacío y tendría que recargar. Que es
       * exactamente el paseo que esta función existe para quitar.
       *
       * #253: no tumbar el ingreso NO es callarse. Si la concesión falla, la
       * persona entra igual --bloquearla por un paso secundario la dejaría fuera
       * también de lo que ya tenía--, pero el fallo queda en la bitácora de la
       * organización que invitó y la pantalla recibe `aviso=` para decirle qué
       * pasó y qué hacer. Sólo se avisa si había invitación viva: a quien no
       * tenía ninguna no se le habla de una invitación. Si no se pudo saber, el
       * aviso es otro (VT_INVITATION_UNCHECKED) y no afirma que la hubiera.
       */
      let concedidas: Awaited<ReturnType<typeof concederMembresiasPendientes>> = [];
      try {
        concedidas = await concederMembresiasPendientes(
          identity.vtIdentityId,
          claims.email,
          claims.emailVerified === true,
        );
        // #333 (I-4): la concesión se salta las invitaciones cuyo rol no es el
        // del tipo de la organización que invita, para no perder las demás. No
        // se calla: queda en la bitácora de esa organización y la persona
        // recibe el mismo aviso que cuando una invitación no se pudo aplicar.
        // UNA vez por invitación: en los ingresos siguientes ya consta, la
        // función devuelve 0 y no se vuelve a avisar.
        const saltadas = await registrarInvitacionesFueraDeRegla(
          identity.vtIdentityId,
          claims.email,
          claims.emailVerified === true,
        );
        if (saltadas !== null && saltadas > 0) avisos.push(AVISO_INVITACION_NO_APLICADA);
      } catch (err) {
        const codigo = codigoDeError(err);
        console.error("[auth] No se pudieron aplicar las invitaciones pendientes:", codigo);
        const vivas = await registrarInvitacionesNoAplicadas(
          identity.vtIdentityId,
          claims.email,
          claims.emailVerified === true,
          codigo,
        );
        // QA de #253 (H1): si ni siquiera se pudo leer, no se afirma que había
        // una invitación; se dice que no se pudo comprobar.
        if (vivas === null) avisos.push(AVISO_INVITACION_NO_COMPROBADA);
        else if (vivas > 0) avisos.push(AVISO_INVITACION_NO_APLICADA);
      }
      // La constancia va APARTE de la concesión y no puede tumbarla: si la
      // bitácora falla, la persona ya tiene su membresía y eso no se deshace.
      // No rechaza nunca; su fallo queda en el log (y no se avisa a la persona
      // de algo que no le afecta: su membresía está).
      await registrarMembresiasPorInvitacion(identity.vtIdentityId, concedidas);

      let vt_sid: string;
      try {
        vt_sid = await this.sessionService.createSession(
          identity.vtIdentityId,
          sessionTtl,
        );

        // T-02: SessionStarted es lo que hace medible el MAU (M-02: PersonIds
        // distintos con SessionStarted). La transacción, la resolución del tenant
        // y el tragarse el fallo —auditar no puede tumbar un login que ya salió
        // bien— están dentro de registrarSesionIniciada, que no rechaza nunca.
        //
        // El merge mandaba aquí también `timestamp: new Date().toISOString()`. Se
        // quita: `timestamp` no está en CLAVES_DE_DETALLE y el CHECK de la
        // migración 0040 sólo rechaza valores CON ESPACIOS, así que un ISO-8601
        // habría pasado sin que nada lo parase —la cuarta puerta de la clase que
        // cerró 495065f—. La hora la pone el motor en `audit_event.occurred_at`.
        await registrarSesionIniciada(identity.vtIdentityId, {
          provider: oidcIsLocalMock() ? "mock" : "google",
        });
      } catch (err) {
        if (isInfraDbError(err)) {
          return ingresoFallido(res, "VT_AUTH_SERVICIO_NO_DISPONIBLE", pkceData.redirectTo);
        }
        throw err;
      }

      olvidarPkce(state);

      res.cookie("vt_sid", vt_sid, {
        /*
         * Express ya pone "/" por defecto (`express/lib/response.js`: si
         * `opts.path == null`, `opts.path = "/"`), asi que esto NO cambia la
         * cabecera que sale hoy — comprobado emitiendola: `Path=/`. Se escribe
         * porque `clearCookie` de mas abajo declara `path: "/"` y tiene que
         * coincidir EXACTAMENTE para borrarla: con el par escrito en un solo
         * sitio, cambiar uno sin el otro deja un cierre de sesion que no cierra.
         */
        path: "/",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: sessionTtl * 1000,
      });
      res.cookie(PKCE_COOKIE, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 0,
        path: "/api/v1/auth",
      });

      const appBase = baseDeLaAplicacion();
      /*
       * El destino por defecto es `/mi-trabajo`, no `/`.
       *
       * Desde el merge del 07-09-2026 la raíz es la LANDING PÚBLICA y la home de
       * trabajo vive en `/mi-trabajo`. Dejar `/` aquí depositaba a quien acababa
       * de autenticarse en la portada de marketing, que al detectar sesión hace
       * `router.replace('/mi-trabajo')`: funcionaba, pero por rebote, con un
       * parpadeo, y dependiendo de que ese efecto de la landing siguiera ahí.
       */
      const target = pkceData.redirectTo
        ? new URL(pkceData.redirectTo, appBase).toString()
        : `${appBase}/mi-trabajo`;
      if (avisos.length === 0) return res.redirect(target);
      // #253/#267: códigos fijos que la web traduce (AvisoDeIngreso), nunca
      // texto. Uno por cosa que no se pudo hacer: pueden ser dos a la vez.
      const conAviso = new URL(target);
      for (const aviso of avisos) conAviso.searchParams.append("aviso", aviso);
      return res.redirect(conAviso.toString());
    } catch (error) {
      // Sólo el código (#275): aquí llegan los errores de provisionar la
      // identidad, cuya consulta lleva el correo de los claims.
      console.error("[auth] Error inesperado en el callback:", codigoDeError(error));
      // Nada sale de aquí como JSON: esto es una navegación, y lo único que la
      // persona debe ver es la pantalla de acceso diciendo qué pasó. El porqué
      // técnico queda en el log del servidor, que es donde sirve.
      return ingresoFallido(res, "VT_AUTH_ERROR_INESPERADO");
    }
  }

  @Post("logout")
  async logoutPost(@Req() req: Request, @Res() res: Response) {
    const logoutUrl = await this.revokeSession(req, res);
    return res.status(200).json({ logoutUrl });
  }

  /**
   * Cerrar sesión SIEMPRE borra la cookie, aunque la base falle.
   *
   * Restaurado el 07-09-2026. La versión de HEAD envolvía esto en `try/catch` y
   * el merge se lo llevó: sin la captura, si `destroySession` lanzaba —basta con
   * el pool agotado— el `clearCookie` de la línea siguiente NO corría, y quien
   * pulsaba «Cerrar sesión» recibía un 500 **y se quedaba con la cookie puesta**.
   * Es el peor de los dos fallos posibles: creer que has salido y no haber
   * salido. Y en un ordenador compartido eso es exactamente el caso que el botón
   * existe para cubrir.
   *
   * El orden importa y es el que está escrito: primero se intenta revocar en el
   * servidor —que es lo que corta la sesión de verdad para todos los
   * dispositivos— y pase lo que pase se borra la cookie de éste. Si la revocación
   * falló, la sesión sigue viva en la base hasta que caduque, y eso se dice por
   * consola en vez de esconderlo: es una revocación a medias, no un éxito.
   */
  private async revokeSession(req: Request, res: Response): Promise<string> {
    const sid = readSessionCookie(req.headers.cookie);
    try {
      if (sid) await this.sessionService.destroySession(sid);
    } catch (error) {
      console.error(
        "Logout: la sesión no se pudo revocar en el servidor; se borra la cookie igualmente:",
        error instanceof Error ? error.message : "unknown",
      );
    }
    res.setHeader("cache-control", "no-store");
    res.clearCookie("vt_sid", {
      path: "/", httpOnly: true, sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    // reason=cerrada (no expirada): el cierre fue voluntario. Sin redirect_to:
    // volver a la ruta protegida de la que se acaba de salir sería un bucle.
    return `${baseDeLaAplicacion()}/login?reason=cerrada`;
  }

  @Get("logout")
  async logout(@Req() req: Request, @Res() res: Response) {
    return res.redirect(await this.revokeSession(req, res));
  }

  @Get("status")
  async status(@Req() req: Request) {
    try {
      const cookie = req.headers.cookie || "";
      const sidMatch = /vt_sid=([a-f0-9-]+)/.exec(cookie);
      const vt_sid = sidMatch?.[1];

      if (!vt_sid) {
        throw new HttpException("Tu sesión no está activa. Vuelve a la pantalla de acceso.", HttpStatus.UNAUTHORIZED);
      }

      const session = await this.sessionService.getSession(vt_sid);

      if (!session) {
        throw new HttpException("Tu sesión expiró. Vuelve a ingresar para continuar.", HttpStatus.UNAUTHORIZED);
      }

      const identity = await resolveIdentity(session.identityId);
      const membership =
        identity && session.membershipId
          ? await findActiveMembership(identity.vtIdentityId, session.membershipId)
          : null;
      const platformAdmin = await isPlatformAdmin(session.identityId);
      const acting =
        platformAdmin && session.organizationId && !membership
          ? await findOrganization(session.organizationId)
          : null;

      return {
        identityId: session.identityId,
        displayName: identity?.displayName ?? session.displayName,
        activeContext: membership ? toContextOption(membership) : null,
        platformAdmin,
        actingOrganization: acting
          ? {
              organizationId: acting.organizationId,
              organizationName: acting.legalName,
              kind: acting.kind,
            }
          : null,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException("Status check failed", HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private generateState(): string {
    return randomUUID();
  }
}
