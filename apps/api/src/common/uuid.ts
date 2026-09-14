/**
 * Qué es un UUID, en un solo sitio.
 *
 * Vivía dentro de `modules/needs/need.service.ts`, y desde allí lo importaban
 * `modules/challenges` —arista publicada de ADR-001— y, al escribir el
 * repositorio de sugerencias, también quiso importarlo `modules/ai`. Ahí saltó
 * la frontera, y con razón: «qué forma tiene un identificador» no es un
 * concepto del módulo de necesidades, así que ningún módulo debería tener que
 * cruzar a otro para preguntarlo.
 *
 * ─────────────────────────────────────────── POR QUÉ HAY UN GUARDIÁN Y NO UN CAST
 *
 * Las columnas `id` son de tipo `uuid`. `WHERE id = $1` con «no-es-un-uuid» NO
 * devuelve cero filas: revienta con 22P02 «invalid input syntax for type uuid»,
 * el filtro global no reconoce esa excepción y sale un **500** donde el contrato
 * promete 404. Además distingue: un id malformado se respondería distinto que
 * uno válido-pero-ajeno, y B3 §33 exige que inexistente y no-visible sean
 * indistinguibles.
 *
 * Comprobado a la fuerza el 13-09-2026: al poner una consulta nueva DELANTE de
 * `guardarBorrador` —que ya tenía el guardián— la ruta de aplicar sugerencia
 * empezó a devolver 500 con un id malformado. Una consulta nueva por delante de
 * una protegida deja la ruta desprotegida.
 */
export const ES_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
