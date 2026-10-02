/**
 * Una sentencia de fixture con el inquilino de UNA organización, en su propia
 * transacción, sobre cualquier `Pool` de `pg` (el del migrador o el del runtime).
 *
 * Existe por la 0073 (#254, ADR-076): `membership` tiene FORCE ROW LEVEL
 * SECURITY y se ESCRIBE sólo en la organización de `vt.organization_id`,
 * también para su dueño `vt_migrator`, que no es superusuario. Un fixture que
 * escribe sin inquilino no falla: el INSERT lo rechaza WITH CHECK, pero el
 * UPDATE y el DELETE afectan a CERO filas sin error, y el residuo tumba otra
 * prueba —medido el 29-09-2026: un DELETE de limpieza mudo dejó una membresía
 * que convirtió en 409 el alta de `admin-memberships`—.
 *
 * `set_config(..., true)` y no `false`: con `false` el inquilino se queda en
 * la conexión y la siguiente consulta del pool hereda uno que nadie pidió.
 */
import type { Pool, QueryResult, QueryResultRow } from "pg";

export async function enOrganizacion<T extends QueryResultRow = QueryResultRow>(
  pool: Pool,
  organizationId: string,
  sql: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [organizationId]);
    const resultado = await cliente.query<T>(sql, params);
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

/**
 * Una lectura de fixture con la IDENTIDAD de una persona, en su propia
 * transacción — #263 (0075, ADR-077).
 *
 * Desde la 0075 `membership` tampoco se LEE sin autoridad, ni siquiera como
 * `vt_migrator`. «Las membresías de esta persona» cruzan organizaciones, y la
 * autoridad que las abre es `vt.identity_id`, la misma que fija el API al
 * resolver una sesión. Un SELECT sin ella devuelve cero filas, no un error.
 */
export async function comoIdentidad<T extends QueryResultRow = QueryResultRow>(
  pool: Pool,
  identityId: string,
  sql: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    await cliente.query("SELECT set_config('vt.identity_id', $1, true)", [identityId]);
    const resultado = await cliente.query<T>(sql, params);
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}
