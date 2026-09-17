/**
 * Las tablas sin las que este API no puede atender — #175.
 *
 * ─────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * La comprobación de salud hacía `SELECT 1 AS uno`. Eso mide **conectividad**,
 * no esquema: una base completamente vacía la pasa igual.
 *
 * Y costó una auditoría entera. El 17-09-2026 una captura de la consola de
 * Railway decía «You have no tables» y nadie podía contestar si el API estaba
 * hablando con una base migrada o con una vacía. `/health` respondía
 * `base-de-datos: ok` en los dos casos. La respuesta acabó saliendo de consultar
 * tres bases por SSH: resultó que la consola miraba `railway` —vacía de verdad—
 * y el producto vive en `vt`. **Una salud que afirmara el esquema lo habría
 * dicho en un segundo.**
 *
 * ────────────────────────────────────────── POR QUÉ SIETE Y NO LAS 69
 *
 * Esto es un canario, no un validador de migraciones. Comprobar las 69 lo
 * volvería frágil —cada migración nueva rompería la salud— y no añadiría nada:
 * lo que se quiere distinguir es «base migrada» de «base vacía o equivocada», y
 * para eso basta con las que el producto no puede no tener.
 *
 * Las siete salen de las migraciones más tempranas y sostienen el recorrido
 * entero: sin ellas no hay ni ingreso, ni contexto, ni dato, ni rastro.
 *
 * Si una se renombra, la salud se pondrá en rojo y habrá que actualizar esta
 * lista. **Eso es lo correcto**: un canario que sobrevive a cualquier cambio no
 * es un canario.
 *
 * ────────────────────────────────────── LO QUE NO SALE A LA RESPUESTA
 *
 * Estos nombres NO viajan al cliente. `/health` es público —una sonda no trae
 * cookie— y el controlador tiene escrito desde su primer día que no dice ni
 * versiones, ni cadenas de conexión, ni nombres de tabla. Lo que sale es si el
 * esquema está o no; qué falta, al log del servidor.
 */
export const TABLAS_MINIMAS = [
  "person",
  "vt_identity",
  "vt_session",
  "organization",
  "membership",
  "need",
  "audit_event",
] as const;

export interface VeredictoDeEsquema {
  completo: boolean;
  /** Las que faltan. Para el log del servidor, nunca para la respuesta. */
  faltan: string[];
}

/**
 * Compara lo que hay con lo que hace falta.
 *
 * Se le pasan los nombres presentes en vez de consultar aquí, para que la regla
 * —qué se considera «migrada»— se pueda ejercer sin base. Consultar es trabajo
 * del llamador.
 */
export function evaluarEsquema(presentes: Iterable<string>): VeredictoDeEsquema {
  const hay = new Set([...presentes].map((n) => n.toLowerCase()));
  const faltan = TABLAS_MINIMAS.filter((t) => !hay.has(t));
  return { completo: faltan.length === 0, faltan: [...faltan] };
}
