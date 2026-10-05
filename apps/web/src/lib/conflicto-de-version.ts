/**
 * ¿Este 409 es porque OTRA PERSONA guardó mientras yo editaba? (#316, B-06)
 *
 * Las fichas de necesidad y de desafío mandan `expectedVersion` al guardar. Si
 * la versión guardada ya es otra, el API responde 409 `VT_CONFLICT`. El
 * problema es que ese mismo PATCH responde **el mismo 409 con el mismo código y
 * sin `details`** cuando el recurso ya no está en borrador (convertido,
 * archivado, enviado a revisión). Lo único que distingue un caso del otro en la
 * respuesta es la frase, y una frase no es un contrato: el día que alguien la
 * corrija, la pantalla diría «otra persona guardó» de algo que no lo es, o al
 * revés.
 *
 * Así que no se lee el texto: SE PREGUNTA EL HECHO. Tras el 409 se vuelve a
 * leer el recurso y se compara con lo que se mandó:
 *
 *   · ya no es editable            → conflicto de estado (el API lo mira antes
 *                                    que la versión). No es de versión.
 *   · su versión no es la enviada  → con esa `expectedVersion` el guardado no
 *                                    podía pasar: es de versión.
 *   · misma versión, sigue editable, o no se pudo leer → no se sabe; se deja el
 *     mensaje del servidor, que es lo que la ficha hacía con cualquier error.
 *
 * Cuesta una lectura más, y sólo cuando hubo un 409. Si el API llega a marcar
 * el motivo en la respuesta (un código propio o un `details`), esto se cambia
 * por leerlo de ahí; hoy no lo marca.
 */

/** Lo mínimo que hace falta saber del recurso releído. */
interface Releido {
  version: number;
  status: string;
}

/** El 409 `VT_CONFLICT` tal como lo deja `services/api.ts` en el `Error`. */
export function esConflicto(error: unknown): boolean {
  const e = error as { status?: unknown; code?: unknown } | null;
  return e?.status === 409 && e?.code === 'VT_CONFLICT';
}

export async function esConflictoDeVersion<T extends Releido>(
  error: unknown,
  versionEnviada: number,
  releer: () => Promise<T>,
  esEditable: (recurso: T) => boolean,
): Promise<boolean> {
  if (!esConflicto(error)) return false;
  let actual: T;
  try {
    actual = await releer();
  } catch {
    return false;
  }
  if (!esEditable(actual)) return false;
  return actual.version !== versionEnviada;
}
