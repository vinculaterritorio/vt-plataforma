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
import { codigoDeError } from "../common/logging/codigo-de-error";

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
  /** `organization.kind`. Sin él, la sesión sembrada no registra necesidades (#333). */
  organizationKind?: string;
  displayName: string;
  role: string;
};

/*
 * ─── QUE UNA BASE INALCANZABLE NO SE DISFRACE DE SESIÓN CADUCADA ────────────
 *
 * Leer la sesión puede fallar por algo que no es la sesión: la base caída, un
 * `DATABASE_URL` que apunta a otra, el pool sin conexiones libres. Responder
 * como si no hubiera sesión es lo correcto —se falla cerrado, nunca se deja
 * pasar—, pero CALLAR EL MOTIVO no lo es: el cliente recibe «Tu sesión no está
 * activa», que es palabra por palabra lo que recibe una sesión caducada de
 * verdad, y en el servidor no queda ni una línea.
 *
 * Lo que costó: el 09-09-2026 la suite de navegador dejó 85 fallos. En 48 de
 * ellos el navegador mandaba una cookie recién acuñada y recibía este 401. Las
 * capturas enseñaban la pantalla de acceso, así que se buscó una regresión en
 * el frontend y se anotó un sospechoso que las trazas de red acabaron
 * refutando: no había ni una petición de activación de contexto, el 401 llegaba
 * en la PRIMERA lectura de sesión. Con una línea de registro aquí, el motivo
 * habría estado en la consola del API desde el primer minuto.
 *
 * Se limita a un aviso por minuto, con la cuenta de los que se callaron: una
 * base caída son miles de peticiones por minuto, y un registro que inunda es
 * otra forma de no decir nada.
 */
let ultimoAviso = 0;
let avisosCallados = 0;

function avisarSesionIlegible(error: unknown): void {
  avisosCallados += 1;
  const ahora = Date.now();
  if (ahora - ultimoAviso < 60_000) return;
  ultimoAviso = ahora;
  const cuantos = avisosCallados;
  avisosCallados = 0;
  console.error(
    `[sesión] no se pudo LEER la sesión (${cuantos} ${cuantos === 1 ? "vez" : "veces"} desde el ` +
      // El código y no el mensaje (#278): ECONNREFUSED, 57P01 o 28P01 dicen
      // hacia dónde mirar; el mensaje de pg puede repetir valores de la fila.
      `aviso anterior): código=${codigoDeError(error)}. ` +
      "La petición sigue como anónima y el cliente ve un 401 idéntico al de una sesión " +
      "caducada. Si esto se repite, el problema no es de nadie que haya perdido la sesión: " +
      "mira DATABASE_URL y que la base conteste.",
  );
}

/**
 * El id de correlación de una petición: el `x-correlation-id` que trae, si
 * tiene forma de id, o uno nuevo. Lo que no encaja se descarta en silencio (ver
 * el comentario en `use`). Exportado desde #278 para el filtro global: un
 * cuerpo demasiado grande o mal formado lo rechaza el lector del cuerpo ANTES
 * de este middleware, y sin esto la respuesta salía sin cabecera y con un id
 * que no era el que mandó el cliente.
 */
export function correlacionDeLaPeticion(req: { headers?: Request["headers"] }): string {
  const entrante = req.headers?.["x-correlation-id"];
  const propuesto = Array.isArray(entrante) ? entrante[0] : entrante;
  return propuesto && /^[A-Za-z0-9_.:-]{8,64}$/.test(propuesto) ? propuesto : randomUUID();
}

/** Sólo para pruebas: olvida el último aviso para poder medir el siguiente. */
export function reiniciarAvisoDeSesion(): void {
  ultimoAviso = 0;
  avisosCallados = 0;
}

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  async use(req: Request, res: Response, next: NextFunction) {
    /*
     * Se respeta el identificador que trae el cliente, si lo trae.
     *
     * `apps/web/src/app/api/v1/[...path]/route.ts:54-55` ya reenvía
     * `x-correlation-id` cuando llega, y hasta hoy nadie lo leía: el API
     * generaba otro y la traza se partía justo en el salto que más importa.
     *
     * Se acota la forma a propósito. El valor viene de fuera, acaba en el log
     * del servidor y en `audit_event.correlation_id`, así que una cadena larga
     * o con saltos de línea sería inyección en el registro. Lo que no encaja
     * se descarta en silencio y se genera uno propio: un identificador de
     * traza no es autoridad de nada, y rechazar la petición por él sería peor.
     */
    const correlationId = correlacionDeLaPeticion(req);

    /*
     * Y sale en cabecera SIEMPRE, no sólo cuando algo falla.
     *
     * Hasta hoy vivía únicamente dentro del envelope de error, así que sólo era
     * cruzable lo que fallaba: una escritura correcta —un 201 al registrar una
     * necesidad, que es justo lo que hay que citar en una auditoría— no dejaba
     * ningún identificador de aplicación que poner en un informe (#176).
     *
     * Va aquí, antes de `next()`, porque después la respuesta puede haberse
     * enviado ya y `setHeader` no tendría efecto.
     */
    res.setHeader("X-Correlation-Id", correlationId);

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
      } catch (error) {
        // Una sesión ilegible es una petición sin sesión, no un 500. El 401 se
        // conserva; lo que deja de perderse es POR QUÉ. Ver `avisarSesionIlegible`.
        sesion = null;
        avisarSesionIlegible(error);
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
            `correlationId=${correlationId} código=${codigoDeError(error)}`,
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
          // #333: el tipo de la organización del contexto, leído de la base al
          // resolver la sesión (session.store.ts, PROYECCION). Sin valor no se
          // pone la clave: para el guard, ausente es «no es una empresa».
          ...(sesion.organizationKind ? { organizationKind: sesion.organizationKind } : {}),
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
      organizationKind: session.organizationKind ?? null,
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
