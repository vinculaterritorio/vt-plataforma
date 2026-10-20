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
import { realzaCoberturaEnLaRed } from "../../territorio/alcance";
import { DomainError, ErrorCodes, type RequestContext } from "@vt/contracts";
import { suprimirConComplemento, umbralSmallN } from "../../common/small-n";
import { puedeVerAgregadosTerritoriales } from "../../common/actor";
import { MENSAJE_NO_OBSERVA } from "../../common/quien-observa";

export interface NodoRed {
  id: string;
  nombre: string;
  kind: string;
  /** Dónde ESTÁ: la región de su domicilio. Es lo que sitúa su punto. */
  region: string | null;
  /**
   * Dónde OPERA: las regiones que declara cubrir (ADR-075, migración 0062).
   *
   * Viaja SIEMPRE, esté encendida o no la decisión 3, porque el punto no se
   * mueve nunca: esto sólo decide a quién se ilumina. Y una rama que sólo se
   * calcula cuando está encendida es una rama que nadie ha visto correr.
   */
  cubre: string[];
}
export interface AristaRed {
  desde: string;
  hasta: string;
  tipo: "convenio" | "proyecto";
}
export interface Red {
  nodes: NodoRed[];
  edges: AristaRed[];
  /** Cuántos vínculos hay en total (bajo RLS), antes de aplicar el tope. */
  totalVinculos: number;
  /** true si `edges` viene recortado al tope: no son todos. */
  truncado: boolean;
  /**
   * Decisión 3 de ADR-075: ¿se ilumina también por cobertura al señalar una
   * región? La decide el servidor y viaja en la carga útil para que la pantalla
   * tenga UNA fuente y no una copia de la política.
   */
  realzaCobertura: boolean;
}

const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : []);

/**
 * El territorio del ECOSISTEMA, no el de los vínculos — 21-09-2026.
 *
 * ──────────────────────────────────────────────── EL DEFECTO QUE ESTO ARREGLA
 *
 * Este conteo salía de `nodes`, y `nodes` sale de las ARISTAS: sólo entra una
 * organización que comparta convenio o proyecto con otra. El comentario que
 * había lo defendía bien —«así el total no puede divergir de la lista que se
 * pinta»— y para un grafo de vínculos era verdad.
 *
 * Pero el panel se llama «El territorio» y dibuja Chile. Alimentarlo desde las
 * aristas lo convertía en el mapa de los VÍNCULOS, no el del ecosistema, con una
 * consecuencia que se ve de golpe: medido en producción el 21-09-2026, había
 * **3 organizaciones ubicadas, 2 convenios, 2 proyectos y CERO filas de partes**
 * —cada entidad con una sola parte, su dueña—. Una sola parte no forma pareja,
 * así que cero aristas, cero nodos y **el mapa entero en blanco** aunque las tres
 * tuvieran su comuna declarada. El dueño lo abrió y vio un país vacío.
 *
 * Un producto que empieza tiene organizaciones antes que convenios. Si el mapa
 * espera a los convenios, está vacío justo durante los meses en que hay que
 * enseñarlo.
 *
 * ────────────────────────────────────────────────── POR QUÉ NO ABRE NADA
 *
 * `organization` no lleva RLS a propósito (ADR-045) y el directorio ya lista
 * todas a cualquiera con contexto. Contarlas por región no enseña nada que
 * `GET /organizations` no enseñe ya, y lo que cuelga de cada una sigue protegido.
 *
 * ─────────────────────────────────────────── SMALL-N: k = 5 (P-16, 28-09-2026)
 *
 * Aun así, el dueño decidió que este conteo ES una vista territorial y lleva el
 * mismo umbral que las comparaciones (#245, `data/privacidad.md` §3): una región
 * con menos de k organizaciones sale con `total: null`, nunca con el número
 * exacto. `k` sale de `common/small-n.ts`, el mismo que usa M10; aquí no se
 * escribe ningún 5.
 *
 * `region` NULL —sin comuna declarada— es una celda más y sigue la misma regla:
 * es la cifra que dice cuánto falta por ubicar, y bajo k se dice «menos de k».
 *
 * ESTE ARTEFACTO NO PUBLICA EL TOTAL de estas celdas, y es un invariante del
 * contrato: `totalVinculos` cuenta vínculos del tenant y `nodes` sólo las
 * organizaciones con aristas devueltas; ninguno suma `byRegion`. La supresión
 * complementaria protege sólo frente a quien no conozca el total por otra
 * vía; cuáles son esas vías y por qué quedan abiertas está inventariado en
 * #395 (`docs/architecture/INVENTARIO_SMALL_N_TOTALES_395.md`, §1) y medido en
 * `network-http.test.ts`.
 *
 * DESDE #332 (I-11) ESTE CONTEO SÓLO SE SIRVE en `territorioDeLaRed` —la
 * coropleta territorial de `/red`—, bajo `regional.analytics.view`: el
 * agregado del territorio es del gobierno regional y de quien administra la
 * plataforma. El directorio (`GET /organizations`) sigue abierto por decisión
 * del dueño (#281); lo que I-11 reserva es la vista agregada presentada.
 *
 * El orden es por NOMBRE y no por total: ordenar por el conteo real delataría,
 * por la posición, cuál de dos regiones suprimidas tiene más organizaciones.
 *
 * ──────────────── LA REGIÓN SE CANONIZA AQUÍ, ANTES DE AGRUPAR Y SUPRIMIR (#265)
 *
 * Agrupaba por `COALESCE(r.nombre_corto, o.region)`: una organización con
 * comuna caía en «Ñuble» y otra sin comuna con el texto libre «Nuble» caía en
 * una celda APARTE. Con k = 5, Ñuble (4) y «Nuble» (1) salían las dos
 * suprimidas, la pantalla las fundía con su canonizador y escribía «Ñuble:
 * menos de 5» de una región que tiene CINCO. Medido por QA el 29-09.
 *
 * El umbral se aplica a la celda que se PUBLICA, así que la región tiene que
 * ser la canónica antes de contar. El texto libre se casa contra el catálogo
 * `region` igual que `crearCanon` del frontend (apps/web/src/lib/regionesChile.ts):
 * por código, o por nombre corto u oficial sin tildes, sin mayúsculas y sin
 * «región/de/del». Lo que no casa con ninguna región es «sin ubicar» (NULL):
 * una sola celda, no una por cada forma de escribir mal un nombre.
 */
const NORMALIZA = (x: string) => `regexp_replace(
         regexp_replace(
           lower(translate(${x}, 'ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑÇáàäâéèëêíìïîóòöôúùüûñç',
                                 'aaaaeeeeiiiioooouuuuncaaaaeeeeiiiioooouuuunc')),
           '\\m(regiones|region|del|de)\\M', '', 'g'),
         '[^a-z0-9]', '', 'g')`;

/** Una celda de `byRegion` con el código de catálogo de su región (`null`: sin ubicar). */
type CeldaDeRegion = { codigo: string | null; region: string | null; total: number | null };

const contarPorRegionConCodigo = async (t: Tx, k: number): Promise<CeldaDeRegion[]> =>
  suprimirConComplemento(
    filas<{ codigo: string | null; region: string | null; total: number }>(
      await t.query(
        `SELECT COALESCE(rc.codigo, rt.codigo) AS codigo,
                COALESCE(rc.nombre_corto, rt.nombre_corto) AS region, count(*)::int AS total
           FROM organization o
           LEFT JOIN comuna c  ON c.cut = o.comuna_cut
           LEFT JOIN region rc ON rc.codigo = c.region_codigo
           LEFT JOIN LATERAL (
             SELECT r.codigo, r.nombre_corto
               FROM region r
              WHERE rc.codigo IS NULL
                AND o.region IS NOT NULL
                AND (r.codigo = btrim(o.region)
                     OR ${NORMALIZA("r.nombre_corto")} = ${NORMALIZA("o.region")}
                     OR ${NORMALIZA("r.nombre")} = ${NORMALIZA("o.region")})
              ORDER BY r.codigo
              LIMIT 1
           ) rt ON true
          GROUP BY 1, 2
          ORDER BY COALESCE(rc.nombre_corto, rt.nombre_corto) COLLATE "es-CL-x-icu" NULLS LAST`,
      ),
    ).map((f) => ({ codigo: f.codigo, region: f.region, total: Number(f.total) })),
    k,
  );

const contarPorRegion = async (
  t: Tx,
  k: number,
): Promise<{ region: string | null; total: number | null }[]> =>
  (await contarPorRegionConCodigo(t, k)).map(({ region, total }) => ({ region, total }));

/**
 * ¿`byRegion` PUBLICA el número de esta región? — #281, decisión del dueño del 06-10-2026, interina desde el
 * 02-10-2026.
 *
 * Es la MISMA cuenta y la misma supresión que sale por `/network`, preguntada
 * por código. La usa el filtro territorial del directorio para no entregar por
 * otra ruta lo que aquí se calla: una región bajo k, o la que se escondió como
 * complemento. Una región sin ninguna organización no tiene celda y tampoco se
 * publica: decir «cero» ya es un conteo.
 */
export const regionPublicadaEnLaRed = async (t: Tx, codigo: string, k: number): Promise<boolean> =>
  (await contarPorRegionConCodigo(t, k)).some((c) => c.codigo === codigo && c.total !== null);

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
const PARTICIPANTES = `
  SELECT a.id AS vinculo, 'convenio'::text AS tipo, a.organization_id AS org FROM agreement a
  UNION
  SELECT ao.agreement_id, 'convenio'::text, ao.organization_id FROM agreement_organization ao
  UNION
  SELECT p.id, 'proyecto'::text, p.organization_id FROM project p
  UNION
  SELECT po.project_id, 'proyecto'::text, po.organization_id FROM project_organization po`;

/*
 * Una arista por CADA PAREJA de participantes del mismo convenio o proyecto, no
 * sólo «dueño → parte» — decisión del dueño, 18-09-2026.
 *
 * Antes la red de un contexto salía SIEMPRE en estrella: las contrapartes no se
 * tocaban entre sí aunque hubieran firmado el mismo convenio. Y es falso: si tres
 * organizaciones firman un convenio, las tres están vinculadas.
 *
 * NO abre datos: las tres ya salían como nodos, y el convenio que las une es uno
 * que este contexto ya podía ver —lo filtra la RLS de `agreement`/`project`, que
 * aquí no se toca; los participantes se leen a través de ella—. Lo que cambia es
 * el SIGNIFICADO de la línea, y con él las cifras de la pantalla: un convenio de
 * tres pasa de dos líneas a tres.
 *
 * `y.org > x.org` hace dos cosas de una: da cada pareja UNA vez —da igual el
 * orden— y descarta la pareja de una organización consigo misma. Por eso
 * `desde`/`hasta` ya no significan «dueño» y «parte»: son los dos extremos, en
 * orden canónico.
 *
 * El precio, dicho en voz alta: esto es un auto-join, y un convenio con N partes
 * da N·(N-1)/2 aristas. El tope de abajo sigue acotando lo que se devuelve, pero
 * el `count(*)` no tiene tope y crece con el cuadrado del convenio más grande.
 */
const UNION_VINCULOS = `
  SELECT DISTINCT x.org AS desde, y.org AS hasta, x.tipo AS tipo
    FROM (${PARTICIPANTES}) x
    JOIN (${PARTICIPANTES}) y
      ON y.vinculo = x.vinculo AND y.tipo = x.tipo AND y.org > x.org`;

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

    /*
     * La página de vínculos, recortada EN SQL al tope. `ORDER BY` estable para que
     * el recorte sea determinista y no una muestra distinta en cada llamada.
     *
     * Y NO encabezado por `tipo`: ordenar por la categoría no recorta la lista,
     * BORRA categorías enteras —medido el 18-09-2026: con el tope alcanzado
     * salían los convenios y CERO proyectos, y el aviso «2 de 3» se leía como
     * «faltan algunos» en vez de «falta un tipo entero»—.
     */
    const max = maxVinculos();
    const aristas = filas<AristaRed>(
      await t.query(
        `SELECT desde, hasta, tipo FROM (${UNION_VINCULOS}) v
          ORDER BY desde, hasta, tipo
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
      /*
       * Sin vínculos no hay red: listas vacías, sin consultar de más. El
       * territorio —el conteo de organizaciones por región— sigue existiendo,
       * pero ya no sale por aquí: desde #332 (I-11) vive en
       * `territorioDeLaRed`, servido sólo al gobierno regional y a quien
       * administra la plataforma (`GET /network/by-region`).
       */
      return {
        nodes: [],
        edges: [],
        totalVinculos,
        truncado,
        realzaCobertura: realzaCoberturaEnLaRed(process.env),
      };

    const nodes = filas<NodoRed>(
      await t.query(
        /*
         * La región sale de la COMUNA declarada, y sólo si no hay comuna se cae
         * al texto libre —herencia de cuando el territorio era una cadena—.
         *
         * Se devuelve el nombre CORTO a propósito: es el que la pantalla conoce.
         * El oficial es «Metropolitana de Santiago» y la canonización del
         * frontend compara EXACTO contra «Metropolitana», así que mandarle el
         * oficial convertiría en «sin ubicar» justo a las que sí declararon su
         * comuna. Medido antes de escribirlo, no después.
         */
        /*
         * `cubre` sale de `organization_cobertura` DIRECTO, uniendo por
         * `region_codigo`, y no de la vista que expande a comunas: el mapa
         * trabaja por regiones, así que expandir una región entera a sus
         * treinta comunas para volver a agregarlas sería trabajo tirado.
         *
         * `LEFT JOIN LATERAL` y `COALESCE(…, '{}')`: una organización sin
         * cobertura declarada tiene que llegar con la lista VACÍA, no con
         * `null`. Un `null` aquí obligaría a cada consumidor a acordarse, y el
         * día que uno se olvide el mapa se cae al señalar una región.
         */
        `SELECT o.id, o.legal_name AS nombre, o.kind,
                COALESCE(r.nombre_corto, o.region) AS region,
                COALESCE(cob.cubre, '{}') AS cubre
           FROM organization o
           LEFT JOIN comuna c ON c.cut = o.comuna_cut
           LEFT JOIN region r ON r.codigo = c.region_codigo
           LEFT JOIN LATERAL (
             SELECT array_agg(DISTINCT rc.nombre_corto) AS cubre
               FROM organization_cobertura oc
               JOIN region rc ON rc.codigo = oc.region_codigo
              WHERE oc.organization_id = o.id
           ) cob ON true
          WHERE o.id = ANY($1)
          ORDER BY o.legal_name COLLATE "es-CL-x-icu"`,
        [ids],
      ),
    );

    return {
      nodes,
      edges: aristas,
      totalVinculos,
      truncado,
      realzaCobertura: realzaCoberturaEnLaRed(process.env),
    };
  });

/**
 * El conteo territorial —organizaciones por región de TODO el país— que la
 * coropleta de `/red` pinta. Es la analítica agregada del territorio de la
 * interina I-11 (#332, 07-10-2026): la ve el gobierno regional —un organismo
 * del Estado con el rol de su tipo Y con la relación de observación vigente
 * (0112, #355)— y la administración de la plataforma. El resto recibe 403 con
 * la misma frase que `regional.observe` (#331).
 *
 * El guard (`regional.analytics.view`) ya exigió organismo del Estado con el
 * rol de su tipo o plataforma; la relación vigente vive en la base y se
 * comprueba aquí, igual que `exigirQueObserva` en `procesos-observados`.
 *
 * VIVIÓ DENTRO DE `/network`: cualquier membresía lo leía porque `organization`
 * no lleva RLS (el directorio ya lista a todas). Lo que I-11 reserva no es la
 * lectura de la tabla —abierta por decisión del dueño (#281)— sino el AGREGADO
 * presentado: por eso se sirve aparte y bajo su propia policy, y `/network`
 * (la red propia del contexto, RLS mediante) se queda sin él. La cuenta y su
 * supresión small-N no cambian: es la misma `contarPorRegion` de siempre,
 * con el mismo k (`common/small-n.ts`) y sin publicar el total.
 */
export interface TerritorioDeLaRed {
  byRegion: { region: string | null; total: number | null }[];
  /** El k con el que se suprimió `byRegion`, para que la pantalla diga «menos de k». */
  umbralSmallN: number;
}

export const territorioDeLaRed = async (
  tx: Tx,
  ctx: RequestContext,
): Promise<TerritorioDeLaRed> => {
  if (!(await puedeVerAgregadosTerritoriales(tx, ctx))) {
    throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_NO_OBSERVA);
  }
  return withTenantContext(tx, ctx, async (t) => {
    const k = umbralSmallN(process.env);
    return { byRegion: await contarPorRegion(t, k), umbralSmallN: k };
  });
};
