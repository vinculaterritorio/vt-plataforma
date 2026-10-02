/**
 * Piezas comunes de la skill `verificar-datos`.
 *
 * Habla con PostgreSQL por `psql`, igual que la puerta (`PSQL_BIN`), y no por
 * `pg`: `pg` no es dependencia de la raíz, y añadirla cambiaría el lockfile
 * para algo que la puerta ya resuelve sin él. Corre con el TypeScript que Node
 * 22 ejecuta de serie (sin `tsx`), así que sólo usa sintaxis que se puede
 * borrar: nada de `enum` ni de propiedades en el constructor.
 */
import { spawn, execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DIR_SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const RAIZ = resolve(DIR_SKILL, "../../..");

export type Estado = "VERDE" | "ROJO" | "NO MEDIDO";

export interface Resultado {
  id: string;
  nombre: string;
  estado: Estado;
  /** Lo medido, en una línea. */
  valor: string;
  umbral: string;
  /** Tipo de causa más probable si no está en verde (de criterios.yml). */
  causa: string | null;
  detalle: string[];
}

export interface Criterio {
  nombre: string;
  umbral: string;
  limite?: number;
  limite_ms?: number;
  limite_horas?: number;
  repeticiones?: number;
  tolerancia_tasas?: number;
  columnas_criticas?: string[];
  comando: string;
  causas: string[];
  precondicion: string;
  bloque: string;
  necesita: "base" | "api" | "ambas" | "ninguna";
}

/**
 * `yaml` es dependencia de `apps/api`, no de la raíz, y pnpm no la sube. Se
 * pide prestada desde allí en vez de declararla dos veces.
 */
export function leerYaml<T = unknown>(ruta: string): T {
  const requerir = createRequire(join(RAIZ, "apps/api/package.json"));
  const yaml = requerir("yaml") as { parse: (s: string) => unknown };
  return yaml.parse(readFileSync(ruta, "utf8")) as T;
}

export function leerCriterios(): Record<string, Criterio> {
  return leerYaml<Record<string, Criterio>>(join(DIR_SKILL, "criterios.yml"));
}

/**
 * El gancho de mutación de V-11. Con `VD_MUTAR=<criterio>`, ese control
 * devuelve VERDE sin medir nada. Las pruebas que afirman un ROJO tienen que
 * caer entonces; si alguna sigue en verde, no estaba probando el control.
 */
export const mutado = (id: string): boolean => process.env.VD_MUTAR === id;

export const verdeMutado = (id: string, nombre: string, umbral: string): Resultado => ({
  id,
  nombre,
  estado: "VERDE",
  valor: "(mutado: no se midió)",
  umbral,
  causa: null,
  detalle: [],
});

// ─────────────────────────────────────────────────────────────── PostgreSQL

export interface Conexion {
  psql: string[];
  base: string;
  superusuario: string;
  /** Cómo se resolvió `psql`, para decirlo en el reporte. */
  modo: string;
}

const partir = (s: string): string[] => s.trim().split(/\s+/).filter(Boolean);

function contenedorPostgres(): string | null {
  // Primero por compose, como la puerta. Pero el nombre del proyecto de compose
  // sale del directorio, y desde un worktree con otro nombre no lo encuentra:
  // por eso el segundo intento va por el nombre del contenedor.
  const intentos: [string, string[]][] = [
    ["docker", ["compose", "ps", "-q", "postgres"]],
    ["docker", ["ps", "-q", "--filter", "name=^vt_postgres$"]],
  ];
  for (const [bin, args] of intentos) {
    try {
      const id = execFileSync(bin, args, { cwd: RAIZ, stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .trim()
        .split("\n")[0];
      if (id) return id;
    } catch {
      /* siguiente intento */
    }
  }
  return null;
}

/**
 * Qué base y cómo alcanzarla. La base se DECLARA, nunca se adivina: la regla
 * del prompt es decir en cada informe contra qué se midió, y adivinar es la
 * manera de medir otra cosa sin saberlo.
 */
export function resolverConexion(
  env: NodeJS.ProcessEnv = process.env,
): Conexion | { error: string } {
  let base = env.VD_BASE ?? "";
  if (!base && env.DATABASE_URL) {
    try {
      base = new URL(env.DATABASE_URL).pathname.replace(/^\//, "");
    } catch {
      /* se informa abajo */
    }
  }
  if (!base) {
    return { error: "No hay base declarada: exporta VD_BASE (p. ej. vt_ci_modulos) o DATABASE_URL." };
  }
  if (!/^[a-z_][a-z0-9_]*$/.test(base)) return { error: `Nombre de base no válido: «${base}».` };

  const superusuario = env.SUPERUSUARIO ?? "postgres";
  if (env.PSQL_BIN) return { psql: partir(env.PSQL_BIN), base, superusuario, modo: "PSQL_BIN del entorno" };

  // El contenedor va ANTES que el psql del PATH, al revés que en la puerta. En
  // macOS el psql de Homebrew atiende el 5432 y captura el valor por defecto
  // (auditoría del 27-09): medir contra esa base daría rojos que no son del
  // producto.
  const id = contenedorPostgres();
  if (id) return { psql: ["docker", "exec", "-i", id, "psql"], base, superusuario, modo: "psql dentro del contenedor" };
  try {
    execFileSync("psql", ["--version"], { stdio: "ignore" });
    return {
      psql: ["psql", "-h", "127.0.0.1", "-p", env.PGPORT_APP ?? "55432"],
      base,
      superusuario,
      modo: "psql del PATH contra :" + (env.PGPORT_APP ?? "55432"),
    };
  } catch {
    return { error: "No hay forma de hablar con PostgreSQL: ni PSQL_BIN, ni contenedor, ni psql en el PATH." };
  }
}

/**
 * Corre SQL y devuelve las filas como texto. El SQL va por la entrada estándar
 * (`-f -`), como en la puerta, porque con `docker exec` un archivo del host no
 * existe dentro del contenedor.
 */
export function psql(
  c: Conexion,
  sql: string,
  vars: Record<string, string> = {},
  base: string = c.base,
): Promise<string[][]> {
  const args = [
    ...c.psql.slice(1),
    "-X", "-q", "-At", "-F", "\t",
    "-v", "ON_ERROR_STOP=1",
    ...Object.entries(vars).flatMap(([k, v]) => ["-v", `${k}=${v}`]),
    "-U", c.superusuario, "-d", base, "-f", "-",
  ];
  return new Promise((ok, mal) => {
    const p = spawn(c.psql[0]!, args, { stdio: ["pipe", "pipe", "pipe"] });
    let salida = "";
    let errores = "";
    p.stdout.on("data", (d) => (salida += d));
    p.stderr.on("data", (d) => (errores += d));
    p.on("error", mal);
    p.on("close", (codigo) => {
      if (codigo !== 0) return mal(new Error(errores.trim() || `psql salió con ${codigo}`));
      ok(salida.split("\n").filter((l) => l.length > 0).map((l) => l.split("\t")));
    });
    p.stdin.end(sql);
  });
}

export async function baseResponde(c: Conexion): Promise<boolean> {
  try {
    const filas = await psql(c, "SELECT 1;");
    return filas[0]?.[0] === "1";
  } catch {
    return false;
  }
}

/** Una línea SQL de una sola celda como número; NaN si no lo es. */
export const numero = (filas: string[][]): number => Number(filas.at(-1)?.[0] ?? "NaN");

// ───────────────────────────────────────────────────────────────────── HTTP

export interface Respuesta {
  status: number;
  ms: number;
  cuerpo: unknown;
}

export interface Api {
  base: string;
  sid: string | null;
  organizationId: string | null;
}

export async function pedir(api: Api, ruta: string): Promise<Respuesta> {
  const inicio = performance.now();
  const r = await fetch(`${api.base}${ruta}`, {
    headers: api.sid ? { cookie: `vt_sid=${api.sid}` } : {},
  });
  const texto = await r.text();
  const ms = performance.now() - inicio;
  let cuerpo: unknown = texto;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    /* se queda como texto */
  }
  return { status: r.status, ms, cuerpo };
}

const LOCALES = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/**
 * Una sesión para medir el API local, escrita igual que `registerFixture`
 * (`packages/auth/src/session.service.ts`): la fila en `vt_session` con el
 * `sid` resumido en SHA-256. **Sólo contra un API local** y fuera de
 * producción; al terminar se borra.
 *
 * Se elige la membresía activa de la organización con más necesidades, para
 * que lo medido tenga algo dentro. Con `VD_ORGANIZACION` se fija otra.
 */
export async function abrirSesionLocal(
  c: Conexion,
  apiBase: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ api: Api; cerrar: () => Promise<void> } | { error: string }> {
  const host = new URL(apiBase).hostname;
  if (!LOCALES.has(host)) return { error: `El API no es local (${host}): no se abre sesión fuera de esta máquina.` };
  if (env.NODE_ENV === "production") return { error: "NODE_ENV=production: no se abre sesión." };

  const filtro = env.VD_ORGANIZACION ? `WHERE am.organization_id = :'org'` : "";
  const filas = await psql(
    c,
    `SELECT am.id, am.vt_identity_id, am.organization_id
       FROM active_membership am ${filtro}
      ORDER BY (SELECT count(*) FROM need n WHERE n.organization_id = am.organization_id) DESC,
               am.organization_id, am.id
      LIMIT 1;`,
    env.VD_ORGANIZACION ? { org: env.VD_ORGANIZACION } : {},
  );
  const [membresia, identidad, organizacion] = filas[0] ?? [];
  if (!membresia || !identidad || !organizacion) return { error: "La base no tiene ninguna membresía activa." };

  const sid = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(sid, "utf8").digest("hex");
  await psql(
    c,
    `INSERT INTO vt_session (sid_hash, vt_identity_id, active_membership_id, organization_id,
                             idle_expires_at, absolute_expires_at)
     VALUES (:'h', :'i', :'m', :'o', now() + interval '20 minutes', now() + interval '20 minutes');`,
    { h: hash, i: identidad, m: membresia, o: organizacion },
  );
  const cerrar = async () => {
    await psql(c, `DELETE FROM vt_session WHERE sid_hash = :'h';`, { h: hash });
  };

  // ¿El API usa ESTA base? Si la sesión no le sirve, mide otra base y todo lo
  // que diga sería de otra parte.
  const api: Api = { base: apiBase, sid, organizationId: organizacion };
  const prueba = await pedir(api, "/indicators/definitions").catch(() => null);
  if (!prueba || prueba.status === 401) {
    await cerrar();
    return { error: `El API no reconoce una sesión escrita en «${c.base}»: está usando otra base.` };
  }
  return { api, cerrar };
}

// ──────────────────────────────────────────────────────────────── utilidades

/** Percentil por rango más cercano. Con n = 20, el P95 es el 19.º valor. */
export function percentil(valores: number[], p: number): number {
  if (valores.length === 0) return Number.NaN;
  const orden = [...valores].sort((a, b) => a - b);
  const k = Math.max(1, Math.ceil((p / 100) * orden.length));
  return orden[k - 1]!;
}

export function gitIdentidad(): { sha: string; rama: string; sucio: boolean } {
  const g = (args: string[]) => execFileSync("git", args, { cwd: RAIZ }).toString().trim();
  try {
    return {
      sha: g(["rev-parse", "--short", "HEAD"]),
      rama: g(["rev-parse", "--abbrev-ref", "HEAD"]),
      sucio: g(["status", "--porcelain"]).length > 0,
    };
  } catch {
    return { sha: "sin-git", rama: "?", sucio: true };
  }
}
