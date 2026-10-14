/**
 * Idempotencia por cabecera — VT-INT-ARCH-004 (P0).
 *
 * «Garantizar idempotencia cuando una operación repetida represente el mismo
 * hecho». El mecanismo entero está descrito en `db/migrations/0041`; aquí sólo
 * está el orden en que se usa, que es lo que importa:
 *
 *   1. Sin cabecera `Idempotency-Key`, no pasa nada. La idempotencia se pide;
 *      no se impone a quien no la necesita.
 *   2. Con cabecera, se RESERVA la clave antes de ejecutar. Si la reserva choca:
 *        · con una reserva en curso  -> 409, esa operación ya se está haciendo;
 *        · con una respuesta guardada del MISMO cuerpo y la MISMA identidad
 *          -> se devuelve tal cual;
 *        · con una respuesta guardada de OTRO cuerpo u otra identidad (#364)
 *          -> 409, la clave está
 *          reutilizada, y devolver lo de la otra operación sería peor que no
 *          tener idempotencia.
 *   3. Si la operación va bien, la respuesta se guarda en la reserva.
 *   4. Si falla, la reserva se BORRA. Un error no puede quemar la clave: el
 *      reintento legítimo chocaría contra su propio intento anterior.
 *
 * ------------------------------------------------------------ DÓNDE SE APLICA
 *
 * Sólo a POST, y sólo con contexto de organización. Las lecturas ya son
 * idempotentes por definición y no hace falta guardarlas; sin tenant no hay
 * dónde escribir la reserva, porque la tabla lleva RLS como todas.
 *
 * ---------------------------------------------------------- LO QUE NO GARANTIZA
 *
 * La reserva y la operación NO están en la misma transacción, y no pueden
 * estarlo: la operación abre la suya. Si el proceso muere entre el commit de la
 * operación y el guardado de la respuesta, queda una reserva en curso que
 * caduca sola y, hasta que caduque, un reintento recibe 409 en vez de la
 * respuesta. Es el fallo elegido: preferimos que un reintento se quede sin
 * respuesta a que una operación se ejecute dos veces.
 */
import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import type { Request } from "express";
import type { RequestContext } from "@vt/contracts";
import { createHash } from "node:crypto";
import { Observable, from, of, switchMap } from "rxjs";
import { concatMap, catchError } from "rxjs/operators";
import { enTransaccion, hayBaseDeDatos } from "../db/pool";
import { withTenantContext } from "@vt/auth";

export const CABECERA = "idempotency-key";

/**
 * La MISMA forma que el CHECK de la migración 0041, y a propósito en los dos
 * sitios: el motor impide el dato malo pase quien pase, y esto responde 400 con
 * un mensaje que se entiende en vez de dejar que reviente el driver con un 500.
 * Es el patrón que ya usan los estados de proyecto y de necesidad.
 */
const CLAVE_VALIDA = /^[A-Za-z0-9_.:-]{8,200}$/;

/**
 * Veinticuatro horas. Es un número puesto a mano: lo bastante largo para cubrir
 * un reintento humano —alguien que vuelve a pulsar tras un error de red— y lo
 * bastante corto para que la tabla no crezca sin fin mientras no haya purga.
 */
const HORAS_DE_VIDA = 24;

/**
 * Cuántas filas caducadas se llevan por delante en cada reserva nueva.
 *
 * Entra UNA por POST y salen hasta cincuenta, así que la tabla converge por muy
 * atrasada que vaya. No es un número afinado: es «bastante más que uno y
 * bastante menos que un barrido».
 */
export const PURGA_POR_RESERVA = 50;

/**
 * Borra filas ya caducadas — añadido el 07-09-2026.
 *
 * La migración 0041 dejó escrito que las filas caducan, que «no hay proceso que
 * las borre» y que el índice estaba puesto «para que la purga, cuando llegue,
 * sea un DELETE barato». La purga no llegó nunca, y sin ella `expires_at` sólo
 * significaba «esta fila deja de valer», no «esta fila deja de ocupar»: la tabla
 * crecía una fila por cada POST del sistema, para siempre. Lo señaló una
 * revisión adversarial.
 *
 * Se hace aquí y no en un proceso aparte porque un proceso aparte es otra cosa
 * que desplegar, vigilar y que se cae en silencio. Colgado de la reserva, se
 * ejecuta exactamente cuando hay tráfico —que es cuando la tabla crece— y no se
 * ejecuta cuando no lo hay, que es cuando tampoco hace falta.
 *
 * Tres decisiones que conviene dejar dichas:
 *
 * - **`LIMIT`**: sin él, la primera reserva después de un fin de semana
 *   arrastraría el borrado entero de la tabla dentro de una petición de alguien.
 * - **`SKIP LOCKED`**: dos peticiones a la vez tocarían las mismas filas más
 *   viejas y una esperaría a la otra. Con esto, la segunda se lleva las
 *   siguientes y ninguna espera.
 * - **En la misma transacción que la reserva**: si algo falla, se deshacen las
 *   dos y no se pierde nada —lo que no puede pasar es que se borre y la reserva
 *   no llegue a existir—.
 *
 * ─── Por qué un CTE MATERIALIZED y no `WHERE ctid IN (SELECT … LIMIT n)` ─────
 * Porque eso último **no acotaba nada bajo RLS**, que es como corre en
 * producción. Medido el 17-09-2026 con una sola petición sobre 53 filas
 * caducadas: borró las 53. El plan lo explica:
 *
 *   como superusuario  →  Hash Semi Join    → la subconsulta corre UNA vez → 50
 *   como vt_app_runtime→  Nested Loop Semi Join → se REEJECUTA por cada fila
 *                                                 externa, y el tope se evalúa
 *                                                 dentro de cada ejecución → 53
 *
 * El predicado que RLS añade cambia el coste estimado y con él la forma del
 * plan. O sea: el tope existía o no según qué eligiera el planificador ese día
 * —por eso la prueba que lo vigila salía verde una corrida y roja la siguiente
 * sin que nadie tocara el código—, y en producción estaba del lado en que no
 * existe. Justo el fallo que el `LIMIT` estaba puesto para impedir.
 *
 * Lo que arregla el defecto es el **`USING`**: la selección deja de ser un
 * subplan que el planificador puede colgar del lado interno de un bucle y pasa
 * a ser una relación del árbol de join, que se evalúa una vez. Con el mismo
 * corpus, el plan bajo `vt_app_runtime` es ahora `CTE Scan` + `Hash Join` y el
 * borrado son 50 exactas.
 *
 * `AS MATERIALIZED` se escribe además, y conviene decir lo que NO es: **hoy no
 * es lo que sostiene el tope**. Medido quitándolo — mismo corpus, mismo rol,
 * mismo resultado de 50 — porque `FOR UPDATE` ya impide que PostgreSQL 12+
 * incruste el CTE. Está puesto para que el día que esa cláusula desaparezca o
 * cambie, el tope no se vaya con ella sin que nadie lo note, que es exactamente
 * lo que acaba de pasar una vez.
 *
 * Se une por la clave primaria `(organization_id, endpoint, key)` y no por
 * `ctid`, que es una dirección física y no un identificador.
 *
 * Y una limitación que NO resuelve: RLS acota esto a la organización que está
 * llamando, así que cada una purga la suya. Una que deje de usar el sistema se
 * queda con sus filas hasta que vuelva. No crecen —dejaron de entrar—, pero ahí
 * siguen; limpiarlas es trabajo del motor, no de una petición de otra.
 */
const purgarCaducadas = async (t: { query: (sql: string, params?: unknown[]) => Promise<unknown> }) => {
  await t.query(
    `WITH caducadas AS MATERIALIZED (
       SELECT organization_id, endpoint, key
         FROM idempotency_record
        WHERE expires_at < now()
        ORDER BY expires_at
        FOR UPDATE SKIP LOCKED
        LIMIT $1)
     DELETE FROM idempotency_record r
      USING caducadas c
      WHERE r.organization_id = c.organization_id
        AND r.endpoint = c.endpoint
        AND r.key = c.key`,
    [PURGA_POR_RESERVA],
  );
};

const hashDelCuerpo = (cuerpo: unknown): string =>
  createHash("sha256")
    .update(JSON.stringify(cuerpo ?? null))
    .digest("hex");

interface Reserva {
  request_hash: string;
  status_code: number | null;
  response_body: unknown;
}

/**
 * `t.query` de este repositorio devuelve las filas, no el resultado de pg. Se
 * escribe aquí una vez porque darlo por hecho al revés costó cuatro pruebas en
 * 500 con «Cannot read properties of undefined (reading 'length')».
 */
const filasDe = <T>(resultado: unknown): T[] => (Array.isArray(resultado) ? (resultado as T[]) : []);

const enConflicto = (mensaje: string) =>
  new ConflictException({
    error: { code: "VT_CONFLICT", message: mensaje },
  });

@Injectable()
export class IdempotenciaInterceptor implements NestInterceptor {
  intercept(contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    const req = contexto.switchToHttp().getRequest<
      Request & { context?: RequestContext }
    >();

    const clave = String(req.headers[CABECERA] ?? "").trim();
    const ctx = req.context;

    if (
      req.method !== "POST" ||
      clave === "" ||
      !ctx?.organizationId ||
      !hayBaseDeDatos()
    ) {
      return siguiente.handle();
    }

    if (!CLAVE_VALIDA.test(clave)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "La clave de idempotencia es un identificador: de 8 a 200 caracteres, sin espacios.",
        },
      });
    }

    /*
     * La identidad de la operación incluye el RECURSO, no sólo la ruta.
     *
     * Corregido el 07-09-2026. `req.route.path` es el PATRÓN que Express tiene
     * registrado —`/challenges/:id/actions/submit`, con los dos puntos
     * literales—, no la URL concreta. Con eso, la misma clave sobre dos desafíos
     * distintos compartía fila, y la acción sobre B devolvía la respuesta de A:
     * reproducido, B se quedaba en 'draft' y quien llamó recibió 200 con el id y
     * el título de A. La transición se perdía en silencio.
     *
     * Y la propia migración 0041 prometía lo contrario en el comentario de esta
     * columna: «la misma clave en dos rutas distintas son dos operaciones
     * distintas… devolver la respuesta de otra sería peor que no tener
     * idempotencia». Lo era también entre dos recursos de la misma ruta.
     *
     * Se usa la URL sin la query: los parámetros de consulta no cambian QUÉ
     * recurso se toca en un POST, y meterlos haría que dos reintentos idénticos
     * con distinto orden de query fueran operaciones distintas.
     */
    const sinQuery = (req.originalUrl ?? req.url ?? "").split("?")[0];
    const endpoint = `${req.method} ${sinQuery}`;
    /*
     * La identidad de la operación incluye también QUIÉN la pide (#364, H-1 del
     * CONTRA). La reserva es por organización, y desde #364 la postulación a
     * prácticas toma la persona de la sesión, no del cuerpo: dos personas de la
     * misma organización con la misma clave y el mismo cuerpo eran «la misma
     * petición», y la segunda recibía la respuesta guardada de la primera sin
     * que se registrara la suya. Con la identidad dentro del hash, la segunda
     * recibe el 409 de «clave ya usada para otra petición»: no se pierde en
     * silencio. Sin migración: es el mismo `request_hash`, calculado sobre más.
     */
    const hash = hashDelCuerpo({ identidad: ctx.identityId ?? null, cuerpo: req.body ?? null });

    return from(this.reservar(ctx, endpoint, clave, hash)).pipe(
      switchMap((guardada) => {
        // Ya hay respuesta para esta clave y este cuerpo: se devuelve sin
        // ejecutar nada. El código de estado original se respeta —un 201
        // repetido sigue siendo 201—, que es lo que espera quien reintenta.
        if (guardada) {
          contexto.switchToHttp().getResponse().status(guardada.status_code);
          return of(guardada.response_body);
        }

        return siguiente.handle().pipe(
          /*
           * `concatMap` y no `tap`, y esto era un fallo grave.
           *
           * La versión anterior guardaba dentro de `tap({ next: async ... })`.
           * rxjs descarta lo que devuelve `next`, así que esa promesa quedaba
           * SIN DUEÑO: si el guardado fallaba —basta con que el pool se agote,
           * y son diez conexiones con cinco segundos de espera— el rechazo no
           * pasaba por `catchError`, no llegaba al filtro global, y en Node
           * moderno **tumbaba el proceso entero**. Reproducido: la respuesta
           * salía primero, el observable completaba sin error y el proceso moría
           * con código 1, llevándose por delante todas las peticiones en vuelo.
           *
           * Peor todavía: como el observable completaba «bien», `soltar` no
           * corría, y la reserva se quedaba en curso las 24 horas de su
           * caducidad. Todo reintento de esa clave recibía 409 durante un día.
           *
           * Con `concatMap` la promesa está dentro de la cadena: si falla, la
           * ve el `catchError` de abajo, se suelta la reserva y el error sale
           * por donde salen todos.
           */
          concatMap(async (salida) => {
            const res = contexto
              .switchToHttp()
              .getResponse<{ statusCode: number; headersSent: boolean }>();

            /*
             * UN HANDLER QUE RESPONDE POR SU CUENTA NO DEVUELVE UN CUERPO.
             *
             * Con `@Res()`, NestJS no serializa nada: el handler escribe la
             * respuesta él mismo y lo que «devuelve» es el objeto `Response` de
             * Express. Guardarlo era doblemente malo, y el 09-09-2026 costó el
             * API entero:
             *
             *   · `JSON.stringify` sobre `Response` lanza —es circular, «property
             *     'socket' closes the circle»—, y para cuando lanza la respuesta
             *     YA SALIÓ, así que el filtro global intentaba escribir otra vez
             *     y Node mataba el proceso. Bastaba cambiar de organización dos
             *     veces desde la interfaz, porque el front manda
             *     `Idempotency-Key` en todos sus POST;
             *   · y aunque no lanzara, lo guardado no sería la respuesta. Un
             *     reintento con la misma clave recibiría basura en vez del
             *     cuerpo real, que es peor que no tener idempotencia.
             *
             * Se comprueba `headersSent` y no «¿es serializable?» a propósito: la
             * pregunta que importa no es de qué forma es el valor, sino QUIÉN
             * respondió. Si respondió el handler, aquí no hay nada que repetir.
             *
             * SE SUELTA LA RESERVA, y hay que decir lo que eso significa: esta
             * operación deja de ser idempotente y dos envíos de la misma clave se
             * ejecutan dos veces. Es lo honesto — la respuesta de
             * `contexts/actions/activate` es sobre todo una COOKIE con un sid
             * nuevo, y la cookie no se guarda aquí: devolver el cuerpo archivado
             * le daría al cliente un contexto para el que no tiene identificador.
             * Reejecutar es recuperable; contestar con un sid que no viajó, no.
             */
            /*
             * DOS SEÑALES, Y LA PRIMERA NO BASTABA.
             *
             * `headersSent` sola dejaba un hueco, visto el 09-09-2026 en la
             * suite de navegador: quedó UNA línea de «Converting circular
             * structure to JSON» sin `ERR_HTTP_HEADERS_SENT` detrás, es decir
             * con la respuesta TODAVÍA sin salir. El proceso sobrevivió —para
             * eso está la defensa del filtro global— pero la petición murió con
             * un 500 que no le tocaba.
             *
             * La pregunta correcta no es «¿ya salió?», que depende del momento y
             * de si el cliente sigue conectado, sino «¿esto es un cuerpo?».
             * `salida === res` la responde exacto: un handler con `@Res()`
             * escribe él la respuesta y lo que devuelve es el propio objeto
             * `Response` de Express, sin importar cuándo se envíe.
             */
            if (salida === (res as unknown) || res.headersSent) {
              await this.soltar(ctx, endpoint, clave);
              return salida;
            }

            await this.guardar(ctx, endpoint, clave, res.statusCode ?? 200, salida);
            return salida;
          }),
          catchError((error) =>
            // La reserva se suelta y se propaga el error original tal cual: el
            // interceptor no cambia lo que responde el producto.
            from(this.soltar(ctx, endpoint, clave)).pipe(
              switchMap(() => {
                throw error;
              }),
            ),
          ),
        );
      }),
    );
  }

  /**
   * Devuelve la respuesta guardada si la hay; `null` si la reserva es nueva.
   * Lanza 409 si la clave está en curso o reutilizada con otro cuerpo.
   */
  private async reservar(
    ctx: RequestContext,
    endpoint: string,
    clave: string,
    hash: string,
  ): Promise<{ status_code: number; response_body: unknown } | null> {
    return enTransaccion((tx) =>
      withTenantContext(tx, ctx, async (t) => {
        const insertado = filasDe(await t.query(
          `INSERT INTO idempotency_record
             (organization_id, key, endpoint, request_hash, expires_at)
           VALUES ($1, $2, $3, $4, now() + ($5 || ' hours')::interval)
           ON CONFLICT ON CONSTRAINT idempotency_record_pk DO NOTHING
           RETURNING key`,
          [ctx.organizationId, clave, endpoint, hash, String(HORAS_DE_VIDA)],
        ));
        if (insertado.length > 0) {
          await purgarCaducadas(t);
          return null; // reserva nueva
        }

        const filas = filasDe<Reserva>(
          await t.query(
            `SELECT request_hash, status_code, response_body
               FROM idempotency_record
              WHERE organization_id = $1 AND endpoint = $2 AND key = $3
                AND expires_at > now()`,
            [ctx.organizationId, endpoint, clave],
          ),
        );

        // Caducada: el ON CONFLICT no insertó, pero la fila ya no sirve. Se
        // reemplaza en vez de rechazar; si no, una clave vieja bloquearía para
        // siempre y la caducidad no significaría nada.
        if (filas.length === 0) {
          await t.query(
            `UPDATE idempotency_record
                SET request_hash = $4, status_code = NULL, response_body = NULL,
                    created_at = now(), expires_at = now() + ($5 || ' hours')::interval
              WHERE organization_id = $1 AND endpoint = $2 AND key = $3`,
            [ctx.organizationId, endpoint, clave, hash, String(HORAS_DE_VIDA)],
          );
          return null;
        }

        const fila = filas[0]!;
        /*
         * La regla de tiempos constantes no aplica aquí y conviene decir por
         * qué en vez de subir el tope de avisos: esto no compara un secreto.
         * `request_hash` es el hash del cuerpo que mandó quien llama, de una
         * fila que RLS ya le acotó a su propia organización; no hay nada que
         * adivinar midiendo cuánto tarda, porque quien pregunta ya conoce las
         * dos mitades. Donde sí importaría es en un token o una contraseña, y
         * ahí no se compara así.
         */
        // eslint-disable-next-line security/detect-possible-timing-attacks
        if (fila.request_hash !== hash) {
          throw enConflicto(
            "Esa clave de idempotencia ya se usó para otra petición distinta. Usa una clave nueva.",
          );
        }
        if (fila.status_code === null) {
          throw enConflicto(
            "Esa operación ya se está ejecutando. Espera su respuesta en vez de repetirla.",
          );
        }
        return { status_code: fila.status_code, response_body: fila.response_body };
      }),
    );
  }

  private async guardar(
    ctx: RequestContext,
    endpoint: string,
    clave: string,
    codigo: number,
    salida: unknown,
  ): Promise<void> {
    await enTransaccion((tx) =>
      withTenantContext(tx, ctx, (t) =>
        t.query(
          `UPDATE idempotency_record
              SET status_code = $4, response_body = $5::jsonb
            WHERE organization_id = $1 AND endpoint = $2 AND key = $3`,
          [ctx.organizationId, endpoint, clave, codigo, JSON.stringify(salida ?? null)],
        ),
      ),
    );
  }

  private async soltar(ctx: RequestContext, endpoint: string, clave: string): Promise<void> {
    await enTransaccion((tx) =>
      withTenantContext(tx, ctx, (t) =>
        t.query(
          `DELETE FROM idempotency_record
            WHERE organization_id = $1 AND endpoint = $2 AND key = $3
              AND status_code IS NULL`,
          [ctx.organizationId, endpoint, clave],
        ),
      ),
    );
  }
}
