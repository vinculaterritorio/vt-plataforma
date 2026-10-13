/**
 * El aviso que la página de edición le deja al listado de capacidades (#344
 * punto 2, criterio 2 del paso «Web»; concilio del 09-10-2026, P1: «al volver
 * al listado, la pantalla lo dice»).
 *
 * Guardar una capacidad lleva de vuelta al listado. Si esa edición anuló una
 * validación, un rechazo o una revisión pedida, la persona aterrizaba en una
 * tabla donde su capacidad decía «Declarada» y nada explicaba por qué
 * (`ui-ux` en el acta: «tras guardar se vuelve al listado sin decir que el
 * estado cambió»).
 *
 * ───────────────────────────────────────────── DE DÓNDE SALE EL «QUÉ PASÓ»
 *
 * Del servidor: `validacionAnulada` en la respuesta de `PATCH
 * /capabilities/{id}`, que es el mismo código que queda en la bitácora. NO se
 * deduce comparando el estado cargado con el devuelto. Esa comparación falla
 * justo en el caso que importa: si alguien valida entre la carga y el
 * guardado, los dos estados son «declarada» y el sello anulado no se vería;
 * y al revés, si alguien quita la validación entretanto, se le atribuiría a
 * quien guarda una anulación que no hizo.
 *
 * La única vez que se miran los dos estados es cuando el servidor no contesta
 * (un API que no manda el campo), y sólo para no decir «guardada» a secas
 * sobre una fila cuyo estado cambió: ver `tipoDeAviso`.
 *
 * ────────────────────────────────────────────────────── CÓMO VIAJA Y MUERE
 *
 * Es de UN solo uso: se deja al guardar y se recoge —y se borra— al montar el
 * listado. Por eso sobrevive a la navegación edición → listado y no reaparece
 * al recargar: la segunda lectura ya no encuentra nada.
 *
 * Va en `sessionStorage` y no en memoria para que también sobreviva si la
 * navegación acaba siendo una carga completa del documento. Lleva la hora: si
 * la vuelta al listado no llega a ocurrir, un aviso viejo no aparece minutos
 * después en otra visita. Sin almacenamiento (modo privado estricto) cae a
 * memoria, que basta para la navegación normal.
 *
 * Lo que se guarda es el título de una capacidad de la propia organización,
 * dos códigos y la membresía con la que se guardó (ver más abajo por qué).
 * Ni nombres de personas ni el identificador de la capacidad.
 */
import type { ValidacionAnulada } from '@/services/capabilities';

/**
 * Qué pasó al guardar:
 *  · `sello_anulado` / `revision_anulada`: los códigos del servidor;
 *  · `anulacion`: el servidor dice que anuló algo con un código que esta web
 *    todavía no conoce. Se avisa igual, sin inventar qué fue;
 *  · `estado_cambio`: se guardó, el servidor no dijo si anuló algo (un API
 *    que no manda el campo) y el estado de validación ya no es el que era;
 *  · `guardada`: se guardó y no anuló nada;
 *  · `registrada`: la deja «Registrar capacidad». Nace declarada y visible
 *    sólo para su institución.
 */
export type TipoDeAviso =
  | ValidacionAnulada
  | 'anulacion'
  | 'estado_cambio'
  | 'guardada'
  | 'registrada';

export interface AvisoAlVolver {
  tipo: TipoDeAviso;
  /** El título de la capacidad, como quedó. */
  titulo: string;
  /** Sigue compartida (`visibility: 'ecosistema'`): guardar no es publicar, y se dice quién la ve. */
  compartida: boolean;
}

const TIPOS: readonly TipoDeAviso[] = [
  'sello_anulado',
  'revision_anulada',
  'anulacion',
  'estado_cambio',
  'guardada',
  'registrada',
];
const CLAVE = 'vt:capacidades:aviso-al-volver';
/** Más que de sobra para volver al listado; poco para que reaparezca en otra visita. */
const VIGENCIA_MS = 2 * 60 * 1000;

/** El respaldo cuando no hay `sessionStorage`. */
let enMemoria: string | null = null;

/**
 * El tipo de aviso que corresponde a lo que devolvió el PATCH.
 *
 *   un código           → ese código (o `anulacion`, si la web no lo conoce)
 *   `null`              → `guardada`: el servidor DICE que no anuló nada
 *   ausente (undefined) → el servidor NO DIJO nada. Entonces, y sólo entonces,
 *                         se mira el estado: si el devuelto difiere del
 *                         cargado, `estado_cambio`; si es el mismo, `guardada`.
 *
 * POR QUÉ ESE ÚLTIMO CASO (hallazgo H-1 del CONTRA sobre `21d76c7`). Con el
 * campo ausente se anunciaba «Se guardaron los cambios» a secas. Pero un API
 * que no manda el campo SÍ reinicia el estado al editar: quien editaba una
 * capacidad validada leía «se guardaron los cambios» encima de una fila que
 * había pasado a «Declarada». Callar eso es afirmar de más.
 *
 * No es la deducción que se quitó: aquí la comparación no decide QUÉ se anuló
 * ni a quién se le atribuye —eso sólo lo sabe el servidor, y por eso el aviso
 * dice «el estado cambió, mira la fila» y no «anulaste la validación»—. Y no
 * se usa nunca cuando el servidor contesta: con `null` explícito, aunque el
 * estado difiera, manda el `null` (alguien quitó la validación entretanto, y
 * esta edición no anuló nada).
 */
export function tipoDeAviso(
  validacionAnulada: string | null | undefined,
  estado?: { antes: string; despues: string | null | undefined },
): TipoDeAviso {
  if (validacionAnulada === 'sello_anulado' || validacionAnulada === 'revision_anulada') {
    return validacionAnulada;
  }
  if (typeof validacionAnulada === 'string' && validacionAnulada.trim() !== '') return 'anulacion';
  if (
    validacionAnulada === undefined &&
    estado &&
    typeof estado.despues === 'string' &&
    estado.despues !== estado.antes
  ) {
    return 'estado_cambio';
  }
  return 'guardada';
}

/**
 * EL AVISO TIENE DUEÑO: la membresía con la que se guardó (H-4 del CONTRA
 * sobre `21d76c7`).
 *
 * `sessionStorage` es de la pestaña, no del contexto. Sin dueño, quien
 * guardaba una capacidad en una universidad y cambiaba de contexto antes de
 * que el listado se montara —o entraba otra persona en la misma pestaña
 * dentro de la vigencia— leía en el listado de OTRA organización «Se anuló la
 * validación de «…»», con el título de una capacidad que desde ahí quizá ni
 * se ve. Cambiar de contexto no hereda nada de la vista anterior (ADR-026).
 *
 * Se guarda el `membershipId` del contexto activo —el mismo que el servidor
 * pone en la sesión; no un dato de persona— y sólo lo recoge quien llega con
 * ESA membresía. No es una barrera de seguridad: lo que hay en el
 * almacenamiento lo puede leer quien tenga la pestaña. Es para no pintar el
 * aviso de un contexto en la pantalla de otro.
 */

/** Lo deja la página de edición (o la de alta) justo antes de volver al listado. */
export function dejarAvisoAlVolver(aviso: AvisoAlVolver, membershipId: string): void {
  const crudo = JSON.stringify({ ...aviso, de: membershipId, en: Date.now() });
  enMemoria = crudo;
  try {
    window.sessionStorage.setItem(CLAVE, crudo);
  } catch {
    // Sin almacenamiento: queda el de memoria.
  }
}

/**
 * Lo recoge el listado al montarse, diciendo con qué membresía llega. Lee y
 * BORRA siempre: la siguiente lectura —una recarga, otra visita— no encuentra
 * nada, sea de quien sea. Si el aviso es de otra membresía, o no se sabe con
 * cuál se llega, se descarta: no se guarda «para cuando vuelva».
 */
export function recogerAvisoAlVolver(membershipId: string | null | undefined): AvisoAlVolver | null {
  let crudo = enMemoria;
  enMemoria = null;
  try {
    crudo = window.sessionStorage.getItem(CLAVE) ?? crudo;
    window.sessionStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: se usa lo que hubiera en memoria.
  }
  if (!crudo) return null;

  // Lo que hay en el almacenamiento no es de fiar: se comprueba la forma.
  let leido: unknown;
  try {
    leido = JSON.parse(crudo);
  } catch {
    return null;
  }
  if (typeof leido !== 'object' || leido === null) return null;
  const { tipo, titulo, compartida, en, de } = leido as Record<string, unknown>;
  // De otra membresía, sin dueño, o sin saber quién llega: no es para esta pantalla.
  if (typeof de !== 'string' || de === '' || de !== membershipId) return null;
  if (typeof tipo !== 'string' || !(TIPOS as readonly string[]).includes(tipo)) return null;
  if (typeof titulo !== 'string' || titulo.trim() === '') return null;
  if (typeof en !== 'number' || Date.now() - en > VIGENCIA_MS || en > Date.now() + VIGENCIA_MS) {
    return null;
  }
  return { tipo: tipo as TipoDeAviso, titulo, compartida: compartida === true };
}
