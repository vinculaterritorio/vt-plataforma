/**
 * Diagnóstico pyme — el cuestionario anterior al párrafo (#006, spec 006).
 *
 * Las preguntas viven EN CÓDIGO (Q1, cerrada por defecto el 23-10): las ocho
 * de la propuesta son el puesto inicial y cambiarlas es cambio de producto,
 * no operación. Cambian con spec y concilio, como cualquier texto de producto.
 *
 * Las respuestas se funden en la descripción de la necesidad: no hay tabla ni
 * columna para ellas, y la escala que la persona declare queda dentro del
 * párrafo (FR-006). La composición es mínima —la etiqueta de la pregunta más
 * la frase tal como la escribió—: es su texto, no un relato que alguien tejió
 * por ella, y el asistente sigue sin recibir nada más que el texto guardado.
 *
 * La respuesta a «Resultado que busca» es la semilla del objetivo del desafío
 * (FR-004): al convertir pre-rellena el campo, editable, y nunca pisa lo que
 * la persona ya escribió (Q5, guardar primero; HITL después).
 */

export interface PreguntaDelDiagnostico {
  /** Clave estable; también es el sufijo del `id` del campo (`diag-<clave>`). */
  id: string;
  /** La pregunta, enunciada para responder con frases propias. */
  label: string;
  /** Sólo una: su respuesta es la semilla del objetivo del desafío. */
  esSemillaDelObjetivo?: boolean;
}

export const PREGUNTAS_DEL_DIAGNOSTICO: readonly PreguntaDelDiagnostico[] = [
  { id: 'que-produce', label: 'Qué produce o vende' },
  { id: 'donde-esta-el-problema', label: 'Dónde está el problema' },
  { id: 'a-quien-vende', label: 'A quién vende hoy y a quién no llega' },
  { id: 'desde-cuando', label: 'Desde cuándo' },
  { id: 'que-ya-intento', label: 'Qué ya intentó' },
  { id: 'que-puede-poner', label: 'Qué puede poner ella' },
  { id: 'resultado-que-busca', label: 'Resultado que busca', esSemillaDelObjetivo: true },
];

/** Etiqueta de la pregunta semilla; su línea en la descripción es parseable. */
export const ETIQUETA_DE_LA_SEMILLA = 'Resultado que busca';

export type RespuestasDelDiagnostico = Record<string, string>;

/**
 * La descripción compuesta: una línea por respuesta no vacía, «etiqueta:
 * frase tal como la escribió la persona». Sin respuestas, cadena vacía —
 * el guardado con todo vacío sigue siendo «Sin título» con aviso (#345).
 */
export function comoDescripcion(respuestas: RespuestasDelDiagnostico | undefined): string {
  if (!respuestas) return '';
  return PREGUNTAS_DEL_DIAGNOSTICO.map((p) => {
    const texto = (respuestas[p.id] ?? '').trim();
    return texto ? `${p.label}: ${texto}` : '';
  })
    .filter((linea) => linea !== '')
    .join('\n\n');
}

/**
 * La semilla del objetivo desde una descripción guardada. Sólo entiende el
 * formato que `comoDescripcion` escribe (la línea empieza por la etiqueta de
 * la pregunta semilla); si la persona editó o borró esa línea, no hay semilla
 * — y no se le inventa una.
 */
export function semillaDelObjetivo(descripcion: string | null | undefined): string | null {
  if (!descripcion) return null;
  for (const linea of descripcion.split('\n')) {
    if (linea.startsWith(`${ETIQUETA_DE_LA_SEMILLA}:`)) {
      const texto = linea.slice(ETIQUETA_DE_LA_SEMILLA.length + 1).trim();
      return texto === '' ? null : texto;
    }
  }
  return null;
}
