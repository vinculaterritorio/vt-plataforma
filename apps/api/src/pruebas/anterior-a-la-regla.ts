/**
 * Plantar, en un fixture, una fila ANTERIOR a la regla de #333.
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Desde la migración 0085 (decisión interina I-4 del 07-10-2026) la base no
 * deja CREAR:
 *
 *   · una membresía cuyo rol no es el del tipo de su organización
 *     (empresa → representante_empresarial; universidad → gestor_institucional;
 *     operador y estado → gestor_regional);
 *   · una necesidad en una organización que no es una empresa.
 *
 * Pero no corrige ni borra las que ya existían, y existen: medido el 07-10-2026
 * sobre la copia de producción del 01-10, una membresía activa
 * universidad/representante_empresarial, otra estado/gestor_institucional y 8
 * necesidades de universidades y organismos del Estado. El producto tiene que
 * seguir funcionando con ellas —se leen, se editan, se exportan, se revocan— y
 * eso sólo se puede probar con una fila que no encaje.
 *
 * Varias pruebas escritas antes de la regla necesitan justo eso: «una
 * necesidad de la UnACh», «una gestora institucional en una empresa». Aquí
 * tienen la única forma legítima de conseguirlo.
 *
 * ─────────────────────────────────────────────────────────────── QUÉ HACE
 *
 * Abre UNA transacción como dueño de las tablas (`vt_migrator`), apaga los dos
 * disparadores de la 0085, ejecuta el fixture y los vuelve a encender ANTES de
 * confirmar. Nadie más ve los disparadores apagados: el cambio de catálogo no
 * es visible fuera de la transacción hasta el COMMIT, y para entonces ya están
 * encendidos otra vez. Mientras dura, `membership` y `need` quedan bloqueadas
 * para escribir (SHARE ROW EXCLUSIVE); son milisegundos y la suite del API no
 * corre ficheros en paralelo.
 *
 * Si el fixture lanza, todo se deshace, apagado incluido.
 *
 * ──────────────────────────────────────────────────── LO QUE NO ES, Y NO SERÁ
 *
 * No es una forma de saltarse la regla desde la aplicación: `DISABLE TRIGGER`
 * exige ser dueño de la tabla, y el rol con el que corre el API no lo es
 * (`db/tests/rol-y-tipo-de-organizacion.sql`, 333-18). Tampoco es para datos
 * NUEVOS de una prueba: si el fixture puede cumplir la regla —una necesidad en
 * una empresa, el rol que corresponde—, que la cumpla y no pase por aquí.
 */
import type { Pool, PoolClient } from "pg";

const DISPARADORES = [
  ["membership", "membership_rol_corresponde_al_tipo"],
  ["need", "need_la_registra_una_empresa"],
] as const;

/** Lo que recibe el fixture: consultas dentro de la transacción, con o sin inquilino. */
export interface FixtureAnterior {
  /** Consulta tal cual, sin tocar el inquilino. */
  query: PoolClient["query"];
  /**
   * Fija `vt.organization_id` para lo que sigue en la transacción. `membership`
   * y `need` llevan RLS forzada también para su dueño: hay que decir en qué
   * organización se escribe.
   */
  enOrganizacion(organizationId: string): Promise<void>;
}

/**
 * Ejecuta `fixture` con los disparadores de la 0085 apagados, en una
 * transacción del dueño de las tablas que los vuelve a encender antes de
 * confirmar. `pool` tiene que conectarse como `vt_migrator`
 * (`DATABASE_MIGRATION_URL`).
 */
export async function plantarAnteriorALaRegla<T>(
  pool: Pool,
  fixture: (f: FixtureAnterior) => Promise<T>,
): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    for (const [tabla, disparador] of DISPARADORES) {
      await cliente.query(`ALTER TABLE ${tabla} DISABLE TRIGGER ${disparador}`);
    }
    const resultado = await fixture({
      query: cliente.query.bind(cliente) as PoolClient["query"],
      enOrganizacion: async (organizationId: string) => {
        await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [organizationId]);
      },
    });
    for (const [tabla, disparador] of DISPARADORES) {
      await cliente.query(`ALTER TABLE ${tabla} ENABLE TRIGGER ${disparador}`);
    }
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

/** Los tres disparadores de la 0085: los dos de arriba y el del tipo de organización. */
const TODOS_LOS_DE_LA_REGLA = [
  ...DISPARADORES,
  ["organization", "organization_tipo_no_cambia_con_historia"],
] as const;

/**
 * Los disparadores de la 0085 que EXISTEN y están apagados, como
 * `tabla.disparador`. Vacío es lo correcto. Lo llama, al terminar cada fichero
 * de prueba del API, `pruebas/disparadores-encendidos.ts`.
 *
 * No cuenta como apagado uno que no existe: una base sin la 0085 no es una base
 * con la barrera apagada, es una base sin migrar, y eso lo mide el preflight.
 */
export async function disparadoresDeLaReglaApagados(pool: Pool): Promise<string[]> {
  const res = await pool.query<{ donde: string }>(
    `SELECT c.relname || '.' || t.tgname AS donde
       FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE t.tgname = ANY($1::text[]) AND NOT t.tgisinternal AND t.tgenabled <> 'O'
      ORDER BY 1`,
    [TODOS_LOS_DE_LA_REGLA.map(([, d]) => d)],
  );
  return res.rows.map((f) => f.donde);
}

/**
 * ¿Están los TRES instalados y encendidos? Para la prueba que quiera afirmarlo
 * después de usar `plantarAnteriorALaRegla`.
 */
export async function disparadoresDeLaReglaEncendidos(pool: Pool): Promise<boolean> {
  const res = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_trigger
      WHERE tgname = ANY($1::text[]) AND tgenabled = 'O' AND NOT tgisinternal`,
    [TODOS_LOS_DE_LA_REGLA.map(([, d]) => d)],
  );
  return res.rows[0]?.n === TODOS_LOS_DE_LA_REGLA.length;
}
