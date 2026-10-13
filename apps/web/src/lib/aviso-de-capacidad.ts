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
 * Lo que se guarda es el título de una capacidad de la propia organización y
 * dos códigos. Ni personas ni identificadores.
 */
import type { ValidacionAnulada } from '@/services/capabilities';

/**
 * Qué pasó al guardar:
 *  · `sello_anulado` / `revision_anulada`: los códigos del servidor;
 *  · `anulacion`: el servidor dice que anuló algo con un código que esta web
 *    todavía no conoce. Se avisa igual, sin inventar qué fue;
 *  · `guardada`: se guardó y no anuló nada;
 *  · `registrada`: la deja «Registrar capacidad». Nace declarada y visible
 *    sólo para su institución.
 */
export type TipoDeAviso = ValidacionAnulada | 'anulacion' | 'guardada' | 'registrada';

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
 * `null` es «no anuló nada». `undefined` es un API que no manda el campo: no
 * se puede afirmar que anuló algo, y tampoco se deduce por otro lado.
 */
export function tipoDeAviso(validacionAnulada: string | null | undefined): TipoDeAviso {
  if (validacionAnulada === 'sello_anulado' || validacionAnulada === 'revision_anulada') {
    return validacionAnulada;
  }
  if (typeof validacionAnulada === 'string' && validacionAnulada.trim() !== '') return 'anulacion';
  return 'guardada';
}

/** Lo deja la página de edición justo antes de volver al listado. */
export function dejarAvisoAlVolver(aviso: AvisoAlVolver): void {
  const crudo = JSON.stringify({ ...aviso, en: Date.now() });
  enMemoria = crudo;
  try {
    window.sessionStorage.setItem(CLAVE, crudo);
  } catch {
    // Sin almacenamiento: queda el de memoria.
  }
}

/**
 * Lo recoge el listado al montarse. Lee y BORRA: la siguiente lectura —una
 * recarga, otra visita— no encuentra nada.
 */
export function recogerAvisoAlVolver(): AvisoAlVolver | null {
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
  const { tipo, titulo, compartida, en } = leido as Record<string, unknown>;
  if (typeof tipo !== 'string' || !(TIPOS as readonly string[]).includes(tipo)) return null;
  if (typeof titulo !== 'string' || titulo.trim() === '') return null;
  if (typeof en !== 'number' || Date.now() - en > VIGENCIA_MS || en > Date.now() + VIGENCIA_MS) {
    return null;
  }
  return { tipo: tipo as TipoDeAviso, titulo, compartida: compartida === true };
}
