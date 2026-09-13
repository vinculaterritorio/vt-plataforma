#!/usr/bin/env node
/**
 * Una migración aplicada no se reescribe — VT-NFR-DEP-003.
 *
 * ────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * La puerta reconstruye la base **desde cero** en cada corrida, y eso es una
 * fortaleza que esconde un agujero: si alguien edita `0012_proyectos.sql`, la
 * puerta sigue en verde. Claro que sí —la base nueva sale con el contenido
 * nuevo—. Lo que no sale igual es **cualquier base que ya tuviera aplicada la
 * versión vieja**, y ésas son todas las que importan: la del desarrollador, la
 * de preproducción y, el día que exista, la de producción.
 *
 * El síntoma es el peor posible: el esquema de dos entornos diverge en silencio
 * y nadie tiene forma de notarlo hasta que una consulta falla en uno y no en el
 * otro. Este guion cierra esa puerta: el número de una migración es su contrato
 * de orden —eso ya lo defiende `migraciones-ordenadas.test.ts`— y su contenido
 * es su contrato de resultado.
 *
 * ─────────────────────────────────────────── POR QUÉ `git ls-files -s` Y NO UN HASH DEL DISCO
 *
 * Es la misma lección que el congelado de la aceptación, y está escrita en el
 * CLAUDE.md de la fábrica: con `core.autocrlf=true`, un hash del archivo en disco
 * NO coincide entre Windows y Linux. El de este repositorio es un caso vivo —los
 * archivos se guardan con CRLF en el árbol de trabajo y con LF en el índice—, así
 * que sellar el disco pondría la puerta roja en todos los PR legítimos.
 *
 * `git ls-files -s` devuelve el SHA del blob en el ÍNDICE, que git normaliza. Es
 * el mismo número en las dos plataformas y en CI.
 *
 * ────────────────────────────────────────────────────────── QUÉ HACE FALTA HACER
 *
 * Al añadir una migración, sellarla en el mismo commit:
 *
 *     git add db/migrations/00NN_lo_que_sea.sql
 *     node scripts/check-migraciones-selladas.mjs --sellar
 *
 * Y si de verdad hay que cambiar una ya sellada —que casi nunca es la respuesta:
 * la respuesta es una migración nueva que corrija—, se vuelve a sellar a mano y
 * se explica en el commit por qué ninguna base tenía la versión vieja.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const SELLOS = join(RAIZ, "db", "migrations", "SELLOS.txt");
const SELLAR = process.argv.includes("--sellar");

/** Lo que git tiene en el índice: nombre -> sha del blob. */
function delIndice() {
  const salida = execFileSync("git", ["ls-files", "-s", "--", "db/migrations"], {
    cwd: RAIZ,
    encoding: "utf8",
  });
  const mapa = new Map();
  for (const linea of salida.split("\n")) {
    // <modo> <sha> <etapa>\t<ruta>
    const m = /^\d+ ([0-9a-f]{40}) \d+\t(.+)$/.exec(linea.trim());
    if (!m) continue;
    const ruta = m[2];
    if (!ruta.endsWith(".sql")) continue;
    mapa.set(ruta.split("/").pop(), m[1]);
  }
  return mapa;
}

function leerSellos() {
  if (!existsSync(SELLOS)) return new Map();
  const mapa = new Map();
  for (const linea of readFileSync(SELLOS, "utf8").split("\n")) {
    const t = linea.trim();
    if (t === "" || t.startsWith("#")) continue;
    const [sha, archivo] = t.split(/\s+/);
    if (sha && archivo) mapa.set(archivo, sha);
  }
  return mapa;
}

function escribirSellos(indice) {
  const cabecera = [
    "# Sellos de las migraciones — VT-NFR-DEP-003.",
    "#",
    "# El SHA es el del blob EN EL ÍNDICE de git (git ls-files -s), no el del",
    "# archivo en disco: con core.autocrlf el segundo cambia entre Windows y",
    "# Linux y pondría la puerta roja en todos los PR legítimos.",
    "#",
    "# Se regenera con: node scripts/check-migraciones-selladas.mjs --sellar",
    "",
  ].join("\n");
  const filas = [...indice.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([archivo, sha]) => `${sha}  ${archivo}`)
    .join("\n");
  writeFileSync(SELLOS, cabecera + filas + "\n");
}

const indice = delIndice();

if (indice.size === 0) {
  console.error("No hay migraciones en el índice de git. ¿Se corrió fuera del repositorio?");
  process.exit(1);
}

if (SELLAR) {
  escribirSellos(indice);
  console.log(`Selladas ${indice.size} migraciones en db/migrations/SELLOS.txt`);
  process.exit(0);
}

const sellos = leerSellos();
const problemas = [];

for (const [archivo, sha] of sellos) {
  if (!indice.has(archivo)) {
    problemas.push(
      `${archivo} — estaba sellada y ya no está en el repositorio. Una migración aplicada no se borra: si sobra, se neutraliza con otra nueva.`,
    );
    continue;
  }
  if (indice.get(archivo) !== sha) {
    problemas.push(
      `${archivo} — CAMBIÓ después de sellarse. Cualquier base que ya la tuviera aplicada queda con el esquema viejo y nadie se entera. Escribe una migración nueva que corrija, o vuelve a sellar explicando por qué ninguna base tenía la versión anterior.`,
    );
  }
}

const sinSellar = [...indice.keys()].filter((a) => !sellos.has(a));
if (sinSellar.length > 0) {
  problemas.push(
    `sin sellar: ${sinSellar.join(", ")} — añade el sello en el mismo commit con: node scripts/check-migraciones-selladas.mjs --sellar`,
  );
}

if (problemas.length > 0) {
  console.error("Migraciones selladas:\n");
  for (const p of problemas) console.error(`  · ${p}`);
  process.exit(1);
}

console.log(`${indice.size} migraciones selladas y sin cambios.`);
