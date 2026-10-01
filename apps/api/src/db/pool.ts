/**
 * Pool de PostgreSQL — ADR-042, ADR-043.
 *
 * Dos cosas que no son opcionales y por eso viven aquí y no en cada servicio:
 *
 * 1. **`SET ROLE vt_app_runtime` al abrir cada conexión.** El rol de login puede ser
 *    cualquiera; el rol *efectivo* tiene que ser el que no puede hacer DDL ni evadir
 *    RLS. Sin este SET ROLE, una conexión abierta con un rol privilegiado atravesaría
 *    las políticas sin que nadie se entere.
 * 2. **`withTenantContext` por transacción.** Está en @vt/auth y fija
 *    `vt.organization_id` LOCAL; sin esa llamada las políticas no dejan pasar
 *    ninguna fila. El fallo es seguro, no silencioso.
 *
 * Si no hay DATABASE_URL, no hay pool: la API arranca igual con los almacenes en
 * memoria. Es lo que permite levantar el frontend sin base.
 */
import { Pool, type PoolClient } from "pg";
import type { Tx } from "@vt/auth";

let pool: Pool | null = null;
let intentado = false;

export function hayBaseDeDatos(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function obtenerPool(): Pool | null {
  if (intentado) return pool;
  intentado = true;

  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  const rolRuntime = process.env.DATABASE_RUNTIME_ROLE?.trim() || "vt_app_runtime";

  pool = new Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_MAX) || 10,
    idleTimeoutMillis: Number(process.env.DATABASE_POOL_IDLE_TIMEOUT_MS) || 30_000,
    connectionTimeoutMillis: Number(process.env.DATABASE_CONNECTION_TIMEOUT_MS) || 5_000,
    ...(process.env.PGSSLMODE === "require" || process.env.PGSSLMODE === "verify-full"
      ? { ssl: { rejectUnauthorized: process.env.PGSSLMODE === "verify-full" } }
      : {}),
  });

  pool.on("connect", (cliente) => {
    // Sin await: pg encola esta consulta antes que cualquier otra de la conexión.
    cliente.query(`SET ROLE ${rolRuntime}`).catch(() => {
      // Si el rol no existe, la conexión sirve igual pero sin la red de seguridad.
      // Se avisa una vez, sin volcar la cadena de conexión.
      console.error(
        `[db] No se pudo asumir el rol ${rolRuntime}. Revisa que exista y que el rol de login sea miembro.`,
      );
    });
  });

  return pool;
}

/**
 * Adaptador al contrato `Tx` de @vt/auth.
 *
 * `pg` devuelve un `Result` (`{ rows, rowCount, … }`) y los servicios de dominio
 * esperan que `query` devuelva **las filas**: hacen `Array.isArray(res)` para
 * quedarse con ellas. Pasar el cliente tal cual haría que toda consulta pareciera
 * vacía — un fallo silencioso, no un error. La conversión vive aquí, en el borde,
 * y no en cada servicio.
 */
function comoTx(cliente: PoolClient): Tx {
  return {
    async query(sql: string, params?: unknown[]) {
      const resultado = await cliente.query(sql, params as any[]);
      return resultado.rows;
    },
  };
}

/** Ejecuta `fn` dentro de una transacción, devolviendo la conexión al pool siempre. */
export async function enTransaccion<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const p = obtenerPool();
  if (!p) throw new Error("No hay base de datos configurada");

  const cliente: PoolClient = await p.connect();
  try {
    await cliente.query("BEGIN");
    const resultado = await fn(comoTx(cliente));
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    cliente.release();
  }
}

/** Una sola consulta fuera de transacción explícita. */
export async function consultar<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const p = obtenerPool();
  if (!p) throw new Error("No hay base de datos configurada");
  const resultado = (await p.query(sql, params)) as unknown;
  // Varias sentencias sin parámetros (protocolo simple) devuelven un resultado
  // por sentencia. Manda la ÚLTIMA: las anteriores preparan su contexto (#263,
  // `session.store.ts`, identidad de la sesión en la misma ida y vuelta).
  const ultimo = Array.isArray(resultado) ? resultado[resultado.length - 1] : resultado;
  return ((ultimo as { rows?: T[] } | undefined)?.rows ?? []) as T[];
}

export async function cerrarPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    intentado = false;
  }
}
