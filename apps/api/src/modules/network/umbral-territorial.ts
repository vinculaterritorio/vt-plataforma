/**
 * El umbral small-N del FILTRO TERRITORIAL del directorio — #281 (P-16).
 *
 * ══════════════════════════════════════════════════════════════════════════
 * DECISIÓN DEL DUEÑO del 06-10-2026, #281 (opción A; consta en la issue y en
 * `gobernanza/DECISIONES_DUENO_2026-10-06.md`): «k = 5 también en el directorio
 * filtrado por región; no se devuelve la lista ni `X-Total-Count` cuando el
 * filtro deja menos de 5». Nació como interina del supervisor el 02-10-2026 y
 * el dueño la ratificó sin cambios. Ya no es reversible por omisión: apagar
 * `FILTRO_TERRITORIAL_CON_UMBRAL` es deshacer una decisión del dueño y
 * necesita otra suya.
 * ══════════════════════════════════════════════════════════════════════════
 *
 * ───────────────────────────────────────────────────────────── QUÉ CIERRA
 *
 * `/network.byRegion` calla el número de una región con menos de k
 * organizaciones (#265). `GET /organizations?region=XX` lo entregaba igual, en
 * `X-Total-Count` y en las filas —que se cuentan aunque se quite la cabecera—,
 * y `?comuna=` lo hacía a un grano más fino (dictamen de analítica del
 * 01-10-2026). La supresión de `byRegion` se deshacía con una petición.
 *
 * ──────────────────────────────────────────────────────────────── LA REGLA
 *
 * Un recorte territorial se sirve sólo si su celda es PUBLICABLE:
 *
 *   · región R: `byRegion` publica R —no está bajo k NI escondida como
 *     complemento; es la misma cuenta, no una copia— y además el recorte del
 *     propio filtro (domicilio, o domicilio y cobertura: ADR-075) reúne k o más;
 *   · comuna C: su región es publicable, y C sigue publicada tras aplicar
 *     `suprimirConComplemento` a las comunas de esa región. Sin el complemento,
 *     región (publicada) menos comunas publicadas revelaría la única escondida.
 *
 * Lo que NO es publicable no entrega filas ni total, y CERO se contesta igual
 * que «menos de k»: distinguirlos ya es un conteo. El `k` es el de
 * `common/small-n.ts`; aquí no se escribe ningún 5.
 *
 * ───────────────────────────────────────────── LO QUE ESTO NO CIERRA (ESCRITO)
 *
 * `GET /organizations` sin filtro sigue listando todas, y `GET
 * /organizations/:id` entrega la región y la comuna de cada una: quien recorra
 * el directorio entero y pida ficha por ficha reconstruye cualquier conteo. Eso
 * era la opción C de #281 (¿es la ubicación de una organización un dato del
 * directorio?): el dueño eligió la A y la C no se construye.
 *
 * ──────────────────────────────── EL TOTAL ANCLA LO PUBLICA byRegion (#395)
 *
 * La región sólo sirve recortes si su celda está publicada en `/network`
 * (`regionPublicadaEnLaRed` es condición del predicado), así que el total de la
 * región S es público siempre que el oráculo de comunas pueda decir «callada».
 * La resta `S − Σ comunas servidas` da la suma escondida —aceptado por diseño:
 * «la resta sólo da la suma, y esa suma alcanza k»—, y con S y n conocidas las
 * celdas escondidas quedan acotadas (S = n·(k−1) las revela exactas) para
 * quien sepa qué comunas son celdas, que es lo que el directorio abierto ya
 * permite. Por qué no se cambia la semántica aquí: inventario #395 §2.
 */
import type { Tx } from "@vt/auth";
import { suprimirConComplemento } from "../../common/small-n";
import type { AlcanceTerritorial } from "../../territorio/alcance";
import { regionPublicadaEnLaRed } from "./network.service";

/**
 * Decisión del dueño del 06-10-2026, #281 (interina desde el 02-10): el filtro
 * territorial del directorio aplica el umbral small-N. `false` lo apagaría
 * entero, y eso es deshacer una decisión del dueño: necesita otra suya. No es
 * configuración de entorno a propósito, para que apagar una protección de
 * datos pase por revisión y no por una variable.
 */
export const FILTRO_TERRITORIAL_CON_UMBRAL = true;

const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : []);

/**
 * El predicado «la organización `o` cuenta en la celda», igual que el del
 * listado: domicilio, o domicilio y cobertura declarada (ADR-075, decisión 4).
 * `celda` es una expresión SQL fija escrita aquí, nunca un valor del cliente.
 */
const enLaCelda = (alcance: AlcanceTerritorial, grano: "region" | "comuna", celda: string): string => {
  const de = (columna: string) => (grano === "region" ? `left(${columna}, 2)` : columna);
  const porDomicilio = `${de("o.comuna_cut")} = ${celda}`;
  if (alcance === "solo_domicilio") return porDomicilio;
  return `(${porDomicilio} OR EXISTS (
             SELECT 1 FROM organization_cobertura_comuna oc
              WHERE oc.organization_id = o.id AND ${de("oc.comuna_cut")} = ${celda}))`;
};

export interface RecorteTerritorial {
  /** Código de región de dos dígitos, ya validado contra el catálogo. */
  region: string | null;
  /** CUT de cinco dígitos, ya validado contra el catálogo. */
  comuna: string | null;
}

/**
 * ¿Se puede servir este recorte del directorio?
 *
 * Con la bandera apagada, o sin filtro territorial, siempre sí.
 */
export async function recortePublicable(
  t: Tx,
  recorte: RecorteTerritorial,
  alcance: AlcanceTerritorial,
  k: number,
): Promise<boolean> {
  if (!FILTRO_TERRITORIAL_CON_UMBRAL) return true;
  if (recorte.region === null && recorte.comuna === null) return true;

  // La región de la celda: la pedida, o la de la comuna. Si llegan las dos y no
  // coinciden, el recorte es vacío y no se publica (tampoco como «cero»).
  const region = recorte.comuna ? recorte.comuna.slice(0, 2) : recorte.region!;
  if (recorte.region !== null && recorte.region !== region) return false;

  if (!(await regionPublicadaEnLaRed(t, region, k))) return false;
  const enRegion = Number(
    filas<{ n: number }>(
      await t.query(
        `SELECT count(*)::int AS n FROM organization o WHERE ${enLaCelda(alcance, "region", "$1")}`,
        [region],
      ),
    )[0]?.n ?? 0,
  );
  if (enRegion < k) return false;
  if (recorte.comuna === null) return true;

  // Las comunas de la región con al menos una organización, en orden de código
  // para que el desempate del complemento sea determinista.
  const comunas = filas<{ cut: string; total: number }>(
    await t.query(
      `SELECT c.cut, count(*)::int AS total
         FROM comuna c
         JOIN organization o ON ${enLaCelda(alcance, "comuna", "c.cut")}
        WHERE c.region_codigo = $1
        GROUP BY c.cut
        ORDER BY c.cut`,
      [region],
    ),
  ).map((f) => ({ cut: f.cut, total: Number(f.total) }));
  return suprimirConComplemento(comunas, k).some((c) => c.cut === recorte.comuna && c.total !== null);
}
