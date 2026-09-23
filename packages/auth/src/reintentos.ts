/**
 * Reintentos controlados, limitados e idempotentes para las llamadas de acceso.
 *
 * VT-INT-RES-001. La decisión CONTRARIA --la llamada a la IA, que no se
 * reintenta-- está escrita donde se toma, en `modules/ai/gemini.adapter.ts`:
 * el producto ya degrada bien, cada intento cuesta tokens y ya hay un reloj.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * El acceso hace TRES llamadas a un proveedor que no es nuestro:
 *
 *   1. descubrimiento  GET  /.well-known/openid-configuration
 *   2. canje de token  POST token_endpoint
 *   3. claves públicas GET  jwks_uri
 *
 * Ninguna reintentaba. Y la consecuencia no es la misma que en la IA --donde la
 * decisión escrita es degradar y seguir--: aquí un hipo de red de doscientos
 * milisegundos no degrada nada, IMPIDE ENTRAR. La persona ve un error de acceso,
 * vuelve a intentarlo a mano, y el registro dirá que el proveedor falló sin
 * decir que nadie lo volvió a preguntar.
 *
 * ──────────────────────── LA PARTE QUE DA NOMBRE AL REQUISITO: «IDEMPOTENTES»
 *
 * Las dos primeras palabras --controlados, limitados-- son un tope y un reloj.
 * La tercera es la que hay que pensar, porque las tres llamadas NO se pueden
 * reintentar igual:
 *
 * · El descubrimiento y las claves son GET y no cambian nada al otro lado.
 *   Reintentarlos es gratis, así que se reintentan tanto si no hubo respuesta
 *   como si el proveedor contestó 5xx o 429: son fallos suyos, transitorios.
 *
 * · El canje de token es un POST que CONSUME EL CÓDIGO DE AUTORIZACIÓN, y ese
 *   código vale UNA vez. Si la petición llegó al proveedor y él contestó un
 *   error, el código ya está quemado: repetirla no puede funcionar --devolverá
 *   `invalid_grant`-- y además TAPA el error real con otro peor de entender.
 *
 *   Así que el canje se reintenta SÓLO cuando no hubo respuesta: un fallo de
 *   red, un DNS que no resuelve, una conexión cortada antes de tiempo. Ahí se
 *   sabe que el proveedor no llegó a ver nada, y repetir es seguro.
 *
 *   Ésa es la diferencia entre «reintentar» y «reintentar de forma idempotente»,
 *   y es la razón por la que este archivo distingue dos políticas en vez de
 *   ofrecer una función genérica con un número de intentos.
 *
 * ───────────────────────────────────────── EL COSTO DE QUE EL TOPE ESTÉ MAL
 *
 * Con el tope corto (lo elegido: 2 reintentos, ~150 ms y ~400 ms) el peor caso
 * añade poco más de medio segundo a un acceso que ya falla, y se gana el caso
 * común: el hipo de una décima. Con un tope largo se convertiría un fallo del
 * proveedor en una pantalla colgada, que para quien mira es peor que un error
 * claro. Por eso el tope es pequeño y está escrito aquí, no repartido.
 *
 * La espera crece pero NO es aleatoria: no hay tormenta que dispersar --las
 * llamadas de acceso las hace una persona entrando, no un rebaño de procesos
 * reintentando a la vez-- y una espera determinista es una que se puede probar.
 */

/** Cuántas veces se vuelve a intentar DESPUÉS del primer intento. */
export const REINTENTOS = 2;

/** Cuánto se espera antes de cada reintento, en milisegundos. */
export const ESPERAS_MS = [150, 400] as const;

/**
 * Los estados HTTP que merecen otro intento en una llamada idempotente.
 *
 * 5xx es del proveedor y suele pasarse solo. 429 es «vas muy rápido», y esperar
 * es literalmente lo que pide. Un 4xx que no sea 429 es culpa de la petición:
 * repetirla da exactamente el mismo resultado y retrasa el error real.
 */
export function mereceOtroIntento(estado: number): boolean {
  return estado === 429 || (estado >= 500 && estado <= 599);
}

/** El error que se lanza cuando se agotaron los intentos. Conserva la causa. */
export class SinMasIntentos extends Error {
  constructor(
    readonly queSeIntentaba: string,
    readonly intentos: number,
    causa: unknown,
  ) {
    super(
      `${queSeIntentaba}: sin éxito tras ${intentos} intento(s). ` +
        `Último fallo: ${causa instanceof Error ? causa.message : String(causa)}`,
    );
    this.name = "SinMasIntentos";
    (this as Error & { cause?: unknown }).cause = causa;
  }
}

/**
 * Lo único que este módulo necesita saber de una respuesta: su estado.
 *
 * No se escribe `Response` a propósito. Este paquete convive con dos
 * definiciones distintas --la global de `undici` y la de `@types/node-fetch`--
 * y fijar una rompe a quien use la otra. Además es cierto: para decidir si
 * merece otro intento sólo hace falta el número.
 */
export interface ConEstado {
  status: number;
}

/** Duerme. Se inyecta en las pruebas para no esperar de verdad. */
export type Espera = (ms: number) => Promise<void>;

const dormir: Espera = (ms) => new Promise((listo) => setTimeout(listo, ms));

/**
 * Reintenta una llamada IDEMPOTENTE (GET): tanto si no hubo respuesta como si
 * el proveedor contestó 5xx o 429.
 *
 * Devuelve la respuesta tal cual --incluida una respuesta de error que NO
 * merecía otro intento--, porque quien llama ya sabe interpretar su propio 4xx
 * y este módulo no debe inventarse mensajes sobre errores ajenos.
 */
export async function conReintentosIdempotente<T extends ConEstado>(
  queSeIntentaba: string,
  llamar: () => Promise<T>,
  opciones: { espera?: Espera; reintentos?: number } = {},
): Promise<T> {
  const espera = opciones.espera ?? dormir;
  const total = (opciones.reintentos ?? REINTENTOS) + 1;
  let ultimo: unknown = null;

  for (let intento = 0; intento < total; intento++) {
    if (intento > 0) await espera(ESPERAS_MS[Math.min(intento - 1, ESPERAS_MS.length - 1)]!);
    try {
      const respuesta = await llamar();
      if (!mereceOtroIntento(respuesta.status)) return respuesta;
      ultimo = new Error(`HTTP ${respuesta.status}`);
      // Última vuelta: se devuelve la respuesta en vez de lanzar, para que quien
      // llama vea el estado real del proveedor y no un error inventado aquí.
      if (intento === total - 1) return respuesta;
    } catch (error) {
      ultimo = error;
    }
  }
  throw new SinMasIntentos(queSeIntentaba, total, ultimo);
}

/**
 * Reintenta una llamada NO idempotente (el canje del código): sólo cuando no
 * hubo respuesta.
 *
 * Si el proveedor contestó --lo que sea, incluido un 500-- se devuelve su
 * respuesta sin repetir: el código de autorización ya pudo consumirse, y un
 * segundo intento devolvería `invalid_grant` tapando el error de verdad.
 */
export async function conReintentosSoloSinRespuesta<T>(
  queSeIntentaba: string,
  llamar: () => Promise<T>,
  opciones: { espera?: Espera; reintentos?: number } = {},
): Promise<T> {
  const espera = opciones.espera ?? dormir;
  const total = (opciones.reintentos ?? REINTENTOS) + 1;
  let ultimo: unknown = null;

  for (let intento = 0; intento < total; intento++) {
    if (intento > 0) await espera(ESPERAS_MS[Math.min(intento - 1, ESPERAS_MS.length - 1)]!);
    try {
      return await llamar();
    } catch (error) {
      ultimo = error;
    }
  }
  throw new SinMasIntentos(queSeIntentaba, total, ultimo);
}
