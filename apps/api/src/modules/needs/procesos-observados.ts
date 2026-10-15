/**
 * Los procesos que CUENTA el gobierno regional — #331, interinas I-10 e I-34;
 * migración 0116, sobre la relación de la 0112 (#355, I-29).
 *
 * Vive en el módulo de necesidades, junto a `lectura-de-la-region.ts`, porque
 * ése es el único sitio que declara el alcance `observacion` (ADR-001: un
 * módulo no importa el interior de otro).
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE ENTREGA
 *
 * De cada desafío PUBLICADO o CERRADO de una empresa de la región que observa,
 * enviado a matching y que llegó a invitación (I-10): título, estado, región,
 * fecha de publicación (`sent_to_matching_at`) y de cierre, y cuántas
 * invitaciones hay en cada estado, con small-N. NADA de candidatos (I-10: las
 * alternativas que evalúa una institución son suyas, `0014_matching.sql:172`),
 * ni nombres de organizaciones o capacidades, ni textos (objetivo, alcance,
 * motivo de cierre, mensajes, notas), ni personas, ni documentos, ni historia,
 * ni exportación.
 *
 * ──────────────────────────────────────────────────────── DOS LLAVES (y k)
 *
 *   1. El API: la ruta exige `regional.observe` (organismo del Estado con el rol
 *      de su tipo, en el guard) y aquí, además, la relación de observación
 *      VIGENTE (`esGobiernoRegional`, que la lee en la base). Sólo entonces
 *      `conLecturaDeLaRegion` declara `vt.alcance = 'observacion'`.
 *   2. La base: `vt_procesos_que_observa(k)` comprueba por su cuenta tipo,
 *      relación, región, estado e invitación, NO ABRE FILAS (ninguna política
 *      nueva: el gobierno regional sigue leyendo 0 filas de `challenge`,
 *      `match_candidate` y `collaboration_invitation`) y devuelve los recuentos
 *      YA SUPRIMIDOS: cada celda con n < k es NULL y el total sólo sale si
 *      ninguna celda está suprimida (R-1 del CONTRA: con el total y la cota
 *      k−1 de cada escondida, se reconstruían).
 *
 * k: se pasa `umbralSmallN(process.env)` (`common/small-n.ts`, la única fuente
 * de k del API). La base conserva el SUELO de 5 (P-16) como segunda llave: un
 * k menor no la desactiva. Que ese literal de la migración sea `K_SMALL_N` lo
 * fija un trinquete (`gobierno-regional-cuenta-sus-procesos-http.test.ts`, el primer caso).
 *
 * Aquí NO se vuelve a suprimir: los NULL de la base se entregan como `null`
 * («existe y no se dice cuánto»), nunca como 0. Rellenar un NULL con 0 sería
 * publicar un número que la base se negó a dar.
 */
import type { RequestContext, RegionalObservedProcess } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { esGobiernoRegional } from "../../common/actor";
import { MENSAJE_NO_OBSERVA } from "../../common/quien-observa";
import { MENSAJE_ID_INEXISTENTE } from "../../common/uuid";
import { umbralSmallN } from "../../common/small-n";
import { conLecturaDeLaRegion } from "./lectura-de-la-region";

type Fila = Record<string, unknown>;
const filasDe = (r: unknown): Fila[] =>
  Array.isArray(r) ? (r as Fila[]) : (((r as { rows?: Fila[] } | null)?.rows ?? []) as Fila[]);

/**
 * El 404 de un desafío que no está entre los que se cuentan: el MISMO texto que
 * el de un id inexistente o malformado (`IdDeRuta`), para que no se distinga
 * «no existe» de «no lo ves».
 */
export const MENSAJE_NO_EXISTE = MENSAJE_ID_INEXISTENTE;

const fecha = (v: unknown): string | null =>
  v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();

/** Un recuento de la base: número o `null` (suprimido). Nunca 0 por un NULL. */
const celda = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export function comoProcesoObservado(f: Fila): RegionalObservedProcess {
  return {
    challengeId: String(f.challenge_id),
    title: String(f.title),
    status: f.status === "closed" ? "closed" : "published",
    region: f.region === null || f.region === undefined ? null : String(f.region),
    publishedAt: fecha(f.published_at),
    closedAt: fecha(f.closed_at),
    invitations: {
      enviada: celda(f.invitaciones_enviadas),
      aceptada: celda(f.invitaciones_aceptadas),
      rechazada: celda(f.invitaciones_rechazadas),
      expirada: celda(f.invitaciones_expiradas),
      total: celda(f.invitaciones_total),
    },
  };
}

/**
 * Exige que la sesión sea del gobierno regional con relación VIGENTE. El guard
 * ya exigió tipo y rol; la relación vive en la base y se mira aquí. CORFO, una
 * relación revocada o un organismo sin relación: 403 con la misma frase.
 */
async function exigirQueObserva(tx: Tx, ctx: RequestContext): Promise<void> {
  if (!(await esGobiernoRegional(tx, ctx))) {
    throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_NO_OBSERVA);
  }
}

const CONSULTA = `SELECT challenge_id, title, status, region, published_at, closed_at,
                         invitaciones_enviadas, invitaciones_aceptadas, invitaciones_rechazadas,
                         invitaciones_expiradas, invitaciones_total
                    FROM vt_procesos_que_observa($1)`;

/** Los procesos de la región observada, del más reciente al más antiguo. */
export async function listarProcesosObservados(
  tx: Tx,
  ctx: RequestContext,
  env: Record<string, string | undefined> = process.env,
): Promise<RegionalObservedProcess[]> {
  await exigirQueObserva(tx, ctx);
  const k = umbralSmallN(env);
  const filas = await conLecturaDeLaRegion(tx, ctx, async (t) =>
    filasDe(await t.query(`${CONSULTA} ORDER BY published_at DESC, challenge_id`, [k])),
  );
  return filas.map(comoProcesoObservado);
}

/** Uno: 404 indistinguible si no está entre los que se cuentan (ajeno, otra región, sin invitación…). */
export async function obtenerProcesoObservado(
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<RegionalObservedProcess> {
  await exigirQueObserva(tx, ctx);
  const k = umbralSmallN(env);
  const filas = await conLecturaDeLaRegion(tx, ctx, async (t) =>
    filasDe(await t.query(`${CONSULTA} WHERE challenge_id = $2`, [k, challengeId])),
  );
  if (filas.length === 0) throw new DomainError(ErrorCodes.NOT_FOUND, MENSAJE_NO_EXISTE);
  return comoProcesoObservado(filas[0]!);
}
