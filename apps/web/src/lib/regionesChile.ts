/**
 * Cómo casar el texto libre del backend con el CATÁLOGO del Estado.
 *
 * ──────────────────────────────────────── QUÉ DEJÓ DE VIVIR AQUÍ (18-09-2026)
 *
 * Aquí estaban escritas a mano las dieciséis regiones de Chile. Era una segunda
 * copia de algo que ahora existe donde tiene que existir —la tabla `region`,
 * migración 0057, con el Código Único Territorial del Estado— y las segundas
 * copias se desincronizan: Chile ha creado regiones dos veces en veinte años, y
 * el día que cree la decimoséptima nadie se acordaría de este archivo.
 *
 * Lo que queda es lo que NO es dato: cómo se normaliza un texto para compararlo.
 * Eso sí es del frontend, porque el problema es del frontend —el backend guarda
 * «Región del Biobío» y alguien escribió «biobio»— y porque los dos componentes
 * que lo necesitan tienen que coincidir o «Ñuble» y «nuble» dejarían de ser la
 * misma región.
 *
 * El catálogo se le PASA: `crearCanon(regiones)` devuelve el canonizador ya
 * cerrado sobre él. Así nadie puede canonizar contra una lista distinta de la
 * que está pintando, que es como se desincronizan dos copias.
 */

/** Lo mínimo que hace falta de una región para poder canonizar contra ella. */
export interface RegionCanonizable {
  codigo: string;
  /** El que se lee y con el que casa el texto libre: «Ñuble», «Metropolitana». */
  nombreCorto: string;
}

/**
 * Normaliza para casar texto libre: sin tildes, minúsculas, sin «región de».
 *
 * El orden NO es negociable: primero se quitan las marcas diacríticas
 * combinantes (bloque U+0300 a U+036F, que tras `NFD` son la tilde y la ñ) y
 * SÓLO DESPUÉS se borran las palabras «región/de/del». Si se invierte, «región»
 * lleva una combinante entre la o y la n, la palabra literal «region» no casa, y
 * «Región del Biobío» normaliza a «regionbiobio» en vez de «biobio». La clase se
 * escribe con escapes `\u…`: ningún byte invisible que un editor por shell pueda
 * mutilar.
 */
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(?:region(?:es)?|del?)\b/g, '') // «región», «de», «del»: sin backtracking anidado (ReDoS)
    .replace(/[^a-z0-9]/g, '');
}

/**
 * El canonizador, cerrado sobre el catálogo que se está pintando.
 *
 * Devuelve el NOMBRE CORTO —que es la identidad que usa el resto de la pantalla:
 * `byRegion` del API viene por nombre, el cruce grafo↔coropleta viaja por nombre
 * y las pruebas lo leen por nombre—. El código oficial se acepta también como
 * entrada, porque una organización puede traerlo ya resuelto.
 */
export function crearCanon(
  regiones: readonly RegionCanonizable[],
): (texto: string | null | undefined) => string | null {
  const porNombre = new Map<string, string>();
  const porCodigo = new Map<string, string>();
  for (const r of regiones) {
    porNombre.set(norm(r.nombreCorto), r.nombreCorto);
    porCodigo.set(r.codigo, r.nombreCorto);
  }
  return (texto) => {
    if (!texto) return null;
    return porCodigo.get(texto) ?? porNombre.get(norm(texto)) ?? null;
  };
}

/**
 * Sentinela para «sin ubicar»: las organizaciones cuya `region` es NULL o no
 * casa ninguna del catálogo. Viaja por el MISMO canal `onRegionHover` que las
 * regiones, para que el cruce grafo↔coropleta las trate como una más sin que
 * sean una región de verdad. Canonizarla da `null` a propósito: no es una
 * región, es su ausencia hecha visible; por eso quien la use debe compararla
 * ANTES de canonizar. El `\u0000` inicial garantiza que ningún texto de región
 * real —que `norm` deja en `[a-z0-9]`— pueda igualarla.
 */
export const SIN_REGION = '\u0000sin-region';
