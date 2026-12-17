#!/usr/bin/env node
/**
 * `pnpm e2e`: la suite de navegador, en puertos y base PROPIOS (#301).
 *
 * ───────────────────────────────────────────────────────────── QUÉ CAMBIA Y POR QUÉ
 *
 * Antes: `preflight --e2e && playwright test`, sobre el 3000 y el 3001 y contra
 * la base del `.env`. Había que detener `vt_api` y `vt_web` —la aplicación que
 * el dueño usa quedaba caída lo que durase la suite— y todo lo que las pruebas
 * escribían quedaba en la base de uso, mezclado con lo de cualquier otra sesión.
 * El 01-10-2026 no hubo forma de medir una corrida limpia.
 *
 * Ahora, en este orden:
 *
 *   1. preflight `--e2e`: base sana, puertos de la suite libres, carga.
 *   2. la base `vt_e2e` se BORRA y se reconstruye desde `db/migrations` de ESTE
 *      árbol, con recibos, y se siembra como la siembra la puerta. Cada corrida
 *      empieza igual; lo que dejó la anterior no existe.
 *   3. Playwright levanta su API y su web en 3100/3101 (OIDC simulado en 9190)
 *      contra esa base. El stack de Docker sigue arriba y nadie lo toca.
 *
 * El candado de suite pesada lo pone `package.json` (`scripts/candado-suite.mjs`):
 * dos corridas a la vez compartirían esta base y estos puertos.
 *
 * La base se deja en pie al terminar, para poder mirar qué quedó tras un rojo.
 * La siguiente corrida la borra.
 *
 * Uso:
 *   pnpm e2e                         la suite entera
 *   pnpm e2e e2e/red.spec.ts         un spec (los argumentos van a Playwright)
 *   pnpm e2e --solo-base             sólo construye la base y sale
 *   pnpm e2e --sin-reconstruir …     reutiliza la base tal como quedó (iterar un spec)
 *
 * Variables: VT_E2E_WEB_PORT (3100) · VT_E2E_API_PORT (3101) · VT_E2E_OIDC_PORT
 * (9190) · VT_E2E_BASE (vt_e2e) · VT_E2E_PG_PORT (55432) · PSQL_BIN (la orden
 * completa de psql, como en la puerta, si PostgreSQL no vive en un contenedor).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolverEntornoE2e, sinClave } from "./e2e-entorno.mjs";
import { leerSellos } from "./migrar.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const SUPERUSUARIO = process.env.SUPERUSUARIO || "postgres";

/** Cómo se invoca psql: `PSQL_BIN` si la hay; si no, dentro del contenedor que publica el puerto. */
export function ordenDePsql(entorno, puertoPg, quienPublica) {
  const puesta = entorno.PSQL_BIN?.trim();
  if (puesta) return puesta.split(/\s+/);
  const contenedor = entorno.VT_PG_CONTENEDOR?.trim() || quienPublica(puertoPg);
  if (!contenedor) {
    throw new Error(
      `nadie publica el puerto ${puertoPg} según docker: levanta la base (docker compose up -d postgres), ` +
        "o pon VT_PG_CONTENEDOR, o la orden entera en PSQL_BIN.",
    );
  }
  return ["docker", "exec", "-i", contenedor, "psql"];
}

export function quienPublicaElPuerto(puerto) {
  try {
    const salida = execFileSync("docker", ["ps", "--filter", `publish=${puerto}`, "--format", "{{.Names}}"], { encoding: "utf8" });
    return salida.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? null;
  } catch {
    return null;
  }
}

/**
 * Construye la base de la suite desde cero. Mismos pasos que `crear_base`,
 * `aplicar_migraciones`, `crear_rol_aplicacion` y la siembra de
 * `scripts/verificacion-autoritativa.sh`, que es la referencia: si allí cambia
 * cómo se siembra, aquí también.
 *
 * `psql(usuario, base, argumentos, entrada)` se inyecta para probar el orden sin base.
 */
export function construirBase({ base, clave, raiz = RAIZ, psql, registrar = () => {} }) {
  const dirMigraciones = join(raiz, "db", "migrations");
  const admin = (sql) => psql(SUPERUSUARIO, "postgres", ["-qAtc", sql]).trim();
  const literal = (s) => `'${String(s).replace(/'/g, "''")}'`;

  // Los roles se precrean aquí para que vt_migrator no necesite CREATEROLE (#25).
  if (admin("SELECT 1 FROM pg_roles WHERE rolname='vt_app_runtime'") !== "1") admin("CREATE ROLE vt_app_runtime NOLOGIN NOBYPASSRLS");
  if (admin("SELECT 1 FROM pg_roles WHERE rolname='vt_migrator'") !== "1") admin(`CREATE ROLE vt_migrator LOGIN PASSWORD ${literal(clave)}`);
  if (admin("SELECT 1 FROM pg_roles WHERE rolname='vt_app'") !== "1") {
    admin(`CREATE ROLE vt_app LOGIN NOBYPASSRLS PASSWORD ${literal(clave)}`);
    admin("GRANT vt_app_runtime TO vt_app");
  }

  // Es una base de usar y tirar que crea este mismo guion: se echa a quien quede colgado.
  admin(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${literal(base)} AND pid <> pg_backend_pid()`);
  admin(`DROP DATABASE IF EXISTS ${base}`);
  admin(`CREATE DATABASE ${base} OWNER vt_migrator`);

  // El orden por nombre ES el contrato: hay pares que comparten número.
  const archivos = readdirSync(dirMigraciones).filter((f) => f.endsWith(".sql")).sort();
  const aplicadas = [];
  for (const archivo of archivos) {
    const sql = readFileSync(join(dirMigraciones, archivo));
    if (sql.length === 0) continue;
    try {
      psql("vt_migrator", base, ["-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], sql);
    } catch (error) {
      throw new Error(`falló ${archivo}: ${String(error.stderr || error.message).trim().split("\n").slice(0, 4).join(" · ")}`);
    }
    aplicadas.push(archivo);
  }
  if (aplicadas.length < 20) throw new Error(`sólo ${aplicadas.length} migraciones en ${dirMigraciones}: ¿falta el directorio?`);

  // Los recibos van DESPUÉS del bucle: `schema_migration` la crea la 0054.
  const sellos = leerSellos(readFileSync(join(dirMigraciones, "SELLOS.txt"), "utf8"));
  const sinSello = aplicadas.filter((a) => !sellos.has(a));
  if (sinSello.length) throw new Error(`migración sin sello: ${sinSello.join(", ")} (node scripts/check-migraciones-selladas.mjs --sellar)`);
  const valores = aplicadas.map((a) => `(${literal(a)},${literal(sellos.get(a))})`).join(", ");
  psql("vt_migrator", base, ["-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], `INSERT INTO schema_migration (nombre, sello) VALUES ${valores} ON CONFLICT (nombre) DO NOTHING;\n`);
  registrar(`${aplicadas.length} migraciones aplicadas, con recibo`);

  admin(`GRANT CONNECT ON DATABASE ${base} TO vt_app`);

  // db/seed-dev.sql, NO otro: es el que trae las identidades …031/032/033 de las pruebas.
  psql("vt_migrator", base, ["-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], readFileSync(join(raiz, "db", "seed-dev.sql")));
  // GORE + regional_observation (#332/#355): superusuario por el sello del disparador.
  psql(SUPERUSUARIO, base, ["-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], readFileSync(join(raiz, "db", "seeds", "gobierno-regional-dev.sql")));
  psql(SUPERUSUARIO, base, ["-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], readFileSync(join(raiz, "db", "seeds", "indicadores-propuestos.sql")));
  // Tableros ECharts: serie, embudo, calor y calidad con datos variados.
  // Opcional: el árbol mínimo de pruebas unitarias de e2e-entorno no lo trae.
  const analiticaTablero = join(raiz, "db", "seeds", "analitica-tablero.sql");
  if (existsSync(analiticaTablero)) {
    psql("vt_migrator", base, ["-q", "-v", "ON_ERROR_STOP=1", "-f", "-"], readFileSync(analiticaTablero));
  }
  const tablas = psql(SUPERUSUARIO, base, ["-qAtc", "SELECT count(*) FROM pg_tables WHERE schemaname='public'"]).trim();
  const recibos = psql(SUPERUSUARIO, base, ["-qAtc", "SELECT count(*) FROM schema_migration"]).trim();
  registrar(`sembrada: ${tablas} tablas, ${recibos} recibos`);
  return { migraciones: aplicadas.length, tablas: Number(tablas), recibos: Number(recibos) };
}

function correr(orden, argumentos, opciones) {
  const r = spawnSync(orden, argumentos, { stdio: "inherit", windowsHide: true, ...opciones });
  if (r.error) {
    console.error(`e2e: no se pudo ejecutar ${orden}: ${r.error.message}`);
    return 127;
  }
  return r.signal ? 1 : (r.status ?? 1);
}

function principal() {
  const propios = new Set(["--solo-base", "--sin-reconstruir"]);
  const argumentos = process.argv.slice(2);
  const soloBase = argumentos.includes("--solo-base");
  const sinReconstruir = argumentos.includes("--sin-reconstruir");
  const paraPlaywright = argumentos.filter((a) => !propios.has(a));

  let entorno;
  try {
    entorno = resolverEntornoE2e(process.env);
  } catch (error) {
    console.error(`✗ e2e: ${error.message}`);
    return 2;
  }
  const env = { ...process.env, ...entorno.variables };

  console.log("════ Suite de navegador (puertos y base propios) ════");
  console.log(`  web  : ${entorno.urlWeb}`);
  console.log(`  API  : http://localhost:${entorno.puertos.api} · OIDC simulado en ${entorno.puertos.oidc}`);
  console.log(`  base : ${sinClave(entorno.variables.DATABASE_URL)}`);
  console.log("  El stack de uso (vt_api, vt_web, 3000/3001) no se detiene ni se toca.\n");

  const preflight = correr(process.execPath, [join(RAIZ, "scripts", "preflight-entorno.mjs"), "--e2e"], { env, cwd: RAIZ });
  if (preflight !== 0) return preflight;

  if (!sinReconstruir) {
    let orden;
    try {
      orden = ordenDePsql(process.env, entorno.puertos.pg, quienPublicaElPuerto);
    } catch (error) {
      console.error(`✗ e2e: ${error.message}`);
      return 1;
    }
    const psql = (usuario, base, args, entrada) =>
      execFileSync(orden[0], [...orden.slice(1), "-U", usuario, "-d", base, ...args], {
        input: entrada,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["pipe", "pipe", "pipe"],
      });
    console.log(`\n▸ base ${entorno.base}: se borra y se reconstruye desde db/migrations`);
    try {
      construirBase({
        base: entorno.base,
        clave: process.env.CLAVE_APP ?? "vt_password_dev",
        psql,
        registrar: (linea) => console.log(`    ${linea}`),
      });
    } catch (error) {
      console.error(`✗ e2e: no se pudo construir ${entorno.base}: ${String(error.stderr || error.message).trim()}`);
      return 1;
    }
  }
  if (soloBase) return 0;

  // Por el CLI de Playwright con node, no por `pnpm exec`: en Windows pnpm es un
  // `.cmd` y lanzarlo sin intérprete de comandos falla con EINVAL.
  const cli = join(RAIZ, "apps", "web", "node_modules", "@playwright", "test", "cli.js");
  if (!existsSync(cli)) {
    console.error(`✗ e2e: no está ${cli}: instala las dependencias (pnpm install).`);
    return 1;
  }
  console.log("");
  const codigo = correr(process.execPath, [cli, "test", ...paraPlaywright], { env, cwd: join(RAIZ, "apps", "web") });
  console.log(
    `\n════ e2e: Playwright salió con ${codigo} ════\n` +
      "     Mira CUÁNTAS corrieron («N passed»), no sólo el color: una colección vacía también sale en verde.\n" +
      `     La base ${entorno.base} queda en pie para mirarla; la próxima corrida la reconstruye.`,
  );
  return codigo;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exit(principal());
}
