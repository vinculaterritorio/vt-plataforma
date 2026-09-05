/**
 * Conexión PostgreSQL real — T-03 (ADR-042, ADR-043).
 *
 * La aplicación se conecta SIEMPRE como `vt_app` (LOGIN NOBYPASSRLS, miembro de
 * `vt_app_runtime` NOLOGIN). Jamás como `vt_migrator`. Las tablas son de
 * vt_migrator y tienen FORCE ROW LEVEL SECURITY: sin `set_config` de tenant no
 * pasa ninguna fila (fallo seguro).
 *
 * Configuración: DATABASE_URL del ENTORNO DEL PROCESO, capturada en el import
 * del módulo. T02-F1: `apps/api/src/main.ts` sobreescribe process.env con el
 * .env raíz DESPUÉS de evaluar los imports; capturar aquí garantiza que el
 * entorno del proceso gana y que este módulo no depende del .env raíz.
 * Default dev (PostgreSQL portable local, auth trust — no es secreto):
 *   postgresql://vt_app@127.0.0.1:55432/vt_dev
 */
import { Pool } from "pg";
import type { Tx } from "./db-context";

const DEFAULT_DEV_DATABASE_URL = "postgresql://vt_app@127.0.0.1:55432/vt_dev";

/** Capturada al evaluar el módulo: el entorno del proceso gana (T02-F1). */
const DATABASE_URL: string = process.env.DATABASE_URL || DEFAULT_DEV_DATABASE_URL;

let pool: Pool | undefined;

/** Pool compartido del proceso (lazy). */
export function getPool(): Pool {
  if (!pool) {
    // connectionTimeoutMillis NO es opcional desde que el middleware consulta
    // este pool en cada peticion con sesion. Sin el, `pg` encola la espera SIN
    // limite: con las 10 conexiones ocupadas, una revision adversarial midio que
    // /session, /admin/* y hasta /needs -que usa OTRO pool y esta sano- dejaban
    // de responder durante 8 s y mas. No es "fallar cerrado": es no contestar
    // nunca, y por eso el try/catch del middleware ni siquiera se ejecutaba.
    //
    // Con el timeout la espera se vuelve excepcion, el catch la recoge y degrada
    // al 403 que el diseno promete. Los dos nombres de variable son los mismos
    // que ya lee apps/api/src/db/pool.ts:38-40 del .env.
    pool = new Pool({
      connectionString: DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX) || 10,
      connectionTimeoutMillis: Number(process.env.DATABASE_CONNECTION_TIMEOUT_MS) || 5_000,
    });
    // Un error de conexion inactiva sin oyente sube como uncaughtException y mata
    // el proceso: la ventana pasaria de intermitente a permanente.
    pool.on("error", () => {});
  }
  return pool;
}

/** Cierra el pool (tests / apagado ordenado). */
export async function closePool(): Promise<void> {
  if (pool) {
    const p = pool;
    pool = undefined;
    await p.end();
  }
}

/**
 * Ejecuta `fn` dentro de UNA transacción real. El Tx entregado cumple el
 * contrato de los servicios de dominio: `query(sql, params)` → array de filas.
 * `set_config(..., true)` de withTenantContext queda local a esta transacción,
 * por lo que el contexto de tenant no se filtra entre conexiones del pool.
 */
export async function withTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const tx: Tx = {
      async query(sql: string, params?: unknown[]): Promise<unknown> {
        const res = await client.query(sql, (params ?? []) as unknown[]);
        return res.rows;
      },
    };
    const out = await fn(tx);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* la conexión pudo morir; release la descarta */
    }
    throw err;
  } finally {
    client.release();
  }
}
