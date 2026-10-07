/**
 * Organizaciones de prueba para que una celda territorial sea PUBLICABLE (#281).
 *
 * Desde el 02-10-2026 (#281, decisión del dueño del 06-10) el filtro territorial del directorio
 * lleva el umbral small-N (k = 5): con el corpus de desarrollo —cinco
 * organizaciones en todo el país— ningún recorte por región o comuna llega a k,
 * así que una prueba que quiera ver filas tiene que poner las suyas.
 *
 * `organization` no lleva RLS (ADR-045), por eso basta una conexión de migrador
 * sin tenant. Los nombres no contienen ninguna palabra que otra prueba busque
 * («universidad», «Ñuble»…): un fixture que casa con la búsqueda de otro fichero
 * cambia sus conteos sin avisar.
 */
import type { Pool } from "pg";

/**
 * Un reparto con el que Ñuble y Biobío son publicables, a grano de región y de
 * comuna (Chillán y Concepción), sobre el corpus de desarrollo.
 *
 * No basta con pasar de k en la celda que se quiere ver; la supresión es
 * complementaria y hay que dejarle a quién llevarse:
 *
 *   · Puerto Montt (Los Lagos) con 5 es la región SACRIFICABLE: el corpus deja
 *     O'Higgins y la Metropolitana con una organización cada una —dos celdas
 *     escondidas que suman 2, menos que k—, así que `byRegion` esconde además
 *     la publicada más pequeña. Sin Los Lagos, ésa sería Biobío o Ñuble.
 *   · San Carlos y Coronel con 6 hacen lo mismo dentro de cada región: si otra
 *     suite deja una comuna suelta bajo k, el complemento se las lleva a ellas
 *     y no a Chillán ni a Concepción.
 */
export const NUBLE_Y_BIOBIO_PUBLICABLES: Readonly<Record<string, number>> = {
  "16101": 10, // Chillán
  "16301": 6, // San Carlos
  "08101": 11, // Concepción
  "08102": 6, // Coronel
  "10101": 5, // Puerto Montt
};

export interface CeldasSembradas {
  /** Los ids creados, por comuna. */
  ids: string[];
  retirar: () => Promise<void>;
}

/**
 * Da de alta `cuantas` organizaciones en cada comuna pedida.
 *
 * @param etiqueta distingue las de este fichero de las de otro; va en el nombre.
 */
export async function sembrarOrganizaciones(
  migrador: Pool,
  etiqueta: string,
  porComuna: Readonly<Record<string, number>>,
): Promise<CeldasSembradas> {
  const ids: string[] = [];
  for (const [cut, cuantas] of Object.entries(porComuna)) {
    for (let i = 1; i <= cuantas; i++) {
      const fila = await migrador.query<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, comuna_cut)
         VALUES ($1, 'empresa', $2) RETURNING id`,
        [`Celda ${etiqueta} ${cut} ${String(i).padStart(2, "0")}`, cut],
      );
      ids.push(fila.rows[0]!.id);
    }
  }
  return {
    ids,
    retirar: async () => {
      for (const id of ids) {
        await migrador.query(`DELETE FROM organization WHERE id = $1`, [id]).catch(() => undefined);
      }
    },
  };
}
