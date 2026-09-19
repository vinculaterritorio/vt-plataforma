#!/usr/bin/env node
/**
 * El catálogo territorial cuadra — y dice en voz alta lo que aún NO está probado.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Las 16 regiones y las 346 comunas entraron en la base con la migración 0057, y
 * esa lista está **TRANSCRITA, no recibida**. La regla de esta casa es clara: un
 * fixture generado no es un oráculo; sólo lo es uno recibido de la fuente. La
 * fuente aquí es la planilla de Códigos Únicos Territoriales de SUBDERE (Decreto
 * Exento 1.115 de 2018), y mientras no esté en el repositorio, nadie ha
 * contrastado que cada nombre esté escrito como lo escribe el Estado ni que
 * ningún CUT esté cambiado por otro que también es válido.
 *
 * Este control hace dos cosas distintas:
 *
 *  1. **Comprueba lo que se puede comprobar sin la fuente**: que la migración
 *     declare 16 regiones y 346 comunas, que el reparto por región cuadre con el
 *     censo administrativo, que ningún CUT se repita ni esté mal formado, y que
 *     los dos primeros dígitos de cada CUT sean los de su región. Esto sale ROJO.
 *
 *  2. **Grita que falta el contraste oficial** cuando `db/territorio/cut-oficial.csv`
 *     no existe. Esto NO sale rojo: sale verde y ruidoso. Es el mismo gesto que
 *     el gate `procedencia` de one-gamer —no detecta una mentira, impide el
 *     silencio—, porque poner rojo lo que el dueño no puede arreglar hoy enseña
 *     a ignorar la puerta.
 *
 * Cómo cerrarlo: dejar la planilla en `db/territorio/cut-oficial.csv` con
 * cabecera `cut,nombre,region` y volver a correr esto. Entonces el contraste es
 * fila por fila y las diferencias salen en rojo.
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRACION = join(RAIZ, "db", "migrations", "0057_territorio_de_chile.sql");
const OFICIAL = join(RAIZ, "db", "territorio", "cut-oficial.csv");

/**
 * El reparto de comunas por región. Es una suma de control INDEPENDIENTE de la
 * lista: no sale de contarla, sale del censo administrativo. Por eso puede
 * cazar que falte una comuna o que dos estén cambiadas de región.
 */
const REPARTO = {
  "15": 4, "01": 7, "02": 9, "03": 9, "04": 15, "05": 38, "13": 52, "06": 33,
  "07": 30, "16": 21, "08": 33, "09": 32, "14": 12, "10": 30, "11": 10, "12": 11,
};

/** Las comunas que la migración inserta: [cut, nombre, región]. Pura, se prueba. */
export function comunasDe(sql) {
  const bloque = /INSERT INTO comuna[\s\S]*?;/.exec(sql);
  if (!bloque) return [];
  return [...bloque[0].matchAll(/\('(\d{5})',\s*'((?:[^']|'')*)',\s*'(\d{2})'\)/g)].map((m) => ({
    cut: m[1],
    nombre: m[2].replace(/''/g, "'"),
    region: m[3],
  }));
}

/** Las regiones que la migración inserta: [código, nombre]. */
export function regionesDe(sql) {
  const bloque = /INSERT INTO region[\s\S]*?;/.exec(sql);
  if (!bloque) return [];
  // Cuatro campos: código, nombre oficial, nombre corto y orden. El corto existe
  // porque el oficial no cabe en un desplegable («Metropolitana de Santiago») y
  // porque la canonización del frontend compara EXACTO contra el corto.
  return [
    ...bloque[0].matchAll(/\('(\d{2})',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)',\s*(\d+)\)/g),
  ].map((m) => ({
    codigo: m[1],
    nombre: m[2].replace(/''/g, "'"),
    nombreCorto: m[3].replace(/''/g, "'"),
  }));
}

/** Todo lo que se puede afirmar sin la planilla oficial. Devuelve los problemas. */
export function problemas(sql) {
  const fallos = [];
  const regiones = regionesDe(sql);
  const comunas = comunasDe(sql);

  if (regiones.length !== 16) fallos.push(`${regiones.length} regiones; Chile tiene 16`);
  const cortos = new Set();
  for (const r of regiones) {
    if (!r.nombreCorto?.trim()) fallos.push(`la región ${r.codigo} no tiene nombre corto`);
    if (cortos.has(r.nombreCorto)) fallos.push(`nombre corto repetido: ${r.nombreCorto}`);
    cortos.add(r.nombreCorto);
  }
  if (comunas.length !== 346) fallos.push(`${comunas.length} comunas; Chile tiene 346`);

  const vistos = new Set();
  for (const c of comunas) {
    if (vistos.has(c.cut)) fallos.push(`CUT repetido: ${c.cut} (${c.nombre})`);
    vistos.add(c.cut);
    if (c.cut.slice(0, 2) !== c.region) {
      fallos.push(`${c.nombre}: el CUT ${c.cut} no empieza por su región ${c.region}`);
    }
    if (!c.nombre.trim()) fallos.push(`CUT ${c.cut} sin nombre`);
  }

  const cuenta = {};
  for (const c of comunas) cuenta[c.region] = (cuenta[c.region] ?? 0) + 1;
  for (const [codigo, deben] of Object.entries(REPARTO)) {
    const hay = cuenta[codigo] ?? 0;
    if (hay !== deben) fallos.push(`región ${codigo}: hay ${hay} comunas, deben ser ${deben}`);
  }
  for (const codigo of Object.keys(cuenta)) {
    if (!(codigo in REPARTO)) fallos.push(`hay comunas de la región ${codigo}, que no está declarada`);
  }
  return fallos;
}

/** Contraste fila por fila contra la planilla oficial, si alguien la dejó. */
function contrastar(comunas, csv) {
  const fallos = [];
  const filas = csv
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^cut\s*,/i.test(l))
    .map((l) => l.split(","));
  const oficial = new Map(filas.map((f) => [f[0]?.trim(), (f[1] ?? "").trim()]));

  if (oficial.size !== comunas.length) {
    fallos.push(`la planilla trae ${oficial.size} comunas y la migración ${comunas.length}`);
  }
  for (const c of comunas) {
    if (!oficial.has(c.cut)) {
      fallos.push(`${c.cut} (${c.nombre}) no está en la planilla oficial`);
      continue;
    }
    const nombreOficial = oficial.get(c.cut);
    if (nombreOficial && nombreOficial !== c.nombre) {
      fallos.push(`${c.cut}: la migración dice «${c.nombre}» y la planilla «${nombreOficial}»`);
    }
  }
  for (const cut of oficial.keys()) {
    if (cut && !comunas.some((c) => c.cut === cut)) {
      fallos.push(`${cut} está en la planilla y NO en la migración`);
    }
  }
  return fallos;
}

const invocado =
  process.argv[1] && process.argv[1].endsWith("check-territorio.mjs");
if (invocado) {
  if (!existsSync(MIGRACION)) {
    console.error(`No encuentro ${MIGRACION}. ¿Se renombró la migración del territorio?`);
    process.exit(1);
  }
  const sql = readFileSync(MIGRACION, "utf8");
  const comunas = comunasDe(sql);
  const fallos = problemas(sql);

  if (existsSync(OFICIAL)) {
    fallos.push(...contrastar(comunas, readFileSync(OFICIAL, "utf8")));
  }

  if (fallos.length) {
    console.error("El catálogo territorial no cuadra.\n");
    for (const f of fallos.slice(0, 25)) console.error("  ✗ " + f);
    if (fallos.length > 25) console.error(`  … y ${fallos.length - 25} más`);
    process.exit(1);
  }

  if (existsSync(OFICIAL)) {
    console.log(
      `Territorio: 16 regiones y ${comunas.length} comunas, CONTRASTADAS fila por fila contra la planilla oficial.`,
    );
  } else {
    /*
     * Verde y RUIDOSO. Lo que falta no lo puede arreglar quien corre la puerta:
     * hace falta que alguien baje la planilla. Ponerlo rojo enseñaría a saltarse
     * la puerta, que es peor que el hueco que se quiere marcar.
     */
    console.log(
      `Territorio: 16 regiones y ${comunas.length} comunas, y las sumas de control cuadran.\n` +
        "  ⚠ CERO contraste contra la planilla oficial de SUBDERE: esta lista está\n" +
        "    TRANSCRITA, no recibida. Los totales y el reparto por región cuadran, pero\n" +
        "    nadie ha comprobado la ortografía oficial de cada nombre ni que ningún CUT\n" +
        "    esté cambiado por otro que también es válido.\n" +
        "    Para cerrarlo: db/territorio/cut-oficial.csv con cabecera `cut,nombre,region`.",
    );
  }
}
