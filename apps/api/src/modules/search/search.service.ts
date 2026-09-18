/**
 * Búsqueda global transversal — VT-CORE-RF-002.
 *
 * Una consulta, nueve tipos de objeto, y la autorización de cada uno tal cual la
 * define su tabla. El porqué del índice y de la eñe está en la migración 0047; el
 * porqué de la conversión del texto, en `busqueda/consulta.ts`.
 *
 * ────────────────────────────────────── POR QUÉ UN `UNION ALL` Y NO NUEVE VIAJES
 *
 * Nueve consultas separadas serían nueve idas y vueltas para una caja de búsqueda
 * que se usa mientras se escribe. Van en una sola sentencia, y como cada rama
 * lleva su propio `LIMIT`, el planificador acota cada índice GIN por separado.
 *
 * ─────────────────────────────────────────── LA AUTORIZACIÓN NO ESTÁ AQUÍ
 *
 * No hay ni un `WHERE organization_id = ...` en todo el archivo, y es a propósito.
 * Ocho de las nueve tablas llevan RLS con FORCE, así que la política de cada una
 * se aplica sola dentro de `withTenantContext`. Escribir además el filtro a mano
 * sería duplicar la regla en un sitio donde puede quedarse vieja, y taparía el
 * caso en que la política estuviera mal: si RLS fallara, esta consulta seguiría
 * saliendo bien y nadie se enteraría.
 *
 * La novena —`organization`— no lleva RLS: es el directorio del ecosistema y su
 * pantalla ya la ve cualquiera. Está dicho en la 0047 y se repite aquí porque es
 * la única de las nueve donde la frase «lo autoriza RLS» sería falsa.
 *
 * ──────────────────────────────────────────────────── EL ORDEN, Y SU LÍMITE
 *
 * `ts_rank` ordena dentro de cada tipo por lo bien que encaja el texto. Entre
 * tipos distintos **no significa nada comparable** —el rango de una necesidad
 * larga y el del nombre de una organización no miden lo mismo—, así que mezclar
 * por rango es una aproximación y no una verdad. Lo que sí se garantiza es que
 * ningún tipo tapa a los demás: cada uno trae como mucho `POR_TIPO`.
 */
import type { RequestContext } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { withTenantContext } from "@vt/auth";
import {
  aConsulta,
  POR_TIPO,
  TOPE_DE_LA_BUSQUEDA,
  enlaceDe,
  NOMBRE_DEL_TIPO,
  recortarResultados,
} from "../../busqueda/consulta";

export interface Resultado {
  tipo: string;
  etiqueta: string;
  id: string;
  titulo: string;
  contexto: string | null;
  enlace: string | null;
  rango: number;
}

/**
 * Las nueve ramas. `contexto` es la segunda línea del resultado: lo que permite
 * distinguir dos objetos que se llaman parecido sin tener que abrirlos.
 */
const RAMAS: { tipo: string; sql: string }[] = [
  { tipo: "need", sql: `SELECT id, title AS titulo, status AS contexto, busqueda FROM need` },
  { tipo: "challenge", sql: `SELECT id, title AS titulo, status AS contexto, busqueda FROM challenge` },
  { tipo: "project", sql: `SELECT id, title AS titulo, status AS contexto, busqueda FROM project` },
  { tipo: "organization", sql: `SELECT id, legal_name AS titulo, kind AS contexto, busqueda FROM organization` },
  { tipo: "agreement", sql: `SELECT id, title AS titulo, status AS contexto, busqueda FROM agreement` },
  { tipo: "capability", sql: `SELECT id, title AS titulo, visibility AS contexto, busqueda FROM capability` },
  { tipo: "knowledge_asset", sql: `SELECT id, title AS titulo, status AS contexto, busqueda FROM knowledge_asset` },
  { tipo: "training_offer", sql: `SELECT id, title AS titulo, status AS contexto, busqueda FROM training_offer` },
  { tipo: "internship_opportunity", sql: `SELECT id, title AS titulo, status AS contexto, busqueda FROM internship_opportunity` },
];

/*
 * El SQL se compone una sola vez al cargar el módulo, y a partir de una lista de
 * literales que están arriba en este mismo archivo. Nada de lo que escribe quien
 * busca entra aquí: el texto viaja SIEMPRE como el parámetro $1, y ya convertido.
 */
const SENTENCIA = RAMAS.map(
  ({ tipo, sql }) => `(
     SELECT '${tipo}' AS tipo, id::text AS id, titulo, contexto,
            ts_rank(busqueda, consulta) AS rango
       FROM (${sql}) AS t, to_tsquery('spanish', $1) AS consulta
      WHERE busqueda @@ consulta
      ORDER BY rango DESC, titulo
      LIMIT ${POR_TIPO + 1})`,
).join("\n   UNION ALL\n");

export const buscar = async (
  tx: Tx,
  ctx: RequestContext,
  texto: string,
): Promise<{ items: Resultado[]; consulta: string | null; hayMas: boolean }> => {
  const consulta = aConsulta(texto);
  // Sin nada que buscar no se toca la base. Cero es la respuesta correcta a «no
  // has escrito nada», no un error: la caja se monta vacía en cada pantalla.
  if (consulta === null) return { items: [], consulta: null, hayMas: false };

  const filas = await withTenantContext(tx, ctx, async (t) => {
    // Sin `LIMIT` global aquí: cada rama trae POR_TIPO+1 (a lo sumo 9×11 filas,
    // nada), y el recorte —con su aviso de que sobró— lo hace `recortarResultados`
    // en memoria, que es donde se puede DECIR «hay más» sin una segunda consulta.
    const r = await t.query(
      `${SENTENCIA}\n ORDER BY rango DESC, titulo`,
      [consulta],
    );
    return (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as {
      tipo: string;
      id: string;
      titulo: string;
      contexto: string | null;
      rango: number;
    }[];
  });

  const resultados: Resultado[] = filas.map((f) => ({
    tipo: f.tipo,
    etiqueta: NOMBRE_DEL_TIPO[f.tipo] ?? f.tipo,
    id: f.id,
    titulo: f.titulo,
    contexto: f.contexto,
    enlace: enlaceDe(f.tipo, f.id),
    rango: Number(f.rango),
  }));

  // Los dos topes, y ninguno mudo: POR_TIPO para que un tipo no tape a los demás,
  // TOPE_DE_LA_BUSQUEDA para la respuesta entera. `hayMas` deja que la pantalla
  // diga «afina la búsqueda» en vez de enseñar una parte como si fuera el todo.
  const { items, hayMas } = recortarResultados(resultados, POR_TIPO, TOPE_DE_LA_BUSQUEDA);
  return { consulta, items, hayMas };
};
