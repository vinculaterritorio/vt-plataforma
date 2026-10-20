/**
 * El catálogo territorial del Estado, pedido al API.
 *
 * Las dieciséis regiones vivían escritas a mano en `lib/regionesChile.ts`. Eso
 * es una segunda copia de algo que ya existe —la tabla `region`, migración 0057,
 * con el Código Único Territorial del Estado— y las segundas copias se
 * desincronizan: Chile ha creado regiones dos veces en veinte años, y el día que
 * cree la decimoséptima habría que acordarse de este archivo.
 *
 * Lo que SÍ se queda en el frontend es la silueta —el ancho y el alto de cada
 * franja del cartograma—, porque es un dibujo y no un dato del Estado. Pero va
 * indexada por el CÓDIGO oficial y no por el nombre, que es lo que impide que un
 * renombre la deje coja sin que nadie se entere.
 */

import { apiClient } from './api';

export interface RegionDelCatalogo {
  /** Código oficial de dos dígitos (CUT). La clave estable. */
  codigo: string;
  /** El oficial del Estado: «Metropolitana de Santiago». */
  nombre: string;
  /** El que se lee y el que la gente reconoce: «Metropolitana». */
  nombreCorto: string;
  /** De norte a sur, 1 a 16. */
  orden: number;
}

export interface ComunaDelCatalogo {
  cut: string;
  nombre: string;
  region: string;
}

/*
 * Se pide con `apiClient`, como TODO lo demás, y no con un `fetch` a mano.
 *
 * La primera versión de este archivo traía su propio `fetch` y su propia base
 * (`process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api/v1'`). En jsdom no se notaba
 * —ahí este módulo está doblado— y en un navegador de verdad devolvía 404: la
 * pantalla entera se quedaba sin catálogo y sin grafo. Lo cazó `red.spec.ts` en
 * su PRIMERA corrida, que es exactamente para lo que se escribió.
 *
 * `apiClient` no es sólo la base: también lleva las credenciales, el manejo del
 * sobre de error y la detección de sesión caducada. Una segunda forma de hablar
 * con el API es una segunda forma de equivocarse.
 */

/** Las 16 regiones, ya ordenadas de norte a sur por el API. */
export function getRegiones(): Promise<RegionDelCatalogo[]> {
  return apiClient.get<RegionDelCatalogo[]>('/territorio/regiones');
}

/** Las comunas, todas o las de una región. */
export function getComunas(region?: string): Promise<ComunaDelCatalogo[]> {
  return apiClient.get<ComunaDelCatalogo[]>(
    region ? `/territorio/comunas?region=${encodeURIComponent(region)}` : '/territorio/comunas',
  );
}

/** Interfaz para combobox con CUT (nueva estructura). */
export interface ComunaConCUT {
  cut: string;
  nombre: string;
  region: string;
}

/** Obtener comunas de una región como opciones de combobox. */
export function getComunasParaCombobox(region: string): Promise<ComunaConCUT[]> {
  return apiClient.get<ComunaConCUT[]>(
    `/territorio/comunas?region=${encodeURIComponent(region)}`,
  );
}

/**
 * Un sector del catálogo del canal (#005, T005): lo que el formulario breve
 * ofrece para clasificar el problema. Viene de la tabla `need_sector` vía
 * `GET /territorio/sectores` — nunca una lista escrita aquí: la pantalla ofrece
 * exactamente lo que el servidor valida en `sectorCode`.
 */
export interface SectorDelCanal {
  code: string;
  name: string;
}

/** Los sectores del catálogo, ordenados por nombre en español (lo hace el API). */
export function getSectoresDelCanal(): Promise<SectorDelCanal[]> {
  return apiClient.get<SectorDelCanal[]>('/territorio/sectores');
}

/**
 * El territorio que se GUARDA es el nombre de la comuna, no su CUT.
 *
 * El combobox usa el CUT como valor (es único; el nombre no lo es entre
 * regiones), pero `need.territory` es el texto que se muestra en listados,
 * fichas y al asistente de IA. Hasta el 27-09-2026 el formulario mandaba el CUT
 * tal cual y la necesidad quedaba con territorio «16101» en vez de «Chillán».
 * Guardar además `commune_cut` es VT-06 (#217) y va aparte: exige la 0069
 * aplicada antes que el API.
 */
export function nombreDeComunaElegida(
  opciones: ReadonlyArray<{ value: string; label: string }>,
  cutElegido: string,
): string | undefined {
  if (!cutElegido) return undefined;
  return opciones.find((o) => o.value === cutElegido)?.label;
}
