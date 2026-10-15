#!/usr/bin/env node
/**
 * La base desechable de `scripts/medir-rama.sh` (#383): crearla, describirla y borrarla.
 *
 *   node scripts/medir-rama-base.mjs crear <raiz-del-arbol> <base>   construye desde db/migrations de ese árbol
 *   node scripts/medir-rama-base.mjs entorno <base>                  imprime CLAVE=valor para la suite
 *   node scripts/medir-rama-base.mjs existe <base>                   imprime 1 o 0
 *   node scripts/medir-rama-base.mjs borrar <base>                   DROP DATABASE … WITH (FORCE)
 *
 * Reutiliza `construirBase` de `scripts/e2e.mjs` (misma siembra que la puerta) y
 * las URLs de `resolverEntornoE2e`: las de conexión NUNCA salen del `.env` raíz.
 *
 * Sólo opera sobre bases `vt_e2e_mr_…`: el prefijo lo pone el guion, y aquí se
 * exige para que un error de argumentos no pueda borrar `vt`, `vt_dev` ni
 * `vt_e2e` (la de `pnpm e2e`).
 */
import { execFileSync } from "node:child_process";
import { resolverEntornoE2e } from "./e2e-entorno.mjs";
import { construirBase, ordenDePsql, quienPublicaElPuerto } from "./e2e.mjs";

export const BASE_DE_MEDIR_RAMA = /^vt_e2e_mr_[a-z0-9_]+$/;

export function comprobarNombre(base) {
  if (!BASE_DE_MEDIR_RAMA.test(base ?? "")) {
    throw new Error(`«${base}» no es una base de medir-rama (vt_e2e_mr_…): no se toca.`);
  }
  return base;
}

/** Lo que la suite recibe: sólo las variables de la base desechable, no las del `.env`. */
export function entornoDeLaBase(base, entorno = process.env) {
  comprobarNombre(base);
  return resolverEntornoE2e({ ...entorno, VT_E2E_BASE: base });
}

function psqlLocal(entorno) {
  const orden = ordenDePsql(process.env, entorno.puertos.pg, quienPublicaElPuerto);
  return (usuario, base, args, entrada) =>
    execFileSync(orden[0], [...orden.slice(1), "-U", usuario, "-d", base, ...args], {
      input: entrada,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
}

function principal([accion, ...resto]) {
  if (accion === "crear") {
    const [raiz, base] = resto;
    const entorno = entornoDeLaBase(base);
    const r = construirBase({
      base,
      raiz,
      clave: process.env.CLAVE_APP ?? "vt_password_dev",
      psql: psqlLocal(entorno),
      registrar: (linea) => console.log(`    ${linea}`),
    });
    console.log(`    base ${base}: ${r.migraciones} migraciones, ${r.tablas} tablas, ${r.recibos} recibos`);
    return 0;
  }
  if (accion === "entorno") {
    const { variables } = entornoDeLaBase(resto[0]);
    for (const [clave, valor] of Object.entries(variables)) console.log(`${clave}=${valor}`);
    return 0;
  }
  if (accion === "existe" || accion === "borrar") {
    const base = comprobarNombre(resto[0]);
    const psql = psqlLocal(entornoDeLaBase(base));
    if (accion === "borrar") psql("postgres", "postgres", ["-qAtc", `DROP DATABASE IF EXISTS ${base} WITH (FORCE)`]);
    const queda = psql("postgres", "postgres", ["-qAtc", `SELECT count(*) FROM pg_database WHERE datname = '${base}'`]).trim();
    if (accion === "existe") console.log(queda === "0" ? "0" : "1");
    else if (queda !== "0") throw new Error(`la base ${base} sigue existiendo tras DROP`);
    return 0;
  }
  console.error("uso: node scripts/medir-rama-base.mjs crear <raiz> <base> | entorno <base> | existe <base> | borrar <base>");
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("medir-rama-base.mjs")) {
  try {
    process.exit(principal(process.argv.slice(2)));
  } catch (error) {
    console.error(`✗ medir-rama-base: ${String(error.stderr || error.message).trim().split("\n").slice(0, 4).join(" · ")}`);
    process.exit(1);
  }
}
