/**
 * Middleware de RequestContext — ADR-026, ADR-042.
 *
 * Resuelve la sesión a partir de la cookie `vt_sid` y arma el RequestContext con el
 * que después trabajan guards y servicios. El `organizationId` sale siempre de la
 * sesión guardada en el servidor: no se lee del cuerpo, de la query ni de una
 * cabecera (ADR-026).
 *
 * CODE-05: la sesión ya no vive en un Map de este archivo, sino en el SessionStore
 * (`auth/session.store.ts`), que tiene caducidad, revocación y una implementación
 * SQL contra `vt_session`. La API en memoria se conserva para la sesión de
 * desarrollo y para las pruebas.
 *
 * ───────────────────────────── LO QUE SE DESCARTÓ DEL LADO REMOTO, Y POR QUÉ
 *
 * El remoto traía aquí un «modo E2E»: un Map exportado `VT_SESSION_CONFIG`, un
 * bloque que lo rellenaba desde las cabeceras `x-vt-test-identity` /
 * `-role` / `-membership` / `-organization` cuando `NODE_ENV=development`, y una
 * rama que servía esas sesiones sin tocar la base si el sid empezaba por
 * `mock-test-`.
 *
 * Se descarta por DOS motivos independientes, y basta cualquiera de los dos:
 *
 * 1. ESTABA MUERTO. Su propio `readSessionCookie` exige que el valor sea un
 *    identificador de sesión bien formado, y tres líneas más abajo preguntaba
 *    `sid.startsWith("mock-test-")`. Ningún valor cumple las dos cosas: la rama
 *    no se alcanzaba nunca. No es que no se probara — es que no podía ejecutarse.
 *
 * 2. Y ARREGLADO SERÍA PEOR. Aceptar `x-vt-test-identity` y `x-vt-test-role` es
 *    dejar que cualquiera que alcance el proceso se declare quien quiera y con
 *    el rol que quiera, sin cookie y sin registro. Como puerta sólo tenía
 *    `NODE_ENV`, que es la misma puerta única que hizo falta endurecer en
 *    `POST /test/session`. Lo que sostiene hoy las pruebas de extremo a extremo
 *    es `SessionService.registerFixture` + `tools/acunar-sesion.cli.ts`: sesiones
 *    REALES en `vt_session`, que recorren este mismo camino sin excepciones.
 *
 * Con el bloque se va `VT_SESSION_CONFIG`, que no lo importaba nadie más
 * (`test-routes.ts`, su único otro lector, se borró en esta misma mezcla).
 */
import { Injectable, NestMiddleware } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { createNamespace } from "cls-hooked";
import type { RequestContext } from "@vt/contracts";
import { almacenEnMemoria, sessionStore, type NuevaSesion, type TtlSesion } from "../auth/session.store";
import { isPlatformAdmin } from "../db/platform-admin.repository";
import { readSessionCookie } from "@vt/auth";

/**
 * El namespace guarda el contexto bajo la clave "ctx", así que su tipo es el del
 * contenedor, no el del contexto. Estaba declarado como `createNamespace<RequestContext>`,
 * lo que hacía que `set("ctx", …)` no compilara: "ctx" no es una clave de RequestContext.
 */
export const requestContextNamespace = createNamespace<{ ctx: RequestContext }>("request-context");

/** TTL de la sesión sembrada en desarrollo; el login real usa el de OidcConfig. */
const TTL_DESARROLLO: TtlSesion = { idleSeconds: 60 * 60, absoluteSeconds: 12 * 60 * 60 };

type SesionDeDesarrollo = {
  identityId: string;
  membershipId: string;
  organizationId: string;
  displayName: string;
  role: string;
};

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  async use(req: Request, res: Response, next: NextFunction) {
    const correlationId = randomUUID();

    // `readSessionCookie` (@vt/auth) en lugar del `leerSid` de auth/cookies.ts.
    // Lo único que cambia es el caso de la cabecera con DOS `vt_sid=`: `leerSid`
    // devuelve la primera y deja que quien pueda escribir una cookie en un
    // subdominio elija por el servidor cuál de las dos sesiones vale; aquí dos
    // valores son cero valores. Un valor mal formado sigue siendo «sin sesión»,
    // igual que antes, no un 500.
    //
    // Su regla de forma se cambió a la de `getSession`/`destroySession` al
    // resolver packages/auth/src/session.service.ts: la que llegó del remoto
    // sólo aceptaba UUID y los sid de esta rama son 64 hex, así que habría
    // dejado sin sesión a TODO login real. El porqué completo está allí.
    const sid = readSessionCookie(req.headers.cookie);

    // La lectura de la sesión ocurre fuera del namespace: cls-hooked no propaga el
    // contexto a través de un await iniciado dentro de run().
    let sesion = null;
    if (sid) {
      try {
        sesion = await sessionStore.obtener(sid);
      } catch {
        // Una sesión ilegible es una petición sin sesión, no un 500.
        sesion = null;
      }
    }

    // La capacidad de plataforma (C-16) se resuelve CONTRA LA TABLA en cada
    // petición, no se hereda de la sesión: SESSION_ABSOLUTE_TTL_SECONDS son 12 h
    // y la aplicación no tiene ruta de revocación, así que cachearla dejaría medio
    // día de poder vivo después de quitarlo, y para cortarlo habría que entrar a
    // la base a mano. `platform_admin` no tiene RLS y su índice es único sobre
    // vt_identity_id: es una consulta por índice sobre una tabla de una fila.
    //
    // Va aquí, FUERA del run(), por lo mismo que la lectura de la sesión: cls-hooked
    // no propaga el contexto a través de un await iniciado dentro de run().
    //
    // Esta línea existía y la perdió el merge a1c9263 -está en
    // `git show e2e806d:…request-context.middleware.ts:59`-, y con ella el guard
    // respondía 403 a un administrador de plataforma en todo, mudo.
    let platformAdmin = false;
    if (sesion) {
      try {
        // sesion.identityId ya es el uuid canónico de vt_identity (FK física en
        // vt_session). Consultarlo con otra cosa devolvería false EN SILENCIO.
        platformAdmin = await isPlatformAdmin(sesion.identityId);
      } catch (error) {
        // Falla cerrado, y sin tumbar la API: el middleware corre en forRoutes('*'),
        // así que relanzar convertiría un hipo del pool en 500 en todas las rutas.
        //
        // Pero no en silencio: sin esta línea, «la base hipó» y «no eres admin»
        // son indistinguibles —403 con el mismo cuerpo, /session con
        // platformAdmin:false y cero rastro—, y quien pierda la capacidad por un
        // fallo de infraestructura no tendría dónde mirar.
        console.warn(
          `[c16] no se pudo resolver la capacidad de plataforma; se deniega. ` +
            `correlationId=${correlationId} motivo=${(error as Error)?.message ?? "desconocido"}`,
        );
        platformAdmin = false;
      }
    }

    requestContextNamespace.run(() => {
      if (sesion) {
        const ctx: RequestContext = {
          requestId: randomUUID(),
          correlationId,
          identityId: sesion.identityId,
          // Sesión autenticada sin contexto elegido todavía (WF-02): cadena vacía,
          // que es lo que los guards tratan como "sin contexto".
          membershipId: sesion.membershipId ?? "",
          organizationId: sesion.organizationId ?? "",
          role: sesion.role ?? "",
          scope: [],
          platformAdmin,
        };

        requestContextNamespace.set("ctx", ctx);
        (req as any).context = ctx;
        (req as any).session = sesion;
      }

      // `?? null` a propósito: `readSessionCookie` devuelve `undefined` donde
      // `leerSid` devolvía `null`, y ContextController lee esto como
      // `string | null`. La ausencia de sesión se sigue escribiendo de una sola
      // forma en todo el repositorio.
      (req as any).sid = sid ?? null;
      (req as any).correlationId = correlationId;
      next();
    });
  }

  /**
   * Siembra una sesión de desarrollo con un sid conocido (no la usa el login real).
   * Sólo tiene sentido con el almacén en memoria: contra PostgreSQL la sesión exige
   * una identidad que exista de verdad, y el sid lo genera el almacén.
   */
  static registerSession(sid: string, session: SesionDeDesarrollo) {
    const memoria = almacenEnMemoria();
    if (!memoria) {
      throw new Error("registerSession sólo existe con el almacén en memoria");
    }
    const entrada: NuevaSesion = {
      identityId: session.identityId,
      displayName: session.displayName,
      membershipId: session.membershipId,
      organizationId: session.organizationId,
      role: session.role,
      connection: null,
    };
    memoria.sembrar(sid, entrada, TTL_DESARROLLO);
  }

  static async getSession(sid: string) {
    return sessionStore.obtener(sid);
  }

  static clearSessions() {
    almacenEnMemoria()?.vaciar();
  }
}
