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
 * ──────────────────────────── Y LA OTRA MITAD, QUE FALTÓ HASTA EL 14-09-2026
 *
 * El sello vive en el índice, pero la puerta aplica lo que hay EN DISCO
 * (`ls -1 db/migrations/*.sql`, y `-f -` con esos bytes). Mirando sólo el
 * índice, tres cosas pasaban en silencio, y la primera está demostrada en
 * vivo: una migración sellada **modificada sin `git add`** seguía dando «49
 * migraciones selladas y sin cambios» con exit 0 mientras la puerta aplicaba
 * los bytes modificados; una migración **nueva sin `git add`** no aparecía en
 * «sin sellar» —esa lista recorre el índice— y la puerta sí la aplicaría; y el
 * recibo que la puerta inserta en `schema_migration` tomaba el sello del
 * índice para bytes que salieron del disco.
 *
 * Por eso ahora también se compara el disco contra el índice — con
 * `git hash-object`, que normaliza con los filtros del `.gitattributes` de la
 * ruta, y NO con un hash crudo del disco, que es la trampa CRLF que el bloque
 * de arriba existe para evitar. Con el árbol limpio es un no-op exacto: cero
 * divergencias y el mensaje de siempre. Es la regla de la casa aplicada a este
 * guion: la verificación son DOS comprobaciones, índice *y* árbol de trabajo.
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
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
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

/**
 * Lo que hay EN DISCO, con el hash que git le daría al añadirlo: `git
 * hash-object` aplica los filtros del `.gitattributes` según la ruta (aquí
 * `*.sql text eol=lf`), así que el número es el mismo en Windows y en Linux.
 * No es un sha256 del disco —ésa es la trampa que la cabecera prohíbe—: es el
 * mismo normalizador del índice, aplicado a los bytes que la puerta ejecuta.
 */
function delDisco() {
  const archivos = readdirSync(join(RAIZ, "db", "migrations"))
    .filter((a) => a.endsWith(".sql"))
    .sort();
  if (archivos.length === 0) return new Map();
  const salida = execFileSync(
    "git",
    ["hash-object", "--", ...archivos.map((a) => `db/migrations/${a}`)],
    { cwd: RAIZ, encoding: "utf8" },
  );
  const shas = salida.trim().split("\n");
  const mapa = new Map();
  archivos.forEach((a, i) => mapa.set(a, shas[i]));
  return mapa;
}

const indice = delIndice();

if (indice.size === 0) {
  console.error("No hay migraciones en el índice de git. ¿Se corrió fuera del repositorio?");
  process.exit(1);
}

/*
 * Índice contra disco, ANTES de sellar y antes de juzgar: la puerta aplica el
 * disco, así que una divergencia aquí significa que el sello y la ejecución
 * hablan de bytes distintos. Y corre también en `--sellar` a propósito: sellar
 * con el árbol sucio bendeciría el índice mientras la puerta ejecuta otra cosa
 * — que es exactamente la trampa del re-sellado que ya mordió una vez.
 */
const disco = delDisco();
const divergencias = [];
for (const [archivo, shaDisco] of disco) {
  if (!indice.has(archivo)) {
    divergencias.push(
      `${archivo} — existe en disco y NO en el índice. La puerta aplica el disco: esta migración correría sin sello. \`git add\` primero.`,
    );
  } else if (indice.get(archivo) !== shaDisco) {
    divergencias.push(
      `${archivo} — el disco no coincide con el índice (cambios sin \`git add\`). El sello bendice el índice y la puerta ejecuta el disco: dos verdades a la vez. \`git add\` el cambio, o descártalo.`,
    );
  }
}
for (const archivo of indice.keys()) {
  if (!disco.has(archivo)) {
    divergencias.push(
      `${archivo} — está en el índice y NO en disco. La puerta no la aplicaría aunque el sello diga que existe.`,
    );
  }
}
if (divergencias.length > 0) {
  console.error("El índice y el disco no cuentan lo mismo en db/migrations:\n");
  for (const d of divergencias) console.error(`  · ${d}`);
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
