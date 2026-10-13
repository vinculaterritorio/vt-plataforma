/**
 * QUÉ CAMBIÓ de verdad entre la capacidad cargada y lo que hay en el
 * formulario de edición. Sólo eso viaja en el PATCH (#344 punto 2, concilio
 * del 09-10-2026, línea de `frontend`: «la página envía siempre los cinco
 * campos»).
 *
 * Por qué importa, aunque desde el 13-10-2026 el servidor ya compara valores:
 * un campo que se manda es un campo que el servidor vuelve a validar y a
 * escribir, y la página no ve todos los que existen (`availability` no tiene
 * control en ella). Mandar sólo lo tocado deja fuera de la petición lo que la
 * persona no ha visto, y un objeto vacío dice sin ambigüedad «no hay nada que
 * guardar»: la página ni llama, y no anuncia un guardado que no ocurrió.
 *
 * Vive aquí y no en `services/capabilities.ts` porque no llama a nada: es una
 * comparación. En el módulo del servicio, cualquier prueba que lo sustituya
 * entero por dobles se la llevaba por delante (medido: la página dejaba de
 * poder guardar en su propia prueba).
 *
 * LO QUE TIENE QUE SEGUIR SIENDO CIERTO: la comparación da lo mismo que la
 * del servidor (`comparable` y `uuidComparable` en `capability.service.ts`).
 * Si la web diera por cambiado lo que el servidor da por igual, anunciaría un
 * guardado que no escribió nada; al revés, callaría un cambio.
 */
import type { Capability, UpdateCapabilityInput } from '@/services/capabilities';

/** Lo que hay en los campos de la página de edición, tal como se escribió. */
export interface CamposDelFormulario {
  title: string;
  description: string;
  subjectType: string;
  subjectUnit: string;
  taxonomyId: string;
}

/**
 * Un campo de texto tal como se COMPARA: con los saltos de línea igualados,
 * recortado, y vacío es «no hay». Se aplica a los DOS lados: la descripción se
 * guarda sin recortar al registrar, así que comparar lo escrito contra lo
 * guardado sin normalizar daría por cambiado lo que nadie tocó.
 *
 * LOS SALTOS DE LÍNEA. Un `<textarea>` devuelve siempre `\n` en `.value`,
 * venga como venga el texto: el navegador convierte `\r\n` y `\r` al
 * asignarlo. Con una descripción guardada con `\r\n` —la de una importación,
 * la de un cliente del API en Windows—, mientras nadie toca el campo la página
 * conserva el texto tal como llegó y no hay diferencia. Pero a la primera
 * tecla el estado pasa a ser lo que devuelve el `<textarea>`, ya con `\n`:
 * escribir una letra y borrarla dejaba el mismo texto a la vista y otro en la
 * comparación, se daba por cambiado, viajaba en el PATCH y anulaba el sello
 * de una capacidad validada. (Leído del comportamiento del navegador y
 * cubierto en la prueba de la comparación; no reproducido en un navegador.)
 *
 * EL SERVIDOR NO COMPARA IGUAL (medido el 13-10-2026 en `6172595`): su
 * `comparable` (`capability.service.ts`) sólo recorta. Para él `a\r\nb` y
 * `a\nb` son textos distintos. Con esto la web deja de mandarle ese falso
 * cambio, que es el camino por el que llegaba; pero cualquier otro cliente que
 * le mande el mismo texto con otros saltos sigue reiniciando el estado. Eso es
 * del API y aquí no se arregla.
 */
const comparable = (valor: string | null | undefined): string | null => {
  const texto = (valor ?? '').replace(/\r\n?/g, '\n').trim();
  return texto === '' ? null : texto;
};

/** Un uuid se compara sin mayúsculas: la base lo devuelve en minúsculas. */
const uuidComparable = (valor: string | null | undefined): string | null =>
  comparable(valor)?.toLowerCase() ?? null;

/**
 * Los campos que difieren, listos para `updateCapability`. Vacío si no cambió
 * nada.
 *
 * Reglas del sujeto, que son las del CHECK `capability_sujeto_coherente`:
 *  · una capacidad de PERSONA no cambia de sujeto desde la página: no se manda;
 *  · la unidad sólo existe si el tipo es `unidad`. Al pasar a `unidad` van los
 *    dos campos; al salir de `unidad` basta el tipo, porque el servidor vacía
 *    la unidad él solo.
 */
export function camposCambiados(
  original: Capability,
  formulario: CamposDelFormulario,
): UpdateCapabilityInput {
  const cambios: UpdateCapabilityInput = {};

  const titulo = comparable(formulario.title);
  // Un título vacío no llega aquí: la página lo rechaza antes de comparar.
  if (titulo !== null && titulo !== comparable(original.title)) cambios.title = titulo;

  const descripcion = comparable(formulario.description);
  if (descripcion !== comparable(original.description)) cambios.description = descripcion;

  if (original.subjectType !== 'persona') {
    const cambiaElTipo = formulario.subjectType !== original.subjectType;
    if (cambiaElTipo) cambios.subjectType = formulario.subjectType;
    if (formulario.subjectType === 'unidad') {
      const unidad = comparable(formulario.subjectUnit);
      if (cambiaElTipo || unidad !== comparable(original.subjectUnit)) {
        cambios.subjectUnit = unidad;
      }
    }
  }

  if (uuidComparable(formulario.taxonomyId) !== uuidComparable(original.taxonomyId)) {
    cambios.taxonomyId = comparable(formulario.taxonomyId);
  }

  return cambios;
}

/** ¿Hay algo que guardar? */
export function hayCambios(cambios: UpdateCapabilityInput): boolean {
  return Object.keys(cambios).length > 0;
}
