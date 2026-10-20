/**
 * Que la limpieza de una prueba borró lo que la prueba creó (#404).
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 * Varios `afterAll` limpiaban con `.catch(() => {})`. Un borrado que choca con
 * una clave foránea (la sesión que apunta a la membresía, la bitácora que apunta
 * a la identidad…) lanzaba, el `.catch` se lo tragaba y la fila se quedaba. La
 * suite seguía en verde y la que caía era OTRA: VT-SEC-SDLC-001
 * (`aceptacion/seguridad-datos-archivos-privacidad.test.ts`), que afirma que la
 * base de pruebas sólo tiene corpus C1 y fixtures con marca de corrida. Medido
 * el 19-10: «María Fuentes (Fixture)», «Persona invitada 333», «Gestor No
 * Universitario» y «CORFO Ñuble» quedaban tras cada corrida completa.
 *
 * ─── Qué hace ───────────────────────────────────────────────────────────────
 * Mira, por id exacto, si queda alguna de las personas, identidades u
 * organizaciones que la prueba sembró, y si queda alguna lanza nombrándolas.
 * Se llama al final del `afterAll`, después de borrar: un `afterAll` que lanza
 * pone el fichero en rojo, que es donde está el defecto.
 *
 * `person`, `vt_identity` y `organization` se leen sin inquilino: las dos
 * primeras no tienen RLS y `organization` se lee entera sin él (es como la lee
 * VT-SEC-SDLC-001). Si eso cambiara, esto devolvería cero filas y daría verde de
 * más: por eso `afirmarSinResiduos` exige ver antes una fila del corpus.
 */
import type { Pool, QueryResult, QueryResultRow } from "pg";
import { enOrganizacion } from "./en-organizacion";

/** Lo mínimo que necesitan estas funciones: el `MigradorConTenant` ya lo es; un `Pool`, con `desdePool`. */
export interface Consultor {
  sinTenant<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  comoOrg<T extends QueryResultRow = QueryResultRow>(
    organizationId: string,
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
}

/** Para las suites que limpian con un `Pool` de migrador y `enOrganizacion`. */
export function desdePool(pool: Pool): Consultor {
  return {
    sinTenant: (sql, params) => pool.query(sql, params),
    comoOrg: (org, sql, params) => enOrganizacion(pool, org, sql, params),
  };
}

export interface Sembrados {
  personas?: readonly string[];
  identidades?: readonly string[];
  organizaciones?: readonly string[];
}

const TABLAS = [
  ["personas", "person"],
  ["identidades", "vt_identity"],
  ["organizaciones", "organization"],
] as const;

/** Una fila que tiene que existir siempre: la Universidad Adventista del corpus C1. */
const ORG_DEL_CORPUS = "00000000-0000-4000-8000-000000000001";

export async function afirmarSinResiduos(
  migrador: Pick<Consultor, "sinTenant">,
  quien: string,
  sembrados: Sembrados,
): Promise<void> {
  const visible = await migrador.sinTenant<{ n: number }>(
    `SELECT count(*)::int AS n FROM organization WHERE id = $1`,
    [ORG_DEL_CORPUS],
  );
  if (visible.rows[0]?.n !== 1) {
    throw new Error(
      `${quien}: no se ve la organización del corpus sin inquilino; la comprobación de residuos no mediría nada`,
    );
  }
  const quedan: string[] = [];
  for (const [clave, tabla] of TABLAS) {
    const ids = sembrados[clave] ?? [];
    if (ids.length === 0) continue;
    const r = await migrador.sinTenant<{ id: string }>(
      `SELECT id FROM ${tabla} WHERE id = ANY($1::uuid[])`,
      [ids],
    );
    for (const fila of r.rows) quedan.push(`${tabla} ${fila.id}`);
  }
  if (quedan.length > 0) {
    throw new Error(`${quien}: la limpieza dejó filas sembradas por la prueba: ${quedan.join(", ")}`);
  }
}

/**
 * Borra la bitácora que dejaron unas identidades sembradas como ACTORAS, en
 * cualquier organización. `audit_event` lleva RLS forzada por
 * `organization_id`: un `DELETE … WHERE actor_identity = …` sin inquilino borra
 * CERO filas sin error, y la identidad después no se puede borrar
 * («audit_event_actor_identity_fkey»). Medido el 19-10 con la invitada de #333,
 * cuya bitácora cae en la Universidad Adventista. Se repite con el inquilino de
 * cada organización (`organization` no lleva RLS y se lista entera).
 *
 * La fila con `organization_id` nulo no la ve ningún inquilino: si la hubiera,
 * el borrado de la identidad falla y lo dice, que es lo correcto.
 */
export async function borrarBitacoraDeActores(migrador: Consultor, identidades: readonly string[]): Promise<number> {
  if (identidades.length === 0) return 0;
  const orgs = await migrador.sinTenant<{ id: string }>(`SELECT id FROM organization`);
  let borradas = 0;
  for (const { id } of orgs.rows) {
    const r = await migrador.comoOrg(
      id,
      `DELETE FROM audit_event WHERE organization_id = $1 AND actor_identity = ANY($2::uuid[])`,
      [id, identidades],
    );
    borradas += r.rowCount ?? 0;
  }
  return borradas;
}

/**
 * Retira organizaciones que sembró la prueba, con su bitácora. Va al final del
 * `afterAll`, cuando la suite ya borró lo suyo que cuelga de ellas (necesidades,
 * membresías, sesiones…): si queda algo, el DELETE de la organización falla
 * nombrando la clave foránea, y así se sabe qué falta, en vez de dejar la fila.
 *
 * Varias suites decían «la organización se queda: la bitácora la referencia y
 * no admite DELETE». Es cierto para la APLICACIÓN (`vt_app_runtime` sólo tiene
 * INSERT y SELECT sobre `audit_event`), no para el migrador que limpia los
 * fixtures, que es su dueño; lo que hace falta es el inquilino, porque la tabla
 * lleva RLS forzada (#404).
 */
export async function borrarOrganizacionesSembradas(migrador: Consultor, organizaciones: readonly string[]): Promise<void> {
  for (const org of organizaciones) {
    await migrador.comoOrg(org, `DELETE FROM audit_event WHERE organization_id = $1`, [org]);
    await migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [org]);
  }
}
