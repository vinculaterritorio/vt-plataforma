/**
 * La red de vínculos que el contexto activo puede ver — VT-M05/M06 vistos como
 * grafo, no como listado.
 *
 * Un vínculo entre dos organizaciones existe cuando comparten un CONVENIO
 * (`agreement` + `agreement_organization`) o un PROYECTO (`project` +
 * `project_organization`). Las dos tablas de partes llevan FORCE ROW LEVEL
 * SECURITY, así que consultadas bajo `withTenantContext` sólo devuelven los
 * vínculos del tenant activo: la red es la del ecosistema de quien mira, no la
 * del país. La versión nacional agregada cruza tenants y espera el umbral
 * small-N (#99); ésta no.
 *
 * `organization` NO lleva RLS —es un catálogo de entidades conocidas—, así que
 * el nombre, el `kind` y la `region` de una parte se leen aunque sea de otro
 * tenant. Es legítimo: son las partes de MIS convenios, sé con quién los firmé.
 *
 * La forma del grafo es una ESTRELLA desde quien registra cada vínculo: la
 * organización dueña del convenio/proyecto (`organization_id`) se conecta con
 * cada parte. No se inventan aristas entre dos partes que sólo comparten dueña;
 * el dato que hay es «esta dueña vinculó a esta parte».
 */
import { withTenantContext, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";

export interface NodoRed {
  id: string;
  nombre: string;
  kind: string;
  region: string | null;
}
export interface AristaRed {
  desde: string;
  hasta: string;
  tipo: "convenio" | "proyecto";
}
export interface Red {
  nodes: NodoRed[];
  edges: AristaRed[];
  byRegion: { region: string | null; total: number }[];
  /** Cuántos vínculos hay en total (bajo RLS), antes de aplicar el tope. */
  totalVinculos: number;
  /** true si `edges` viene recortado al tope: no son todos. */
  truncado: boolean;
}

const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : []);

/**
 * El tope de vínculos que /network devuelve, configurable por entorno.
 *
 * Sin tope, la red se devolvía entera y una respuesta llegó a medir 22 MB: a
 * escala nacional el ecosistema de una organización grande no cabe en una
 * respuesta ni es legible en un grafo. El recorte se hace en SQL —el motor no
 * materializa los 22 MB—, y la respuesta dice el total real y si recortó, para
 * que la ausencia no se lea como dato. Configurable porque el número «apropiado»
 * depende del despliegue, no del código.
 */
const MAX_VINCULOS_DEFECTO = 500;
const maxVinculos = (): number => {
  const v = Number.parseInt(process.env.VT_RED_MAX_VINCULOS ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : MAX_VINCULOS_DEFECTO;
};

/**
 * Las dos fuentes de vínculos, ya acotadas por RLS —`agreement`/`project` y sus
 * tablas de partes sólo devuelven las del tenant—. `DISTINCT` porque una
 * organización puede aparecer en varias partes del mismo vínculo. Se declara una
 * sola vez y se reutiliza para contar y para traer la página: contar una cosa y
 * pintar otra sería el defecto que este endpoint evita.
 */
const UNION_VINCULOS = `
  SELECT DISTINCT a.organization_id AS desde, ao.organization_id AS hasta, 'convenio' AS tipo
    FROM agreement a
    JOIN agreement_organization ao ON ao.agreement_id = a.id
   WHERE ao.organization_id <> a.organization_id
  UNION
  SELECT DISTINCT p.organization_id AS desde, po.organization_id AS hasta, 'proyecto' AS tipo
    FROM project p
    JOIN project_organization po ON po.project_id = p.id
   WHERE po.organization_id <> p.organization_id`;

export const redDelContexto = async (tx: Tx, ctx: RequestContext): Promise<Red> =>
  withTenantContext(tx, ctx, async (t) => {
    /*
     * Las aristas, de las dos fuentes, ya acotadas por RLS. `agreement` y
     * `project` sólo devuelven las del tenant; sus tablas de partes también.
     * `DISTINCT` porque una organización puede aparecer en varias partes del
     * mismo vínculo y no queremos la arista repetida.
     */
    // El total REAL de vínculos visibles, antes del tope: es lo que permite
    // saber si lo devuelto son todos. Va bajo la misma RLS que la página.
    const totalVinculos = Number(
      filas<{ n: number }>(
        await t.query(`SELECT count(*)::int AS n FROM (${UNION_VINCULOS}) v`),
      )[0]?.n ?? 0,
    );

    // La página de vínculos, recortada EN SQL al tope. `ORDER BY` estable para que
    // el recorte sea determinista y no una muestra distinta en cada llamada.
    const max = maxVinculos();
    const aristas = filas<AristaRed>(
      await t.query(
        `SELECT desde, hasta, tipo FROM (${UNION_VINCULOS}) v
          ORDER BY tipo, desde, hasta
          LIMIT $1`,
        [max],
      ),
    );
    const truncado = totalVinculos > aristas.length;

    /*
     * Los nodos: toda organización que aparece en alguna arista DEVUELTA, en
     * cualquiera de los dos extremos. Se leen de `organization` (sin RLS) para
     * tener el nombre y la región. Si el contexto no tiene ni un vínculo, `ids`
     * queda vacío y no hay red — devolvemos listas vacías sin consultar de más.
     */
    const ids = [...new Set(aristas.flatMap((e) => [e.desde, e.hasta]))];
    if (ids.length === 0)
      return { nodes: [], edges: [], byRegion: [], totalVinculos, truncado };

    const nodes = filas<NodoRed>(
      await t.query(
        `SELECT id, legal_name AS nombre, kind, region
           FROM organization
          WHERE id = ANY($1)
          ORDER BY legal_name`,
        [ids],
      ),
    );

    /*
     * El conteo por región sale de los nodos ya recogidos, no de otra consulta:
     * son las mismas organizaciones y así el total no puede divergir de la lista
     * que se pinta. `region` puede ser NULL —una organización sin región
     * declarada— y se cuenta aparte, no se esconde.
     */
    const porRegion = new Map<string | null, number>();
    for (const n of nodes) porRegion.set(n.region, (porRegion.get(n.region) ?? 0) + 1);
    const byRegion = [...porRegion.entries()]
      .map(([region, total]) => ({ region, total }))
      .sort((a, b) => b.total - a.total);

    return { nodes, edges: aristas, byRegion, totalVinculos, truncado };
  });
