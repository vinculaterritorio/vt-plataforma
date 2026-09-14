/**
 * Conexión PostgreSQL real — T-03 (ADR-042, ADR-043).
 *
 * La aplicación se conecta SIEMPRE como `vt_app` (LOGIN NOBYPASSRLS, miembro de
 * `vt_app_runtime` NOLOGIN). Jamás como `vt_migrator`. Las tablas son de
 * vt_migrator y tienen FORCE ROW LEVEL SECURITY: sin `set_config` de tenant no
 * pasa ninguna fila (fallo seguro).
 *
 * Configuración: DATABASE_URL del ENTORNO DEL PROCESO, capturada en el import
 * del módulo. `apps/api/src/main.ts` rellena process.env con el .env de la raíz
 * DESPUÉS de evaluar los imports, así que aquí ya no llega: este módulo no
 * depende del .env raíz.
 * Default dev (PostgreSQL portable local, auth trust — no es secreto):
 *   postgresql://vt_app@127.0.0.1:55432/vt_dev
 *
 * ─── OJO: DESDE EL 07-09-2026 ESO PUEDE PARTIR LA CONFIGURACIÓN EN DOS ───────
 *
 * El relleno de main.ts cambió de «sólo si la clave no existe» a «si el valor es
 * vacío» (`!process.env[key]`). Con `DATABASE_URL=` presente y vacía en el
 * entorno, pasa esto y no hay quien lo avise:
 *
 *   · este módulo captura al importarse, ve `""`, y se queda con el DEFAULT de
 *     desarrollo (127.0.0.1:55432/vt_dev);
 *   · `apps/api/src/db/pool.ts` la lee TARDE, dentro de `obtenerPool()`, cuando
 *     main.ts ya la rellenó desde el .env raíz — y se conecta a ESA otra base.
 *
 * Dos pools del mismo proceso contra dos bases distintas: la sesión en una, las
 * necesidades en la otra. Antes del cambio la misma situación daba `""` a los
 * dos y `obtenerPool()` devolvía null, que es ruidoso y se ve enseguida.
 *
 * No se arregla aquí porque capturar tarde rompe lo que este módulo garantiza.
 * Se arregla no dejando variables vacías en el entorno. Nada lo mide: ninguna
 * prueba cubre `bootstrap()`.
 */
import { Pool } from "pg";
import type { Tx } from "./db-context";

const DEFAULT_DEV_DATABASE_URL = "postgresql://vt_app@127.0.0.1:55432/vt_dev";

/** Capturada al evaluar el módulo, antes de que main.ts lea el .env raíz. */
const DATABASE_URL: string = process.env.DATABASE_URL || DEFAULT_DEV_DATABASE_URL;

let pool: Pool | undefined;

/** Pool compartido del proceso (lazy). */
export function getPool(): Pool {
  if (!pool) {
    /*
     * En produccion no se inventa la base. El valor por defecto de arriba es un
     * localhost, y un localhost horneado en el codigo es la forma silenciosa de
     * que un despliegue mal configurado parezca configurado: arranca, sirve la
     * portada, y solo se cae cuando alguien intenta usar el producto. Se
     * comprueba aqui y no al evaluar el modulo porque el modulo se evalua antes
     * de que main.ts cargue el .env raiz -eso es lo que explica la cabecera-, y
     * porque asi no revienta a quien solo importa un tipo de este archivo.
     */
    if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL?.trim()) {
      throw new Error(
        "DATABASE_URL no esta definida. Sin ella este pool se conectaria a " +
          `${DEFAULT_DEV_DATABASE_URL}, que es la base de desarrollo de otra maquina. ` +
          "Defínela en el entorno del despliegue.",
      );
    }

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

    // `SET ROLE` al abrir cada conexion, igual que apps/api/src/db/pool.ts.
    //
    // Este pool no lo hacia, y SIETE controladores lo usan: contexto, auditoria,
    // documentos, indicadores, organizaciones, membresias de administracion y
    // administracion de plataforma. Lo que faltaba no era RLS —las tablas son de
    // vt_migrator con FORCE ROW LEVEL SECURITY, y vt_app no es superusuario ni
    // tiene BYPASSRLS, asi que las politicas se evaluaban igual— sino la SEGUNDA
    // barrera: el dia que alguien conceda a vt_app un privilegio de mas, esas
    // siete rutas se quedaban sin la red que las otras nueve si tenian. El
    // documento de estado lo llevaba abierto como punto 8 desde el 31-08.
    //
    // Sin await: pg encola esta consulta antes que cualquier otra de la conexion.
    const rolRuntime = process.env.DATABASE_RUNTIME_ROLE?.trim() || "vt_app_runtime";
    pool.on("connect", (cliente) => {
      cliente.query(`SET ROLE ${rolRuntime}`).catch(() => {
        // Si el rol no existe, la conexion sirve igual pero sin la red. Se avisa
        // sin volcar la cadena de conexion, que lleva credenciales.
        console.error(
          `[auth/db] No se pudo asumir el rol ${rolRuntime}. ` +
            `Revisa que exista y que el rol de login sea miembro.`,
        );
      });
    });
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
