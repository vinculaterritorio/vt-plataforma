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
 */
import { Injectable, NestMiddleware } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { createNamespace } from "cls-hooked";
import type { RequestContext } from "@vt/contracts";
import { almacenEnMemoria, sessionStore, type NuevaSesion, type TtlSesion } from "../auth/session.store";
import { isPlatformAdmin } from "../db/platform-admin.repository";
import { leerSid } from "../auth/cookies";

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
    const sid = leerSid(req.headers.cookie);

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

      (req as any).sid = sid;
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
