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

const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api/v1';

async function pedir<T>(ruta: string): Promise<T> {
  const res = await fetch(`${base}${ruta}`, { credentials: 'include' });
  if (!res.ok) {
    /*
     * Se lanza con el código dentro. Quien llama decide qué enseñar, pero nadie
     * puede confundir «no pude preguntar» con «no hay regiones»: un catálogo
     * vacío pintaría un país sin territorio y eso no es un estado de Chile.
     */
    throw new Error(`El catálogo territorial no respondió (HTTP ${res.status}).`);
  }
  return (await res.json()) as T;
}

/** Las 16 regiones, ya ordenadas de norte a sur por el API. */
export function getRegiones(): Promise<RegionDelCatalogo[]> {
  return pedir<RegionDelCatalogo[]>('/territorio/regiones');
}

/** Las comunas, todas o las de una región. */
export function getComunas(region?: string): Promise<ComunaDelCatalogo[]> {
  return pedir<ComunaDelCatalogo[]>(
    region ? `/territorio/comunas?region=${encodeURIComponent(region)}` : '/territorio/comunas',
  );
}
