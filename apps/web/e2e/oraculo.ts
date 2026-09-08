/**
 * La base como oráculo externo de las pruebas de navegador.
 *
 * Preguntarle al API si el API guardó lo que dijo que guardaba es un oráculo
 * circular: si el API miente, miente en las dos respuestas y el test sale
 * verde. Aquí se pregunta a PostgreSQL directamente, y como `postgres` —el
 * superusuario— a propósito: un oráculo mira la verdad entera, RLS incluida.
 * Con `vt_app_runtime` una tabla de tenant devuelve CERO FILAS sin error, que
 * es exactamente el síntoma que se lee como «el producto no guardó nada».
 *
 * La base es la del par de servidores compartidos que levanta
 * `playwright.config.ts` (3000 y 3001 contra `vt_dev`), no la de aislamiento de
 * ningún frente: si se mira otra, se mide la equivocada. Los dos nombres se
 * pueden sobreescribir por entorno para el día que CI use otro contenedor.
 *
 * Nace como archivo aparte porque `m06-convenios.spec.ts` y `m12-ia.spec.ts`
 * llevan cada uno su propia copia de esta función y una tercera copia no era
 * defendible. Los dos pueden migrar aquí cuando alguien los toque; hoy son de
 * otros frentes y moverlos desde éste sólo produciría un choque.
 */
import { execFileSync } from "node:child_process";

const CONTENEDOR = process.env.VT_PG_CONTENEDOR ?? "vt_postgres";
const BASE = process.env.VT_PG_BASE ?? "vt_dev";

/**
 * Cómo se llega a psql, y por qué es configurable.
 *
 * En esta máquina PostgreSQL vive en un contenedor con nombre y se entra con
 * `docker exec`. En CI **no**: el motor es un `services:` del job y no hay
 * ningún contenedor al que entrar por ese nombre, así que el camino por defecto
 * falla —y con él los dos specs que usan este oráculo—. Como CI no ha corrido
 * nunca, eso no se habría visto hasta el primer empujón.
 *
 * `VT_PSQL` es la misma convención que `PSQL_BIN` en
 * `scripts/verificacion-autoritativa.sh`: la orden completa hasta el binario,
 * con sus argumentos de conexión. En CI se pasa la URL del superusuario, que es
 * lo que un oráculo necesita —mira la verdad entera, RLS incluida—.
 *
 *     VT_PSQL="psql postgresql://postgres:...@127.0.0.1:5432/vt_ci"
 */
const COMANDO = process.env.VT_PSQL?.trim();

function invocacion(): { binario: string; previos: string[] } {
  if (COMANDO) {
    const [binario, ...previos] = COMANDO.split(/\s+/);
    return { binario: binario!, previos };
  }
  return {
    binario: "docker",
    previos: ["exec", CONTENEDOR, "psql", "-U", "postgres", "-d", BASE],
  };
}

export interface Respuesta {
  ok: boolean;
  /** Última línea no vacía de la salida; con error, el texto del error. */
  ultima: string;
  /** Todas las líneas no vacías, en orden. */
  lineas: string[];
  todo: string;
}

/**
 * Una consulta contra la base real. `rol` sirve para preguntar como pregunta
 * la aplicación —`vt_app_runtime`, sometido a RLS y a los GRANT—, que es la
 * otra mitad de un control probado por los dos lados; sin `rol` pregunta el
 * superusuario.
 */
export function consultar(
  sql: string,
  opciones: { rol?: string; org?: string } = {},
): Respuesta {
  const partes: string[] = [];
  if (opciones.rol) partes.push(`set role ${opciones.rol};`);
  if (opciones.org) {
    partes.push(`select set_config('vt.organization_id', '${opciones.org}', false);`);
  }
  partes.push(sql);

  const { binario, previos } = invocacion();
  const argumentos = [...previos, "-v", "ON_ERROR_STOP=1", "-tAc", partes.join(" ")];

  try {
    const salida = execFileSync(binario, argumentos, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const lineas = salida
      .trim()
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "");
    return { ok: true, ultima: lineas[lineas.length - 1] ?? "", lineas, todo: salida };
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? String(error);
    return { ok: false, ultima: stderr.trim(), lineas: [], todo: stderr };
  }
}

/**
 * Valor escalar. Lanza con la consulta puesta si la base dijo que no: un
 * oráculo que devuelve cadena vacía cuando falla la conexión hace pasar por
 * «no hay fila» lo que en realidad es «no se preguntó».
 */
export function valor(sql: string, opciones?: { rol?: string; org?: string }): string {
  const r = consultar(sql, opciones);
  if (!r.ok) throw new Error(`la consulta falló: ${sql}\n${r.ultima}`);
  return r.ultima;
}

/** Escapa una comilla simple para un literal SQL. */
export const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
