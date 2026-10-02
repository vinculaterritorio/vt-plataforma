/**
 * `expectedVersion`: la precondición del bloqueo optimista (B-06, #316).
 *
 * El cliente lee una necesidad o un desafío con su `version`, y al escribir
 * dice sobre cuál versión cree estar escribiendo. Si la fila ya es otra, alguien
 * la cambió entre su lectura y su escritura, y se rechaza en vez de pisarla.
 *
 * Vive aquí, y no repetido en cada servicio, por dos cosas que hasta el
 * 02-10-2026 no hacía ninguno:
 *
 *  · La FORMA. Se comparaba con `!==` lo que viniera: un `"3"` de texto contra
 *    el `3` de la fila daba «la modificó otro usuario», que es mentira. Un valor
 *    que no es un entero no es un conflicto, es una petición mal hecha (400).
 *
 *  · El conflicto se distingue. Salía con el mismo `VT_CONFLICT` y sin detalle
 *    que «ya no está en borrador», así que la pantalla no podía saber cuál de
 *    los dos 409 tenía delante ni ofrecer lo único que sirve aquí: volver a
 *    leer sin perder lo escrito. Ahora lleva `details[0].field =
 *    "expectedVersion"`, que es la forma en que el envelope ya nombra el campo
 *    culpable (#219). Sólo el nombre del campo: ni la versión actual ni quién
 *    la cambió, que no hacen falta para decidir nada.
 */
import { DomainError, ErrorCodes } from "@vt/contracts";

/** El nombre con que viaja en `error.details[].field`. Lo lee la web. */
export const CAMPO_DE_VERSION = "expectedVersion";

/**
 * La precondición que mandó el cliente, o `undefined` si no mandó ninguna
 * (sigue siendo opcional: sin ella, el último que escribe gana).
 */
export function versionEsperada(input: object | null | undefined): number | undefined {
  const valor = (input as { expectedVersion?: unknown } | null | undefined)?.expectedVersion;
  if (valor === undefined) return undefined;
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "La versión esperada tiene que ser el número entero que devolvió la última lectura. " +
        "No se guardó nada: vuelve a cargar y guarda de nuevo.",
      [{ field: CAMPO_DE_VERSION }],
    );
  }
  return valor;
}

const TEXTO = {
  necesidad:
    "Otra persona cambió esta necesidad mientras la editabas y no se guardó nada. " +
    "Vuelve a cargarla para ver la versión actual antes de guardar de nuevo.",
  desafío:
    "Otra persona cambió este desafío mientras lo editabas y no se guardó nada. " +
    "Vuelve a cargarlo para ver la versión actual antes de guardar de nuevo.",
} as const;

/** El 409 de una versión vieja, con el campo que lo identifica. */
export function conflictoDeVersion(que: keyof typeof TEXTO): DomainError {
  return new DomainError(ErrorCodes.CONFLICT, TEXTO[que], [{ field: CAMPO_DE_VERSION }]);
}
