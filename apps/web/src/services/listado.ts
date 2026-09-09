/**
 * Lo máximo que el API sirve de una vez, en UN solo sitio.
 *
 * ─────────────────────────────────────── POR QUÉ ESTA CONSTANTE ESTÁ AQUÍ SOLA
 *
 * `acotarLimite` (`apps/api/src/listado/tope.ts:26`) acota al tope si le pides
 * un número, pero **su valor por defecto es CIEN**, no el tope. O sea: la lista
 * que no pide límite recibe cien filas, y hasta el 08-09-2026 ninguna pantalla
 * lo decía.
 *
 * Eso ya costó un defecto real: el 07-09, cuando una organización pasó de cien
 * necesidades, la más antigua **desapareció de la pantalla** —`ORDER BY
 * updated_at DESC` y sin aviso—, y lo cazó una prueba de navegador que llevaba
 * meses en verde.
 *
 * El número vive aquí y no en cada servicio porque ya se había copiado dos veces
 * y quedaban ocho por copiar. Diez copias del mismo número son diez sitios donde
 * mentir el día que el API cambie su tope.
 *
 * NO es la paginación. Sigue sin haber forma de pedir la página siguiente; lo
 * único que se gana es que la pantalla no dé por completa una lista que no lo
 * está. La forma de paginar es una decisión del dueño, y está parqueada en
 * `gobernanza/DECISIONES_PARA_CERRAR_2026-09-08.md`.
 */
export const TOPE_DEL_LISTADO = 200;

/** Añade el tope a una cadena de consulta que puede venir vacía. */
export function conTope(cola: string): string {
  return cola ? `${cola}&limit=${TOPE_DEL_LISTADO}` : `limit=${TOPE_DEL_LISTADO}`;
}
