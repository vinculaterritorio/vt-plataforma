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
import { plantarAnteriorALaRegla } from "./anterior-a-la-regla";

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
  /**
   * Escribe en `membership` en TODAS las organizaciones de las filas que
   * elige `where` (sobre `membership`, con `$1`, `$2`… de `params`).
   *
   * Existe por la 0073 (#254): `membership` se ESCRIBE sólo en la
   * organización del contexto, también para su dueño (y desde la 0075, #263,
   * tampoco se lee sin una autoridad). Una
   * limpieza que abarca varias organizaciones —«las membresías de esta
   * persona»— hecha con `sinTenant` o con un solo tenant borra o actualiza
   * CERO filas de las demás sin error, y deja residuos que tumban otra prueba.
   * Aquí se leen las organizaciones afectadas y se repite la sentencia una vez
   * por cada una, con su tenant.
   *
   * `accion` es la sentencia completa y debe filtrar por `organization_id =
   * vt_current_org()` o por el mismo `where`: el tenant la acota igual, pero
   * decirlo en el SQL deja claro qué se toca.
   */
  enCadaOrganizacionDe(where: string, params: unknown[], accion: string): Promise<number>;
  /**
   * Lee con el inquilino de CADA organización y junta las filas. Para los
   * fixtures que buscan algo «en cualquier otra organización»: desde la 0075
   * (#263) `membership` no se lee sin una autoridad, y la del inquilino es la
   * única que un fixture tiene para organizaciones que no son la suya. El
   * orden de las filas es el de las organizaciones: ordena tú si importa.
   */
  leerEnCadaOrganizacion<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<T[]>;
  /**
   * Consulta con la IDENTIDAD de una persona (`vt.identity_id`) y sin
   * inquilino: la autoridad que abre «las membresías de esta persona» en todas
   * sus organizaciones desde la 0075 (#263, ADR-077).
   */
  comoIdentidad<T extends QueryResultRow = QueryResultRow>(
    identityId: string,
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
  /**
   * Consulta con el inquilino de `organizationId` Y la identidad de la sesión
   * (`vt.identity_id`) de `identityId`. Para lo que la base firma con la
   * identidad de quien lo hace: desde la 0111 (#314 g2) dar de alta una
   * postulación exige `registered_by = vt_current_identity()` y seleccionarla
   * `selected_by = vt_current_identity()`.
   */
  comoOrgEIdentidad<T extends QueryResultRow = QueryResultRow>(
    organizationId: string,
    identityId: string,
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
  /**
   * Planta UNA fila ANTERIOR a la regla de #333 (migración 0085): una
   * necesidad en una organización que no es empresa, o una membresía con un
   * rol que no es el del tipo de su organización. La base ya no deja crearlas,
   * pero existen en producción y no se corrigen solas, así que el producto
   * tiene que seguir funcionando con ellas.
   *
   * Va con el inquilino de `organizationId` y con los dos disparadores de la
   * 0085 apagados sólo dentro de esa transacción (ver
   * `pruebas/anterior-a-la-regla.ts`, que explica por qué es seguro y por qué
   * la aplicación no puede hacer lo mismo).
   *
   * NO es para datos nuevos de una prueba: si el fixture puede cumplir la
   * regla, que use `query` o `comoOrg`.
   */
  anteriorALaRegla<T extends QueryResultRow = QueryResultRow>(
    organizationId: string,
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
    identidad: string | null = null,
  ): Promise<QueryResult<T>> {
    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      if (org !== null) {
        await cliente.query("SELECT set_config('vt.organization_id', $1, true)", [org]);
      }
      if (identidad !== null) {
        await cliente.query("SELECT set_config('vt.identity_id', $1, true)", [identidad]);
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
    enCadaOrganizacionDe: async (where, params, accion) => {
      /*
       * #263 (0075): hasta la 0074 esto buscaba las organizaciones afectadas
       * con un `SELECT DISTINCT organization_id FROM membership` SIN
       * inquilino. Desde la 0075 esa lectura devuelve cero filas, y la
       * limpieza no hacía nada sin error —el mismo fallo mudo que esta
       * función existe para evitar—. Se pregunta a cada organización, con su
       * inquilino, si tiene filas que cumplan `where`.
       */
      const todas = await enTransaccion<{ id: string }>(null, `SELECT id FROM organization`, []);
      let filas = 0;
      for (const { id } of todas.rows) {
        const hay = await enTransaccion(
          id,
          `SELECT 1 FROM membership WHERE organization_id = vt_current_org() AND (${where}) LIMIT 1`,
          params,
        );
        if ((hay.rowCount ?? 0) === 0) continue;
        const r = await enTransaccion(id, accion, params);
        filas += r.rowCount ?? 0;
      }
      return filas;
    },
    leerEnCadaOrganizacion: async <T extends QueryResultRow>(sql: string, params?: unknown[]) => {
      const todas = await enTransaccion<{ id: string }>(null, `SELECT id FROM organization`, []);
      const filas: T[] = [];
      for (const { id } of todas.rows) {
        filas.push(...(await enTransaccion<T>(id, sql, params)).rows);
      }
      return filas;
    },
    comoIdentidad: (identityId, sql, params) => enTransaccion(null, sql, params, identityId),
    comoOrgEIdentidad: (organizationId, identityId, sql, params) =>
      enTransaccion(organizationId, sql, params, identityId),
    anteriorALaRegla: <T extends QueryResultRow>(organizationId: string, sql: string, params?: unknown[]) =>
      plantarAnteriorALaRegla(pool, async (f) => {
        await f.enOrganizacion(organizationId);
        return (await f.query(sql, params as unknown[])) as unknown as QueryResult<T>;
      }),
    end: () => pool.end(),
  };
}
