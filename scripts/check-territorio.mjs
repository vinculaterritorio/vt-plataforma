#!/usr/bin/env node
/**
 * El catalogo territorial cuadra contra el Estado --y dice en voz alta lo que el
 * propio Estado no tiene claro.
 *
 * ───────────────────────────────────────────────────────────── QUE PASO AQUI
 *
 * Las 16 regiones y las 346 comunas entraron con la migracion 0057, y esa lista
 * estaba **TRANSCRITA, no recibida**. Este control lo gritaba en verde desde el
 * primer dia: los totales y el reparto por region cuadraban, y nadie habia
 * comprobado una sola letra contra la fuente.
 *
 * El 19-09-2026 se bajo la planilla que publica SUBDERE --`CUT_2018_v04.xls`, con
 * su procedencia y su sha256 en `db/territorio/PROCEDENCIA.md`-- y el contraste
 * fila por fila devolvio CUATRO diferencias en una lista que llevaba meses
 * pareciendo correcta:
 *
 *   · 06204 deciamos «Marchigüe» y es «Marchihue»  → arreglado en la 0061
 *   · 16206 deciamos «Ránquil»   y es «Ranquil»    → arreglado en la 0061
 *   · 08206 y 08301: la PLANILLA pierde la tilde de «Los Álamos» y «Los Ángeles»,
 *     y el decreto publicado la lleva → declarado en LA_PLANILLA_SE_EQUIVOCA
 *
 * ────────────────────────────── Y LA QUINTA, QUE ESTE CONTRASTE NO PUEDE VER
 *
 * 16207: nuestra lista y la planilla dicen las dos «Treguaco», asi que el
 * contraste la da por buena. El decreto de 2018 dice «Trehuaco». Es el oraculo
 * circular de manual --contrastar una transcripcion contra otra transcripcion--
 * y solo aparecio leyendo el decreto escaneado. No se resuelve aqui: se GRITA,
 * en cada corrida, tambien en verde.
 *
 * ───────────────────────────────────────────────────── QUE COMPRUEBA, EN ORDEN
 *
 *  1. **Sin la planilla**: 16 regiones, 346 comunas, el reparto por region contra
 *     el censo administrativo, ningun CUT repetido ni mal formado, y que los dos
 *     primeros digitos de cada CUT sean los de su region. ROJO.
 *
 *  2. **Con la planilla**: fila por fila, el CUT, el NOMBRE y la REGION. Lo
 *     tercero se anadio con el contraste: sin ello, dos comunas intercambiadas
 *     entre regiones pasaban --los nombres cuadran uno a uno y el reparto sigue
 *     sumando lo mismo--. ROJO.
 *
 *  3. **Las excepciones caducan**: una entrada de LA_PLANILLA_SE_EQUIVOCA que ya
 *     no sea cierta pone el control ROJO pidiendo que se borre. Una excepcion que
 *     nadie revisa deja de ser excepcion y se vuelve agujero.
 *
 *  4. **El desacuerdo del Estado se grita**, en verde. Es el gesto del gate
 *     `procedencia` de one-gamer: no detecta una mentira, impide el silencio.
 *
 * Si algun dia falta `db/territorio/cut-oficial.csv`, vuelve al modo ruidoso de
 * antes --verde y gritando que no hay contraste-- en vez de ponerse rojo: poner
 * rojo lo que quien corre la puerta no puede arreglar ensena a ignorarla.
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRACION = join(RAIZ, "db", "migrations", "0057_territorio_de_chile.sql");
/* Las correcciones posteriores. Van APARTE porque la 0057 esta sellada. */
const CORRECCIONES = join(RAIZ, "db", "migrations", "0061_nombres_de_comuna_segun_el_decreto.sql");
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

/**
 * Las correcciones de nombre que trajeron migraciones POSTERIORES.
 *
 * Sin esto el control mentiria en cuanto alguien arreglara un nombre: leeria el
 * INSERT de la 0057 --que esta SELLADA y no se puede reescribir-- y seguiria
 * viendo el nombre viejo, asi que un catalogo ya corregido saldria rojo para
 * siempre. Lo que se contrasta tiene que ser el estado FINAL, no el primer acto.
 */
export function correccionesDe(sql) {
  const re = new RegExp(
    "UPDATE\\s+comuna\\s+SET\\s+nombre\\s*=\\s*'((?:[^']|'')*)'\\s*WHERE\\s+cut\\s*=\\s*'(\\d{5})'",
    "gi",
  );
  return [...sql.matchAll(re)].map((m) => ({
    cut: m[2],
    nombre: m[1].replace(/''/g, "'"),
  }));
}

/** El catalogo tal y como queda: el alta de la 0057 mas lo que se corrigio despues. */
export function catalogoFinal(sqlDeCadaArchivo) {
  const todo = sqlDeCadaArchivo.join(String.fromCharCode(10));
  const comunas = comunasDe(todo);
  const porCut = new Map(comunas.map((c) => [c.cut, c]));
  for (const corr of correccionesDe(todo)) {
    const c = porCut.get(corr.cut);
    if (c) c.nombre = corr.nombre;
  }
  return comunas;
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

/**
 * Donde LA PLANILLA se equivoca y el DECRETO nos da la razon.
 *
 * ──────────────────────────────────────────────── POR QUE ESTA LISTA EXISTE
 *
 * La planilla `CUT_2018_v04.xls` es la fuente, pero no es infalible: pierde la
 * tilde en algunos nombres y la conserva en otros --78 de los 346 la llevan--,
 * asi que no es un problema de codificacion sino del propio archivo. El Decreto
 * Exento 1.115, publicado en el Diario Oficial 42.161 del 21-09-2018, escribe
 * esos mismos nombres CON tilde, y un decreto publicado manda sobre una planilla
 * de apoyo.
 *
 * Cada entrada se prueba por los dos lados: si la planilla dejara de decir lo que
 * aqui se afirma --porque SUBDERE la corrigio, o porque alguien bajo otra--, la
 * declaracion CADUCA y el control se pone rojo. Una excepcion que nadie revisa
 * deja de ser una excepcion y se vuelve un agujero.
 */
export const LA_PLANILLA_SE_EQUIVOCA = [
  {
    cut: "08206",
    planilla: "Los Alamos",
    decreto: "Los Álamos",
    donde: "Diario Oficial 42.161, pag. 7 del PDF: en la misma pagina, «Cañete» y «Tirúa»",
  },
  {
    cut: "08301",
    planilla: "Los Angeles",
    decreto: "Los Ángeles",
    donde: "Diario Oficial 42.161, pag. 7 del PDF: en la misma pagina, «Mulchén» y «Santa Bárbara»",
  },
];

/**
 * Donde el decreto y la planilla NO dicen lo mismo, y el contraste no puede verlo.
 *
 * Este es el caso peligroso: nuestra migracion y la planilla COINCIDEN, asi que
 * el contraste fila por fila lo da por bueno --el oraculo circular de manual--.
 * Solo se ve leyendo el decreto, y no lo resuelve este repositorio: lo tiene que
 * resolver quien pueda preguntarle al Estado.
 *
 * No pone rojo. Grita, que es el gesto del gate `procedencia`: no detecta una
 * mentira, impide el silencio.
 */
export const EL_ESTADO_NO_SE_PONE_DE_ACUERDO = [
  {
    cut: "16207",
    planilla: "Treguaco",
    decreto: "Trehuaco",
    seguimos: "Treguaco",
    porque: "es lo que SUBDERE usa HOY: la planilla v04 (guardada en 2022) y su propia ficha de la comuna. El decreto es de 2018 y dice «Trehuaco».",
  },
];

/** Contraste fila por fila contra la planilla oficial, si alguien la dejó. */
export function contrastar(comunas, csv) {
  const fallos = [];
  const filas = csv
    .split(String.fromCharCode(10))
    .map((l) => l.trim())
    .filter((l) => l && !/^cut\s*,/i.test(l))
    .map((l) => l.split(","));
  const oficial = new Map(filas.map((f) => [f[0]?.trim(), (f[1] ?? "").trim()]));
  // Tercera columna: la region que la planilla le asigna. Sin esto, dos comunas
  // intercambiadas ENTRE REGIONES pasaban: los nombres cuadran uno a uno y el
  // reparto por region sigue sumando lo mismo, asi que ningun control las veia.
  const regionOficial = new Map(filas.map((f) => [f[0]?.trim(), (f[2] ?? "").trim()]));

  if (oficial.size !== comunas.length) {
    fallos.push(`la planilla trae ${oficial.size} comunas y la migración ${comunas.length}`);
  }

  const declaradas = new Map(LA_PLANILLA_SE_EQUIVOCA.map((d) => [d.cut, d]));
  /*
   * `presentes` responde UNA pregunta: ¿existe esta comuna en el catálogo? Antes
   * este conjunto hacía dos --existir y «su declaración sirvió»-- y confundirlas
   * era un defecto: cambiar lo que dice la planilla producía DOS quejas, la de la
   * diferencia (correcta) y una segunda diciendo que la comuna no existía, que era
   * falsa. Lo cazó la prueba «deja de cubrir si la planilla dice OTRA cosa».
   */
  const presentes = new Set();

  for (const c of comunas) {
    presentes.add(c.cut);
    if (!oficial.has(c.cut)) {
      fallos.push(`${c.cut} (${c.nombre}) no está en la planilla oficial`);
      continue;
    }
    const nombreOficial = oficial.get(c.cut);
    if (nombreOficial && nombreOficial !== c.nombre) {
      const d = declaradas.get(c.cut);
      /*
       * Una diferencia declarada sólo se perdona si sigue siendo EXACTAMENTE la
       * que se declaró: la planilla dice lo que la declaración dice que dice, y
       * nosotros escribimos lo que el decreto escribe. Si cualquiera de las dos
       * cambia, la declaración caducó y esto tiene que ponerse rojo.
       */
      if (d && d.planilla === nombreOficial && d.decreto === c.nombre) {
      } else {
        fallos.push(`${c.cut}: la migración dice «${c.nombre}» y la planilla «${nombreOficial}»`);
      }
    } else if (declaradas.has(c.cut)) {
      fallos.push(
        `${c.cut}: se declara que la planilla se equivoca, y ya no: dice «${nombreOficial}». Borra la entrada de LA_PLANILLA_SE_EQUIVOCA.`,
      );
    }

    const region = regionOficial.get(c.cut);
    if (region && region !== c.region) {
      fallos.push(`${c.cut} (${c.nombre}): la migración la pone en la región ${c.region} y la planilla en la ${region}`);
    }
  }

  for (const d of LA_PLANILLA_SE_EQUIVOCA) {
    if (!presentes.has(d.cut)) {
      fallos.push(`${d.cut} está declarada en LA_PLANILLA_SE_EQUIVOCA y no existe en el catálogo`);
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
  /*
   * El catálogo que se contrasta es el FINAL: el alta de la 0057 más lo que
   * corrigieron las migraciones siguientes. Leer sólo la 0057 dejaría un nombre
   * ya arreglado en rojo para siempre, porque esa migración está sellada y no
   * se puede reescribir.
   */
  const posteriores = existsSync(CORRECCIONES) ? readFileSync(CORRECCIONES, "utf8") : "";
  const comunas = catalogoFinal([sql, posteriores]);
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
      `Territorio: 16 regiones y ${comunas.length} comunas, CONTRASTADAS fila por fila` +
        ` contra la planilla oficial de SUBDERE (nombre y región).`,
    );
    for (const d of LA_PLANILLA_SE_EQUIVOCA) {
      console.log(
        `  · ${d.cut}: la planilla escribe «${d.planilla}» y el decreto «${d.decreto}». Se sigue al decreto.`,
      );
    }
    /*
     * Y esto se grita SIEMPRE, también en verde: es lo que el contraste NO puede
     * ver, porque nuestra lista y la planilla coinciden. Callarlo sería dar por
     * verificado justo lo que nadie ha verificado.
     */
    for (const d of EL_ESTADO_NO_SE_PONE_DE_ACUERDO) {
      console.log(
        `  ⚠ ${d.cut}: el decreto dice «${d.decreto}» y la planilla «${d.planilla}».` +
          ` El contraste NO lo ve --la migración y la planilla coinciden--.` +
          ` Se sigue «${d.seguimos}»: ${d.porque}`,
      );
    }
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
