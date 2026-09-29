/**
 * Longitudes mínimas que el API impone y la pantalla anuncia (#274).
 *
 * Viven aquí, y no repetidas a cada lado, porque es un CONTRATO: el servicio del
 * API las usa para rechazar y la pantalla para no ofrecer el envío por debajo.
 * Hasta el 29-09-2026 el API exigía 3 caracteres en el título de un activo, una
 * brecha, un grupo o una oferta, y las pantallas habilitaban «Guardar» desde el
 * primero: la persona llenaba, enviaba y recibía un error que la pantalla pudo
 * evitar. Con dos números escritos a mano, uno de los dos acaba cambiando solo.
 *
 * Se cuentan sobre el texto RECORTADO (`trim()`), igual a los dos lados.
 *
 * El servidor sigue siendo quien lo impone; la pantalla sólo evita un viaje que
 * iba a volver en 400.
 */

/** knowledge.service.ts · `crearActivo` y `actualizarActivo`. */
export const MIN_TITULO_ACTIVO = 3;

/** training.service.ts · alta de brecha formativa. */
export const MIN_TITULO_BRECHA = 3;

/** training.service.ts · alta de grupo de brechas. */
export const MIN_TITULO_GRUPO = 3;

/** training.service.ts · alta de oferta formativa. */
export const MIN_TITULO_OFERTA = 3;

/** training.service.ts · a nombre de quién va una inscripción. */
export const MIN_NOMBRE_INSCRIPCION = 2;
