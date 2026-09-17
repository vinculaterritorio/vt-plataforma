/**
 * Las regiones de Chile y cómo casar el texto libre del backend con ellas.
 *
 * Vive aquí, y no dentro de un componente, porque DOS lo necesitan y con el
 * mismo criterio: la coropleta (que agrupa `organization.region` por región) y
 * el grafo (que, al cruzarse con la coropleta, tiene que decir en qué región
 * canónica cae la región cruda de un nodo). Repetir `norm` en los dos abriría
 * la puerta a que diverjan y a que «Ñuble» y «nuble» dejen de ser la misma.
 */

/** Las 16 regiones, de norte a sur — el orden en que Chile se recorre. */
export const REGIONES = [
  'Arica y Parinacota',
  'Tarapacá',
  'Antofagasta',
  'Atacama',
  'Coquimbo',
  'Valparaíso',
  'Metropolitana',
  "O'Higgins",
  'Maule',
  'Ñuble',
  'Biobío',
  'La Araucanía',
  'Los Ríos',
  'Los Lagos',
  'Aysén',
  'Magallanes',
] as const;

export type RegionChile = (typeof REGIONES)[number];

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

const CANON = new Map<string, RegionChile>(REGIONES.map((r) => [norm(r), r]));

/**
 * La región canónica que corresponde a un texto —o `null` si no casa ninguna de
 * las 16 (o el texto es nulo). Es la única puerta: nadie normaliza a mano.
 */
export function canonRegion(texto: string | null | undefined): RegionChile | null {
  if (!texto) return null;
  return CANON.get(norm(texto)) ?? null;
}

/**
 * Sentinela para «sin ubicar»: las organizaciones cuya `region` es NULL o no
 * casa ninguna de las 16. Viaja por el MISMO canal `onRegionHover` que las
 * regiones, para que el cruce grafo↔coropleta las trate como una más sin que
 * sean una región de verdad. `canonRegion(SIN_REGION)` es `null` a propósito:
 * no es una región, es su ausencia hecha visible; por eso quien la use debe
 * compararla ANTES de canonizar. El `\u0000` inicial garantiza que ningún
 * texto de región real —que `norm` deja en `[a-z0-9]`— pueda igualarla.
 */
export const SIN_REGION = '\u0000sin-region';
