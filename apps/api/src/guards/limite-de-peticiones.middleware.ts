/**
 * Límite de peticiones — VT-INT-API-002.
 *
 * Hasta hoy no había ninguno, ni siquiera en las rutas de autenticación. La
 * declaración de trazabilidad lo decía así, medido: «con la aplicación sin
 * desplegar el riesgo es teórico; con ella desplegada, no». Se escribe antes del
 * despliegue porque después no hay margen para escribirlo con calma.
 *
 * ----------------------------------------------------------------- DOS CONTADORES
 *
 * No son dos por gusto: es que los dos sujetos son distintos y sólo uno se puede
 * guardar.
 *
 *   · CON SESIÓN  -> se cuenta la IDENTIDAD, en la tabla `rate_limit_counter`.
 *     El contador se comparte entre procesos, que es lo único que hace que el
 *     número signifique lo que dice.
 *
 *   · SIN SESIÓN -> se cuenta la IP, EN MEMORIA de este proceso.
 *     No se guarda en la base, ni en claro ni resumida: `data/privacidad.md`
 *     mantiene la IP fuera de `auth_event` y de `audit_event` a propósito, y un
 *     hash sin clave de una IPv4 se revierte probando cuatro mil millones de
 *     valores. Guardarlo «resumido» sería guardarlo.
 *
 * -------------------------------------------- LO QUE ESTO NO HACE, DICHO CLARO
 *
 * El contador por IP cuenta POR PROCESO. Con dos procesos detrás de un balanceo,
 * el límite efectivo por IP es el doble. Es una degradación conocida y acotada,
 * no un descuido: compartirlo exigiría una clave de despliegue para resumir la
 * IP con HMAC, y esa clave es una decisión del dueño —dónde se guarda, cómo se
 * rota— que no se toma desde aquí. El de identidad, que es el que protege el
 * grueso de la API, sí es exacto con cualquier número de procesos.
 *
 * Y es una VENTANA FIJA: en el peor caso deja pasar el doble del límite a
 * caballo entre dos ventanas. Los números de abajo se eligieron contando con eso.
 *
 * ------------------------------------------------- POR QUÉ LOS LÍMITES SON CONFIGURABLES
 *
 * El requisito pide rate limiting «apropiado», y apropiado depende de quién
 * llama. Se midió: con 300 por minuto y por identidad, la propia suite del API
 * —que hace novecientas peticiones con la MISMA identidad en menos de un
 * minuto— se cayó en 95 pruebas. Eso no es un fallo de la suite: es la prueba de
 * que un cliente automático legítimo no cabe en un límite pensado para personas.
 *
 * Así que el número por defecto es el de personas, y el entorno puede subirlo.
 * Las pruebas lo suben en `vitest.config.ts`, donde se ve, y no en un `.env`
 * que no está en el repositorio. Este archivo lee la variable EN CADA PETICIÓN y
 * no al importarse, para que una prueba pueda fijarla y medir el control de
 * verdad en vez de medir su valor por defecto.
 */
import { HttpException, HttpStatus, Injectable, NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import type { RequestContext } from "@vt/contracts";
import { consultar, hayBaseDeDatos } from "../db/pool";

/**
 * Trescientas peticiones por minuto y por identidad.
 *
 * De dónde sale: la pantalla más pesada del producto —el detalle de un proyecto,
 * que pide hitos, entregables, riesgos, miembros y organizaciones— hace del
 * orden de diez llamadas. Trescientas dejan treinta pantallas por minuto, que es
 * más de lo que una persona abre; y con la ventana fija, el techo real son
 * seiscientas en el peor solape. Un guion que barra la API lo pasa en segundos.
 *
 * Es un número puesto a mano, como los demás del repositorio: cambiarlo se
 * escribe aquí con el motivo.
 */
const POR_DEFECTO_IDENTIDAD = 300;
export const VENTANA_SEGUNDOS = 60;

const numero = (crudo: string | undefined, porDefecto: number): number => {
  const n = Number(crudo);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : porDefecto;
};

export const limitePorIdentidad = () =>
  numero(process.env.VT_LIMITE_PETICIONES_POR_MINUTO, POR_DEFECTO_IDENTIDAD);

/**
 * Treinta intentos por IP y por minuto en `/auth/*`.
 *
 * Un inicio de sesión legítimo toca tres rutas —`login`, la vuelta del proveedor
 * y `status`—, así que treinta son diez intentos por minuto desde la misma
 * salida a Internet. Una oficina entera detrás de un NAT no llega; un guion que
 * pruebe códigos de autorización, sí.
 */
const POR_DEFECTO_IP = 30;

export const limitePorIp = () => numero(process.env.VT_LIMITE_AUTH_POR_MINUTO, POR_DEFECTO_IP);

const CABECERA_ESPERA = "Retry-After";

/** El contador en memoria del cubo por IP. Ver «LO QUE ESTO NO HACE». */
const porIp = new Map<string, { ventana: number; golpes: number }>();

const inicioDeVentana = (ahora: number) =>
  Math.floor(ahora / (VENTANA_SEGUNDOS * 1000)) * (VENTANA_SEGUNDOS * 1000);

/** Sólo para las pruebas: vacía el contador en memoria entre casos. */
export const reiniciarContadorPorIp = () => porIp.clear();

const demasiadas = (segundos: number) =>
  new HttpException(
    {
      error: {
        code: "VT_RATE_LIMITED",
        message: `Demasiadas peticiones. Vuelve a intentarlo en ${segundos} segundos.`,
      },
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

@Injectable()
export class LimiteDePeticionesMiddleware implements NestMiddleware {
  async use(req: Request & { context?: RequestContext }, res: Response, next: NextFunction) {
    const ahora = Date.now();
    const ventana = inicioDeVentana(ahora);
    const quedan = Math.ceil((ventana + VENTANA_SEGUNDOS * 1000 - ahora) / 1000);

    const identidad = req.context?.identityId;

    if (identidad) {
      const golpes = await this.contarIdentidad(identidad, ventana);
      // `golpes === 0` significa que la base no contestó. Se deja pasar: un hipo
      // del pool no puede cerrar la API entera, y este control protege de abuso,
      // no de intrusión —lo que impide entrar es el guard, y ése falla cerrado—.
      if (golpes > limitePorIdentidad()) {
        res.setHeader(CABECERA_ESPERA, String(quedan));
        throw demasiadas(quedan);
      }
      return next();
    }

    /*
     * Sin identidad se cuenta TODO, no sólo `/auth` — corregido el 07-09-2026.
     *
     * La versión anterior sólo contaba las rutas de autenticación, con esta
     * razón escrita: «el resto sin sesión ya lo rechaza el guard con 401 sin
     * tocar la base». **Esa razón era falsa.** Antes del guard corre
     * RequestContextMiddleware, que consulta `vt_session` en cada petición para
     * resolver la cookie —y además `platform_admin`—, así que una petición con
     * una cookie inventada SÍ toca la base y no se contaba en ninguna parte.
     *
     * Lo encontró una revisión adversarial: cien mil peticiones con
     * `Cookie: vt_sid=basura` contra `/api/v1/needs` eran cien mil consultas a
     * la base, cero incrementos en `rate_limit_counter` y cero en el mapa por IP.
     * El único límite que quedaba era el ancho de banda del atacante.
     *
     * Ahora el cubo por IP cubre toda la superficie sin sesión, y el de
     * `/auth/*` sigue siendo el mismo cubo: quien no ha entrado todavía es, para
     * este contador, la misma clase de visitante en cualquier ruta.
     */
    const ip = req.ip ?? req.socket.remoteAddress ?? "desconocida";
    const previo = porIp.get(ip);
    const golpes = previo && previo.ventana === ventana ? previo.golpes + 1 : 1;
    porIp.set(ip, { ventana, golpes });

    // La poda va aquí y no en un temporizador: sin ella el mapa crece con cada
    // IP que haya pasado alguna vez, que es una fuga de memoria lenta y por
    // tanto de las que se descubren en producción.
    if (porIp.size > 10_000) {
      for (const [clave, valor] of porIp) if (valor.ventana !== ventana) porIp.delete(clave);
    }

    if (golpes > limitePorIp()) {
      res.setHeader(CABECERA_ESPERA, String(quedan));
      throw demasiadas(quedan);
    }
    return next();
  }

  /**
   * Una sola sentencia: suma y devuelve el total. Dos peticiones a la vez no se
   * pisan porque el conflicto lo resuelve la clave primaria, no un IF.
   */
  private async contarIdentidad(identidad: string, ventana: number): Promise<number> {
    if (!hayBaseDeDatos()) return 0;
    try {
      /*
       * La ventana anterior se borra al abrir la nueva — añadido el 07-09-2026.
       *
       * La migración 0042 decía que la purga «cuando llegue, será un DELETE
       * barato» y dejaba la tabla creciendo. Una revisión adversarial señaló lo
       * que eso significa de verdad: una fila por identidad y por MINUTO, para
       * siempre, en el camino de toda petición autenticada. Cien personas
       * trabajando ocho horas son 48.000 filas al día que nadie borra nunca.
       *
       * No hace falta un proceso aparte. La única fila que le importa a alguien
       * es la de la ventana actual, así que al escribir la de ahora se borran las
       * suyas anteriores: es O(1) por identidad, va por el índice de la clave
       * primaria y ocurre exactamente cuando hace falta. La tabla deja de crecer
       * sin que nadie tenga que acordarse.
       *
       * Va DESPUÉS del INSERT y no en la misma sentencia a propósito: si el
       * borrado fallara, lo que no puede perderse es el contador.
       */
      const filas = await consultar<{ hits: number }>(
        `INSERT INTO rate_limit_counter (bucket, subject, window_start, hits)
         VALUES ('api', $1, to_timestamp($2), 1)
         ON CONFLICT ON CONSTRAINT rate_limit_counter_pk
         DO UPDATE SET hits = rate_limit_counter.hits + 1
         RETURNING hits`,
        [identidad, ventana / 1000],
      );
      const golpes = filas[0]?.hits ?? 0;

      // Sólo al ABRIR la ventana: una vez por minuto y por identidad, no en cada
      // petición. Con `hits === 1` se sabe que este INSERT creó la fila.
      if (golpes === 1) {
        await consultar(
          `DELETE FROM rate_limit_counter
            WHERE bucket = 'api' AND subject = $1 AND window_start < to_timestamp($2)`,
          [identidad, ventana / 1000],
        );
      }

      return golpes;
    } catch {
      // Ver arriba: falla abierto a propósito, y sin ruido.
      return 0;
    }
  }
}
