#!/usr/bin/env node
/**
 * Un solo .env, y vive en la raíz.
 *
 * ───────────────────────────────────────────────────────── POR QUÉ EXISTE ESTO
 *
 * Porque ya pasó, y pasó dos veces. `apps/api/.env` sobrevivió a #72 —que quitó
 * la contradicción de la DOCUMENTACIÓN pero dejó el fichero— y siguió mandando
 * seis días más: `process.loadEnvFile()` leía el del directorio actual, la API
 * se arranca desde `apps/api`, y ese fichero divergía del de la raíz en siete
 * claves. La misma orden daba IA simulada o IA de pago según desde dónde la
 * lanzaras. Nada lo decía, porque el fichero está gitignorado: no lo ve la
 * revisión, no lo ve `check-secretos.mjs` y no lo ve un `git diff` (#122).
 *
 * Un fichero invisible que gana la precedencia es la peor combinación posible.
 * Esta puerta lo hace visible el día que reaparezca, no seis días después.
 *
 * ──────────────────────────────────────────────────────────── QUÉ MIRA
 *
 * El DISCO, no `git ls-files` — al revés que `check-secretos.mjs`, y por la
 * razón opuesta: aquí el problema es justamente lo que git no ve.
 *
 * Se recorren `apps/*` y `packages/*` buscando cualquier `.env`, `.env.local`,
 * `.env.docker`, `.env.production`... La raíz queda fuera a propósito: ahí es
 * donde tiene que estar. `.env.example` también pasa: es documentación, no
 * configuración, y no lo carga nadie.
 */
import { readdirSync, existsSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENEDORES = ["apps", "packages"];

/** `.env.example` es documentación; todo lo demás con forma de .env, no. */
function esConfiguracion(nombre) {
  return (nombre === ".env" || nombre.startsWith(".env.")) && !nombre.endsWith(".example");
}

const intrusos = [];
for (const contenedor of CONTENEDORES) {
  const base = join(RAIZ, contenedor);
  if (!existsSync(base)) continue;
  for (const entrada of readdirSync(base)) {
    const paquete = join(base, entrada);
    if (!statSync(paquete).isDirectory()) continue;
    for (const fichero of readdirSync(paquete)) {
      if (esConfiguracion(fichero)) intrusos.push(relative(RAIZ, join(paquete, fichero)));
    }
  }
}

if (intrusos.length > 0) {
  console.error("✗ Hay configuración de entorno fuera de la raíz:\n");
  for (const intruso of intrusos) console.error(`    ${intruso}`);
  console.error(
    [
      "",
      "El .env vive SÓLO en la raíz del repositorio (CLAUDE.md, #72, #122).",
      "Un .env dentro de un paquete está gitignorado: no lo ve la revisión ni",
      "check-secretos.mjs, y gana la precedencia sobre el de la raíz sin decirlo.",
      "",
      "Mueve las claves que falten al .env de la raíz y borra el de dentro.",
    ].join("\n"),
  );
  process.exit(1);
}

console.log("✓ Un solo .env, en la raíz.");
