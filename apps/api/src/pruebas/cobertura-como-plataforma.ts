/**
 * Sembrar y limpiar `organization_cobertura` en un fixture — #391 (I-32,
 * migración 0115).
 *
 * ─── POR QUÉ HACE FALTA ─────────────────────────────────────────────────────
 * Desde la 0115 la cobertura la declara y la retira sólo el alcance de
 * plataforma (`vt_alcance_de_plataforma()`). La tabla lleva FORCE ROW LEVEL
 * SECURITY (ADR-043), así que la política alcanza también a su propietario, que
 * es como se conectan los fixtures: con el inquilino puesto, como antes, un
 * INSERT falla y un DELETE borra CERO filas sin error —una limpieza que no
 * limpia y deja residuos para la prueba siguiente—.
 *
 * ─── QUÉ HACE ───────────────────────────────────────────────────────────────
 * Abre UNA transacción en la conexión del migrador y, dentro de ella, da de
 * alta una persona, su identidad y su fila de `platform_admin` propias de este
 * ayudante; declara el alcance de plataforma con esa identidad, ejecuta `fn`,
 * y retira las tres filas antes del COMMIT. Para cualquier otra conexión esa
 * administración no existió nunca: no es visible fuera de la transacción, y no
 * toca las filas de `platform_admin` que otra suite haya sentado
 * (`aislarPlatformAdmin`), ni necesita su candado.
 *
 * La autoridad sigue siendo la de la base: si la política dejara de mirar
 * `platform_admin`, o el alcance se volviera un interruptor, esto seguiría
 * funcionando, y quien lo mide es la suite SQL
 * `db/tests/la-comuna-y-la-cobertura-las-escribe-la-plataforma.sql`, no esto.
 */
import type { Pool, PoolClient } from "pg";

const PERSONA = "c0b39100-0000-4000-8000-0000000000a1";
const IDENTIDAD = "c0b39100-0000-4000-8000-0000000000a2";

export async function coberturaComoPlataforma<T>(
  migrador: Pool,
  fn: (c: PoolClient) => Promise<T>,
): Promise<T> {
  const c = await migrador.connect();
  try {
    await c.query("BEGIN");
    await c.query(`INSERT INTO person (id, full_name) VALUES ($1, 'Fixture de cobertura (#391)')`, [PERSONA]);
    await c.query(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [IDENTIDAD, PERSONA]);
    await c.query(`INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`, [IDENTIDAD]);
    await c.query(
      "SELECT set_config('vt.alcance', 'plataforma', true), set_config('vt.identity_id', $1, true)",
      [IDENTIDAD],
    );
    const resultado = await fn(c);
    await c.query("SELECT set_config('vt.alcance', '', true), set_config('vt.identity_id', '', true)");
    await c.query(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [IDENTIDAD]);
    await c.query(`DELETE FROM vt_identity WHERE id = $1`, [IDENTIDAD]);
    await c.query(`DELETE FROM person WHERE id = $1`, [PERSONA]);
    await c.query("COMMIT");
    return resultado;
  } catch (error) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    c.release();
  }
}
