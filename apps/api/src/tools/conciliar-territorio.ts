/**
 * Conciliar el territorio de las necesidades anteriores a #296.
 *
 * Hasta el 01-10-2026 una necesidad guardaba la comuna como TEXTO (`territory`)
 * y `commune_cut` quedaba vacío. Desde #296 el API escribe el código, pero las
 * filas de antes siguen con su texto, y en los indicadores «Chillán» y
 * «Chillan» son dos territorios. Esto las recorre y, donde el texto nombra
 * EXACTAMENTE una comuna del catálogo, les pone el código.
 *
 * ───────────────────────────────────────────────────────────── QUÉ NO HACE
 *
 * No adivina. El texto se compara con el nombre oficial después de quitar
 * tildes, mayúsculas y espacios de más, y nada más: ni prefijos, ni parecidos,
 * ni «San Carlos, Ñuble». Si tras normalizar coincide con dos comunas, es
 * AMBIGUO y no se toca; si con ninguna, NO CASA y no se toca. Las dos se
 * cuentan y se informan, que es lo que pide la issue: «con informe de las que
 * no casan (sin inventar)».
 *
 * Sin `aplicar` no escribe nada: sólo cuenta.
 *
 * ───────────────────────────────────────────────── BAJO QUÉ AUTORIDAD ESCRIBE
 *
 * `need` tiene FORCE ROW LEVEL SECURITY. Aquí no hay superusuario ni rol que la
 * salte: se usa el mismo pool del API (`vt_app_runtime`) y cada organización se
 * recorre en SU transacción bajo `withTenantContext`, igual que una petición.
 * La lista de organizaciones sale de `organization`, que no lleva RLS.
 *
 * Cada necesidad que cambia deja `NeedUpdated` en la bitácora, como cualquier
 * otro guardado de `need`, con `origin: conciliacion-territorio` y el CUT en
 * `code`. Sin actor: no lo hizo una persona, y atribuírselo a una sería falso.
 * El evento y el UPDATE van en la misma transacción.
 *
 * ───────────────────────────────────────────────────────────── QUÉ ESCRIBE
 *
 * `commune_cut` y, con él, `territory` = nombre oficial: es la misma regla que
 * aplica el API cuando recibe un `communeCut` (need.service, «El territorio es
 * una COMUNA»). Lo que se pierde es la grafía —«CHILLAN» pasa a «Chillán»—, que
 * por construcción sólo difería en tildes, mayúsculas o espacios.
 *
 * No toca `updated_at` ni `version`: nadie editó la necesidad, y moverlos
 * reordenaría las bandejas de todas las organizaciones a la vez y daría un 409
 * a quien tuviera la ficha abierta. Sí entran las convertidas y archivadas —el
 * API no deja EDITARLAS, pero esto no cambia su contenido y los indicadores
 * también las cuentan—.
 *
 * ──────────────────────────────────────────────── EL INFORME Y LO PERSONAL
 *
 * De las que CASAN se muestra el texto: por construcción es el nombre de una
 * comuna. De las ambiguas y las que no casan se muestran sólo identificadores
 * de necesidad: `territory` era un campo libre y nada impide que alguien haya
 * escrito ahí una dirección o un nombre. Quien opere puede pedir el texto con
 * `mostrarTexto`, sabiendo lo que pide.
 */
import { randomUUID } from "node:crypto";
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, withTx, type Tx } from "@vt/auth";
import { auditar, ES_UUID } from "../modules/needs/need.service";

export interface ComunaDeCatalogo {
  cut: string;
  nombre: string;
}

/** Minúsculas, sin tildes ni diéresis (la eñe queda en «n»), espacios colapsados. */
export function normalizarTerritorio(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Nombre normalizado → todas las comunas que lo llevan. Más de una = ambiguo. */
export function indiceDeComunas(comunas: readonly ComunaDeCatalogo[]): Map<string, ComunaDeCatalogo[]> {
  const indice = new Map<string, ComunaDeCatalogo[]>();
  for (const comuna of comunas) {
    const clave = normalizarTerritorio(comuna.nombre);
    const lista = indice.get(clave);
    if (lista) lista.push(comuna);
    else indice.set(clave, [comuna]);
  }
  return indice;
}

export type Casamiento =
  | { tipo: "casa"; comuna: ComunaDeCatalogo }
  | { tipo: "ambigua"; cuts: string[] }
  | { tipo: "sin_coincidencia" };

/** El texto frente al catálogo. Exactamente una comuna, o no se casa. */
export function casarTerritorio(texto: string, indice: Map<string, ComunaDeCatalogo[]>): Casamiento {
  const candidatas = indice.get(normalizarTerritorio(texto)) ?? [];
  if (candidatas.length === 1) return { tipo: "casa", comuna: candidatas[0]! };
  if (candidatas.length > 1) return { tipo: "ambigua", cuts: candidatas.map((c) => c.cut).sort() };
  return { tipo: "sin_coincidencia" };
}

export interface OpcionesDeConciliacion {
  /** Sin esto es un ENSAYO: cuenta y no escribe. */
  aplicar?: boolean;
  /** Incluye el texto de las que no casan o son ambiguas. Puede traer datos personales. */
  mostrarTexto?: boolean;
  /** Cuántos ejemplos por grupo como mucho. */
  ejemplos?: number;
  /**
   * Sólo estas organizaciones. Sin esto, todas. Sirve para aplicar por partes
   * y revisar el resultado de una antes de seguir con las demás.
   */
  organizaciones?: readonly string[];
}

export interface EjemploSinCasar {
  needId: string;
  organizationId: string;
  /** Sólo con `mostrarTexto`. */
  texto?: string;
  /** Sólo en las ambiguas: los CUT entre los que no se puede elegir. */
  cuts?: string[];
}

export interface InformeDeConciliacion {
  /** `true` si se escribió; `false` si fue un ensayo. */
  aplicado: boolean;
  organizaciones: number;
  /** Necesidades con `territory` no vacío y `commune_cut` nulo. */
  candidatas: number;
  casan: number;
  ambiguas: number;
  sinCoincidencia: number;
  /** Filas realmente cambiadas. En un ensayo es 0. */
  escritas: number;
  /** Las que casan, por comuna: el texto aquí es, por construcción, un nombre de comuna. */
  porComuna: { cut: string; nombre: string; necesidades: number; grafias: string[] }[];
  ejemplos: { ambiguas: EjemploSinCasar[]; sinCoincidencia: EjemploSinCasar[] };
}

type Fila = Record<string, unknown>;
const filas = (r: unknown): Fila[] => (Array.isArray(r) ? (r as Fila[]) : []);

/** El contexto de una organización para esta herramienta: sin persona detrás. */
function contextoDe(organizationId: string, correlationId: string): RequestContext {
  return {
    requestId: correlationId,
    correlationId,
    // Nadie firma esto: `audit_event.actor_identity` admite NULL y eso es lo cierto.
    identityId: null as unknown as string,
    membershipId: null as unknown as string,
    organizationId,
    role: "",
    scope: [],
  };
}

export async function conciliarTerritorios(
  opciones: OpcionesDeConciliacion = {},
): Promise<InformeDeConciliacion> {
  const aplicar = opciones.aplicar === true;
  const tope = opciones.ejemplos ?? 10;
  const correlationId = randomUUID();
  const soloEstas = opciones.organizaciones ?? null;
  const malFormada = soloEstas?.find((id) => !ES_UUID.test(id));
  if (malFormada !== undefined) throw new Error(`organización no es un uuid: ${malFormada}`);

  // El catálogo y la lista de organizaciones no son de ningún inquilino.
  const { indice, organizaciones } = await withTx(async (tx) => ({
    indice: indiceDeComunas(
      filas(await tx.query(`SELECT cut, nombre FROM comuna`)).map((f) => ({
        cut: String(f.cut),
        nombre: String(f.nombre),
      })),
    ),
    organizaciones: filas(
      await tx.query(
        `SELECT id FROM organization WHERE $1::uuid[] IS NULL OR id = ANY($1::uuid[]) ORDER BY id`,
        [soloEstas],
      ),
    ).map((f) => String(f.id)),
  }));

  const informe: InformeDeConciliacion = {
    aplicado: aplicar,
    organizaciones: organizaciones.length,
    candidatas: 0,
    casan: 0,
    ambiguas: 0,
    sinCoincidencia: 0,
    escritas: 0,
    porComuna: [],
    ejemplos: { ambiguas: [], sinCoincidencia: [] },
  };
  const porComuna = new Map<string, { cut: string; nombre: string; necesidades: number; grafias: Set<string> }>();

  for (const organizationId of organizaciones) {
    const ctx = contextoDe(organizationId, correlationId);
    // Una transacción por organización: o se concilian todas las suyas con su
    // rastro en la bitácora, o ninguna.
    await withTx((tx) =>
      withTenantContext(tx, ctx, async (t: Tx) => {
        const candidatas = filas(
          await t.query(
            `SELECT id, territory FROM need
              WHERE commune_cut IS NULL AND NULLIF(TRIM(territory), '') IS NOT NULL
              ORDER BY id`,
          ),
        );
        for (const fila of candidatas) {
          const needId = String(fila.id);
          const texto = String(fila.territory);
          const resultado = casarTerritorio(texto, indice);
          informe.candidatas += 1;

          if (resultado.tipo === "casa") {
            informe.casan += 1;
            const { cut, nombre } = resultado.comuna;
            const celda = porComuna.get(cut) ?? { cut, nombre, necesidades: 0, grafias: new Set<string>() };
            celda.necesidades += 1;
            celda.grafias.add(texto.trim());
            porComuna.set(cut, celda);

            if (aplicar) {
              // `commune_cut IS NULL` otra vez en el WHERE: si alguien eligió
              // comuna entre la lectura y esto, lo suyo no se pisa.
              const cambiadas = filas(
                await t.query(
                  `UPDATE need SET commune_cut = $2, territory = $3
                    WHERE id = $1 AND commune_cut IS NULL RETURNING id`,
                  [needId, cut, nombre],
                ),
              );
              if (cambiadas.length === 1) {
                informe.escritas += 1;
                await auditar(t, ctx, "NeedUpdated", "need", needId, false, {
                  origin: "conciliacion-territorio",
                  code: cut,
                });
              }
            }
            continue;
          }

          const ejemplo: EjemploSinCasar = {
            needId,
            organizationId,
            ...(opciones.mostrarTexto ? { texto } : {}),
          };
          if (resultado.tipo === "ambigua") {
            informe.ambiguas += 1;
            if (informe.ejemplos.ambiguas.length < tope) {
              informe.ejemplos.ambiguas.push({ ...ejemplo, cuts: resultado.cuts });
            }
          } else {
            informe.sinCoincidencia += 1;
            if (informe.ejemplos.sinCoincidencia.length < tope) {
              informe.ejemplos.sinCoincidencia.push(ejemplo);
            }
          }
        }
      }),
    );
  }

  informe.porComuna = [...porComuna.values()]
    .map((c) => ({ ...c, grafias: [...c.grafias].sort() }))
    .sort((a, b) => b.necesidades - a.necesidades || a.cut.localeCompare(b.cut));
  return informe;
}

const lineaSinCasar = (e: EjemploSinCasar): string =>
  `    necesidad ${e.needId} · organización ${e.organizationId}` +
  (e.cuts ? ` · entre ${e.cuts.join(", ")}` : "") +
  (e.texto !== undefined ? ` · «${e.texto}»` : "");

/**
 * El informe, en texto, para quien opera.
 *
 * Vive aquí y no en el `.cli.ts` porque tiene una regla que se puede romper:
 * **las que no se conciliaron se listan TODAS, o se dice cuántas faltan**. La
 * issue pide «informe de las que no casan», y hasta el 02-10-2026 la salida
 * decía «(ejemplos)» y cortaba en diez sin avisar: con las 12 que no casan en
 * producción, dos necesidades no aparecían en ninguna parte y nadie iba a
 * elegirles comuna. Una lista cortada en silencio se lee como lista completa.
 *
 * Y dice qué hacer con ellas: conservan su texto, y la comuna la elige una
 * persona de su organización en la ficha. No se adivina.
 */
export function redactarInforme(informe: InformeDeConciliacion): string {
  const salida = [
    `organizaciones recorridas: ${informe.organizaciones}`,
    `necesidades con territorio en texto y sin comuna: ${informe.candidatas}`,
    `  casan con exactamente una comuna: ${informe.casan}`,
    `  ambiguas (no se tocan):           ${informe.ambiguas}`,
    `  sin coincidencia (no se tocan):   ${informe.sinCoincidencia}`,
    informe.aplicado ? `escritas: ${informe.escritas}` : "escritas: 0 (ensayo)",
  ];
  if (informe.porComuna.length > 0) {
    salida.push("casan, por comuna:");
    for (const c of informe.porComuna) {
      salida.push(
        `    ${c.cut} ${c.nombre}: ${c.necesidades} — escrito como ${c.grafias.map((g) => `«${g}»`).join(", ")}`,
      );
    }
  }
  const grupo = (rotulo: string, total: number, listadas: EjemploSinCasar[]) => {
    if (total === 0) return;
    salida.push(`${rotulo} (${listadas.length} de ${total}):`, ...listadas.map(lineaSinCasar));
    if (listadas.length < total) {
      salida.push(
        `    … y ${total - listadas.length} más que NO están en esta lista: repite con --ejemplos=${total}`,
      );
    }
  };
  grupo("ambiguas", informe.ambiguas, informe.ejemplos.ambiguas);
  grupo("sin coincidencia", informe.sinCoincidencia, informe.ejemplos.sinCoincidencia);
  if (informe.ambiguas + informe.sinCoincidencia > 0) {
    salida.push(
      "Las que no se conciliaron conservan su texto. Alguien de su organización tiene que abrir la",
      "necesidad y elegir la comuna de la lista; en el listado se filtran con ?territorio=texto.",
    );
  }
  return salida.join("\n");
}
