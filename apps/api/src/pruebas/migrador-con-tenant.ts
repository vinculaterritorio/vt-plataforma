/**
 * La conexión de migrador que usan los fixtures, con el tenant puesto.
 *
 * ─── Por qué hace falta ─────────────────────────────────────────────────────
 * Las pruebas preparan y limpian sus datos con una conexión como `vt_migrator`,
 * que es el dueño de las tablas. Eso funcionaba, y funcionaba por la razón
 * equivocada: en la base de desarrollo `docker-compose.yml` arranca PostgreSQL
 * con `POSTGRES_USER: vt_migrator`, y la imagen oficial hace SUPERUSUARIO a ese
 * usuario. Un superusuario evade RLS, así que los fixtures escribían y leían
 * por encima de la política sin que nadie lo hubiera decidido.
 *
 * ADR-043 dice lo contrario, y lo dice dos veces: «ninguno es superusuario» y
 * «todas las tablas con datos de tenant declaran FORCE ROW LEVEL SECURITY, de
 * modo que la política se aplique incluso a su propietario». Sobre una base
 * construida como manda el ADR —la de la etapa 7— ocho archivos se pusieron en
 * rojo, tres de ellos sólo en su `afterAll` y con todos sus tests en verde.
 *
 * Los síntomas no señalaban a la causa: unos daban «new row violates row-level
 * security policy», pero otros daban `rows[0]` indefinido —un SELECT sin tenant
 * devuelve CERO filas, no un error— y uno daba 404 donde esperaba 409.
 *
 * ─── Qué hace ───────────────────────────────────────────────────────────────
 * Cada consulta corre dentro de una transacción con `vt.organization_id`
 * fijado, que es exactamente lo que hace `db/seed-dev.sql` antes de cada
 * INSERT. Se coge un cliente del pool para la transacción entera: un `set_config`
 * suelto sobre el pool no sirve, porque la siguiente consulta puede salir por
 * otra conexión.
 *
 * El tenant es OBLIGATORIO y no tiene valor por defecto global: un fixture que
 * no dice de qué organización es sus datos es un fixture que no sabe lo que
 * está probando.
 */
import { Pool, type QueryResult, type QueryResultRow } from "pg";

export interface MigradorConTenant {
  /** Consulta con el tenant por defecto de este migrador. */
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
  /** Consulta actuando como OTRA organización, para preparar datos ajenos. */
  comoOrg<T extends QueryResultRow = QueryResultRow>(
    organizationId: string,
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
  /**
   * Consulta SIN tenant, para lo que no lleva datos de tenant: catálogos,
   * `pg_class`, tablas de identidad. Si la tabla tiene RLS, esto devuelve cero
   * filas y no un error, así que úsalo sólo cuando sepas que no la tiene.
   */
  sinTenant<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
  end(): Promise<void>;
}

export function migradorConTenant(
  organizationIdPorDefecto: string,
  connectionString: string = process.env.DATABASE_MIGRATION_URL!,
): MigradorConTenant {
  const pool = new Pool({ connectionString });

  async function enTransaccion<T extends QueryResultRow>(
    org: string | null,
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> {
    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      if (org !== null) {
        await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [org]);
      }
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

  return {
    query: (sql, params) => enTransaccion(organizationIdPorDefecto, sql, params),
    comoOrg: (organizationId, sql, params) => enTransaccion(organizationId, sql, params),
    sinTenant: (sql, params) => enTransaccion(null, sql, params),
    end: () => pool.end(),
  };
}
