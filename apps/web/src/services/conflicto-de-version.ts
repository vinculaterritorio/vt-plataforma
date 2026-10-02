/**
 * ¿Este error es «otra persona guardó antes que tú»? — B-06, #316.
 *
 * Guardar una necesidad o un desafío manda la `version` que se leyó
 * (`expectedVersion`). Si entretanto otra persona guardó, el servidor responde
 * 409 y no escribe nada. Pero esas rutas tienen OTRO 409 con el mismo código
 * (`VT_CONFLICT`): «ya no está en borrador». Lo que los distingue es el campo
 * que el servidor nombra en `error.details`, igual que hace con el campo
 * rechazado de una validación (#219).
 *
 * Importa distinguirlos porque piden cosas distintas: el de versión se
 * resuelve volviendo a leer SIN perder lo escrito; el otro no tiene arreglo
 * desde el formulario. Se mira el estado y el campo, nunca el texto del
 * mensaje: el texto es para la persona y puede cambiar.
 */

/** El nombre con que el API identifica la precondición en `error.details[].field`. */
export const CAMPO_DE_VERSION = 'expectedVersion';

export function esConflictoDeVersion(err: unknown): boolean {
  const e = err as { status?: unknown; details?: unknown } | null | undefined;
  if (!e || e.status !== 409 || !Array.isArray(e.details)) return false;
  return e.details.some(
    (d) => typeof d === 'object' && d !== null && (d as { field?: unknown }).field === CAMPO_DE_VERSION,
  );
}
