/**
 * Dónde OPERA una organización — ADR-075, migración 0062.
 *
 * ─────────────────────────────────────────────── NO CONFUNDIR CON EL DOMICILIO
 *
 * `organization.comuna_cut` es UNA comuna: la sede. Esto es otra cosa, y por eso
 * vive en otra tabla: muchas comunas, o regiones enteras. Fundirlos obligaría a
 * elegir cuál de las N es la sede, y esa elección se volvería implícita.
 *
 * ───────────────────────────────────────── POR QUÉ SE REEMPLAZA Y NO SE PARCHEA
 *
 * La cobertura se escribe ENTERA, no fila a fila. Es una declaración sobre uno
 * mismo —«opero aquí, aquí y aquí»— y quien la mantiene la piensa completa. Con
 * altas y bajas sueltas habría que exponer el identificador de cada fila y el
 * cliente tendría que llevar la cuenta; con un reemplazo, mandar lo mismo dos
 * veces no cambia nada, que es la propiedad que hace una interfaz predecible.
 *
 * ──────────────────────────────────────────────── LA NORMALIZACIÓN, Y DÓNDE VIVE
 *
 * Una fila de región entera SUBSUME a las comunas de esa región: declarar Ñuble
 * y además Chillán no dice más que declarar Ñuble. El esquema no lo prohíbe —una
 * restricción así sería un disparador con estado—, así que se normaliza aquí, en
 * el único sitio por el que se escribe. La vista `organization_cobertura_comuna`
 * lleva `DISTINCT` para que, si algún día entrara una fila redundante por otra
 * puerta, la lectura no la duplique.
 */
import type { Tx } from "@vt/auth";

/** Una declaración de cobertura. `comunaCut` nulo = la región entera. */
export interface EntradaDeCobertura {
  regionCodigo: string;
  comunaCut: string | null;
}

/*
 * `Tx.query` devuelve `unknown` a propósito —el tipo no promete la forma del
 * driver— y según por dónde se entre llega el arreglo de filas o el objeto de
 * `pg` con `rows` dentro. Se aceptan las dos, igual que en
 * `territorio.service.ts`: dar por supuesta una es un `undefined` que aparece el
 * día que alguien cambia el camino, lejos de aquí.
 */
const filas = <T>(r: unknown): T[] =>
  Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []);

export const leerCobertura = async (
  tx: Tx,
  organizationId: string,
): Promise<EntradaDeCobertura[]> => {
  const r = await tx.query(
    `SELECT region_codigo, comuna_cut
       FROM organization_cobertura
      WHERE organization_id = $1
      ORDER BY region_codigo, comuna_cut NULLS FIRST`,
    [organizationId],
  );
  return filas<{ region_codigo: string; comuna_cut: string | null }>(r).map((f) => ({
    regionCodigo: f.region_codigo,
    comunaCut: f.comuna_cut,
  }));
};

/**
 * Quita lo que sobra: una comuna cuya región ya está declarada entera.
 *
 * Pura y exportada a propósito: es la única regla de negocio de este archivo y
 * se prueba sin base. Y devuelve lo QUITADO además de lo que queda, porque el
 * API se lo dice a quien escribió —«esto que mandaste ya estaba incluido»— en
 * vez de tragárselo en silencio.
 */
export function normalizar(entradas: EntradaDeCobertura[]): {
  quedan: EntradaDeCobertura[];
  subsumidas: EntradaDeCobertura[];
} {
  const regionesEnteras = new Set(
    entradas.filter((e) => e.comunaCut === null).map((e) => e.regionCodigo),
  );
  const vistas = new Set<string>();
  const quedan: EntradaDeCobertura[] = [];
  const subsumidas: EntradaDeCobertura[] = [];

  for (const e of entradas) {
    if (e.comunaCut !== null && regionesEnteras.has(e.regionCodigo)) {
      subsumidas.push(e);
      continue;
    }
    const llave = `${e.regionCodigo}|${e.comunaCut ?? ""}`;
    if (vistas.has(llave)) continue; // repetida en la misma petición: no es un error
    vistas.add(llave);
    quedan.push(e);
  }
  return { quedan, subsumidas };
}

/**
 * Reemplaza la cobertura de UNA organización.
 *
 * El borrado lleva su `WHERE organization_id` aunque la política de la 0062 ya
 * lo impone: si un día alguien quitara la política, este `WHERE` sigue siendo la
 * segunda barrera. Y si alguien pasara aquí un id ajeno, RLS no borraría nada —
 * ni una fila, ni un error—, que es la razón de que el llamador tenga prohibido
 * aceptar el identificador del cliente (ADR-026).
 */
export const reemplazarCobertura = async (
  tx: Tx,
  organizationId: string,
  entradas: EntradaDeCobertura[],
): Promise<EntradaDeCobertura[]> => {
  const { quedan } = normalizar(entradas);

  await tx.query(`DELETE FROM organization_cobertura WHERE organization_id = $1`, [
    organizationId,
  ]);

  for (const e of quedan) {
    await tx.query(
      `INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut)
       VALUES ($1, $2, $3)`,
      [organizationId, e.regionCodigo, e.comunaCut],
    );
  }
  return quedan;
};
