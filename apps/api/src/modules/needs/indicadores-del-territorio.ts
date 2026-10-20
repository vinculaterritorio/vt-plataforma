/**
 * Las cifras del TERRITORIO — #332 pieza C (migración 0117; interina I-11 y la
 * propuesta I-35, preguntas 6.1, 6.3, 6.4, 6.5, 6.7 y 6.8 del inventario
 * `gobernanza/evidencia/issue-332/INVENTARIO_SUPERFICIE_ANALITICA.md`).
 *
 * Vive en el módulo de necesidades, junto a `procesos-observados.ts`, porque
 * ése es el único sitio que declara el alcance `observacion`
 * (`lectura-de-la-region.ts`; ADR-001: un módulo no importa el interior de otro).
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE ENTREGA
 *
 * M-03, M-04 y M-05 (`data/metricas.md`, fórmulas PROPUESTA, P-03) por mes y
 * por región del catálogo —la de la comuna de la necesidad; sin comuna, «Sin
 * ubicar»—, de los últimos `MESES` meses. Celdas, nunca filas: ni nombres de
 * organizaciones, ni identificadores, ni textos. Rotulado PROPUESTA y nunca
 * «resultado atribuible» (BI-07). M-06, M-07, M-08 y M-12 quedan fuera hasta la
 * firma (6.5).
 *
 * ──────────────────────────────────────────────────── DOS CAMINOS Y DOS LLAVES
 *
 *   · El gobierno regional (`GET` con su contexto): el guard
 *     (`regional.analytics.view`) exigió organismo del Estado con el rol de su
 *     tipo; aquí se exige la relación VIGENTE (`esGobiernoRegional`, en la
 *     base) y sólo entonces `conLecturaDeLaRegion` declara `observacion`. La
 *     base (`vt_indicadores_del_territorio`) comprueba tipo, relación y región
 *     por su cuenta y devuelve su región y «Sin ubicar».
 *   · La plataforma (6.7): por `enPlataforma` (alcance `plataforma` +
 *     `platform_admin`, lo comprueba la base), sin contexto, las 16 regiones.
 *
 * k: `umbralSmallN(process.env)` (`common/small-n.ts`, la única fuente de k del
 * API). La base conserva el suelo de 5 como segunda llave y exige k
 * organizaciones Y k casos (6.3), con supresión complementaria. Aquí NO se
 * vuelve a suprimir ni se rellena: un NULL de la base sale `null`, nunca 0.
 *
 * n se cuenta en la base desde las filas de `need` y `challenge` (6.8): el
 * `sample_size` declarado de una medición no entra.
 *
 * No deja evento en la bitácora: no cambia nada, y leer celdas suprimidas no
 * es un acceso a datos de una organización (como #331).
 */
import type { RequestContext, TerritorialIndicatorCell, TerritorialIndicators, TerritorialMetricId } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { esGobiernoRegional } from "../../common/actor";
import { MENSAJE_NO_OBSERVA } from "../../common/quien-observa";
import { umbralSmallN } from "../../common/small-n";
import { conLecturaDeLaRegion } from "./lectura-de-la-region";

/** La ventana: los últimos doce meses calendario (UTC), el en curso incluido. */
export const MESES = 12;

export const AVISO_TERRITORIAL =
  "Cifras del territorio con fórmulas PROPUESTA (P-03), sin firma: no son warehouse M10 ni resultado atribuible. " +
  "Una celda con menos de k organizaciones o menos de k casos, o escondida para que no se despeje otra, sale sin número.";

export const METRICAS_TERRITORIALES: TerritorialIndicators["metricas"] = [
  {
    id: "M-03",
    nombre: "Necesidades registradas",
    unidad: "necesidades",
    definicion: "Necesidades creadas en el mes por empresas, archivadas incluidas.",
  },
  {
    id: "M-04",
    nombre: "Desafíos creados",
    unidad: "desafios",
    definicion: "Desafíos creados en el mes, también los directos (sin necesidad: van a «Sin ubicar»).",
  },
  {
    id: "M-05",
    nombre: "Conversión de necesidad a desafío",
    unidad: "porcentaje",
    definicion:
      "Cohorte: necesidades creadas en el mes con un desafío creado en el mismo mes, sobre las necesidades creadas en el mes.",
  },
];

type Fila = Record<string, unknown>;
const filasDe = (r: unknown): Fila[] =>
  Array.isArray(r) ? (r as Fila[]) : (((r as { rows?: Fila[] } | null)?.rows ?? []) as Fila[]);

/** Un número de la base o `null`. Nunca 0 por un NULL. */
const numero = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** `date` de la base (Date o texto) como `YYYY-MM`. */
const mesDe = (v: unknown): string => {
  if (v instanceof Date) {
    return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  return String(v).slice(0, 7);
};

export function comoCelda(f: Fila): TerritorialIndicatorCell {
  const suprimida = f.suprimida !== false;
  return {
    metrica: String(f.metrica) as TerritorialMetricId,
    regionCodigo: f.region_codigo === null || f.region_codigo === undefined ? null : String(f.region_codigo),
    region: String(f.region),
    mes: mesDe(f.mes),
    // Una celda suprimida no lleva número aunque la base lo trajera por error.
    valor: suprimida ? null : numero(f.valor),
    nOrganizaciones: suprimida ? null : numero(f.n_organizaciones),
    nCasos: suprimida ? null : numero(f.n_casos),
    suprimida,
  };
}

/**
 * La consulta. `mes` sale como texto ISO para no depender de la zona del
 * proceso al convertir un `date` en `Date`.
 */
const CONSULTA = `SELECT metrica, region_codigo, region, to_char(mes, 'YYYY-MM') AS mes, valor,
                         n_organizaciones, n_casos, suprimida
                    FROM vt_indicadores_del_territorio($1, $2)`;

const ventanaDe = (celdas: TerritorialIndicatorCell[]): TerritorialIndicators["ventana"] => {
  const meses = [...new Set(celdas.map((c) => c.mes))].sort();
  const ahora = new Date();
  const hasta = `${ahora.getUTCFullYear()}-${String(ahora.getUTCMonth() + 1).padStart(2, "0")}`;
  return { tipo: "meses", desde: meses[0] ?? hasta, hasta: meses[meses.length - 1] ?? hasta, meses: MESES };
};

const armar = (
  ambito: TerritorialIndicators["ambito"],
  k: number,
  filas: Fila[],
): TerritorialIndicators => {
  const celdas = filas.map(comoCelda);
  return {
    kind: "territorial",
    propuesta: true,
    aviso: AVISO_TERRITORIAL,
    ambito,
    umbralSmallN: k,
    ventana: ventanaDe(celdas),
    metricas: METRICAS_TERRITORIALES,
    celdas,
  };
};

/**
 * El gobierno regional: relación VIGENTE o 403 con la frase de siempre
 * (CORFO, una relación revocada, la Secretaría Técnica dada de alta como
 * `estado`: la misma).
 */
export async function indicadoresQueObserva(
  tx: Tx,
  ctx: RequestContext,
  env: Record<string, string | undefined> = process.env,
): Promise<TerritorialIndicators> {
  if (!(await esGobiernoRegional(tx, ctx))) {
    throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_NO_OBSERVA);
  }
  const k = umbralSmallN(env);
  const { region, filas } = await conLecturaDeLaRegion(tx, ctx, async (t) => {
    const relacion = filasDe(
      await t.query(
        `SELECT region FROM regional_observation
          WHERE observer_organization_id = vt_current_org() AND revoked_at IS NULL`,
      ),
    )[0];
    return {
      region: relacion ? String(relacion.region) : "",
      filas: filasDe(await t.query(CONSULTA, [k, MESES])),
    };
  });
  return armar({ tipo: "observacion", region }, k, filas);
}

/** La plataforma (6.7): corre dentro de `enPlataforma`, sin inquilino. */
export async function indicadoresDeLaPlataforma(
  tx: Tx,
  env: Record<string, string | undefined> = process.env,
): Promise<TerritorialIndicators> {
  const k = umbralSmallN(env);
  const filas = filasDe(await tx.query(CONSULTA, [k, MESES]));
  return armar({ tipo: "plataforma", region: null }, k, filas);
}
