/**
 * LO QUE SE LEE CUANDO GUARDAR UNA CAPACIDAD FALLA (#344 punto 2, criterio 7).
 * Lo comparten «Registrar capacidad» y «Editar capacidad», que son el mismo
 * formulario.
 *
 * Las dos páginas marcaban el TÍTULO como inválido ante cualquier error y le
 * llevaban el foco: un 403 («no puedes hacer esto») o un fallo de red se leían
 * como «tu título está mal». Un campo sólo se marca si se sabe que es él:
 *
 *  · `campo` puesto: lo dijo la página al validar (título o unidad vacíos) o
 *    lo señaló el servidor en `error.details[].field`. Se marca ESE campo con
 *    `aria-invalid` y recibe el foco.
 *  · `campo` en `null`: el fallo no es de ningún campo, o no se sabe de cuál.
 *    No se marca ninguno; el foco va al aviso, que dice qué pasó, el motivo
 *    del servidor con sus palabras y qué hacer.
 *
 * Del error sólo se usa `message` y, para saber el campo, `details[].field`.
 * El código (`VT_AUTH_FORBIDDEN`), el estado HTTP y el identificador de
 * correlación viajan en el mismo objeto y no son para la persona.
 *
 * Hoy `capability.service.ts` no manda `details` en sus 400: hasta que lo
 * haga, un rechazo del servidor se lee en el aviso y no marca ningún campo.
 */

/** Los campos del formulario, con el nombre que les da el API. */
export const CAMPOS = ['title', 'subjectUnit', 'description', 'taxonomyId', 'subjectType'] as const;
export type Campo = (typeof CAMPOS)[number];

/** El `id` del control de cada campo: adónde va el foco si lo rechazan. */
export const ID_DE_CAMPO: Record<Campo, string> = {
  title: 'cap-titulo',
  subjectUnit: 'cap-unidad',
  description: 'cap-descripcion',
  taxonomyId: 'cap-categoria',
  subjectType: 'cap-tipo',
};

export interface FalloAlGuardar {
  que: string;
  /** El motivo del servidor, cuando el fallo no es de un campo. */
  detalle?: string;
  /** Qué hacer, cuando no vale el consejo general de la página (reintentar). */
  queHacer?: string;
  campo: Campo | null;
}

/** Cuando el fallo no trae nada que decir: al menos, qué hacer. */
export const SIN_DETALLE = 'Inténtalo de nuevo en un momento.';

/** El campo que el servidor señala como rechazado, si señala uno que el formulario tiene. */
export function campoQueSenalaElServidor(err: unknown): Campo | null {
  const detalles = (err as { details?: unknown } | null)?.details;
  if (!Array.isArray(detalles)) return null;
  for (const detalle of detalles) {
    const campo = (detalle as { field?: unknown } | null)?.field;
    if (typeof campo === 'string' && (CAMPOS as readonly string[]).includes(campo)) {
      return campo as Campo;
    }
  }
  return null;
}

/** El estado HTTP del error, sólo para decidir qué decir. No se pinta nunca. */
export function estadoHttp(err: unknown): number | null {
  const estado = (err as { status?: unknown } | null)?.status;
  return typeof estado === 'number' ? estado : null;
}
