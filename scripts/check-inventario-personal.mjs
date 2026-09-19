#!/usr/bin/env node
/**
 * El inventario de datos personales cuadra con el esquema VIVO — y grita lo que
 * el derecho de acceso todavía no puede servir.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * La Ley 21.719 entra en vigencia el 01-12-2026 y su primera exigencia práctica
 * no es un texto: es saber DÓNDE está el dato personal. `data/privacidad.md` §1
 * lo escribió a mano en nueve filas, y un inventario a mano envejece en la
 * siguiente migración sin que nada se ponga rojo. Este control lo impide.
 *
 * Hace tres cosas, y son distintas:
 *
 *  1. **Descubre** del esquema vivo, no de un documento, por tres caminos: cada
 *     columna con llave foránea a `person` o `vt_identity`, cada columna cuyo
 *     nombre encaje con `PATRON_COLUMNA_PERSONAL` —el patrón se lee del propio
 *     inventario para que no haya dos definiciones—, y cada columna cuyo COMMENT
 *     en la base diga «dato personal».
 *
 *     El tercer camino existe porque el segundo tiene un agujero medido: al
 *     escribir la migración 0058 la columna se llamaba `identificador_declarado`,
 *     guardaba el correo de una persona sin cuenta y **el patrón no la veía**.
 *     Habría entrado sin que nadie la clasificara. Se renombró, y además se le
 *     puso el COMMENT, para que quien escriba una migración tenga una forma
 *     EXPLÍCITA de declarar «esto es personal» sin depender de cómo la bautizó.
 *
 *     Y el límite, dicho en voz alta porque no se puede cerrar: una columna
 *     personal que ni encaje en el patrón ni se declare en un COMMENT ni apunte a
 *     una persona sigue pasando desapercibida. Este control estrecha el hueco; no
 *     lo cierra.
 *
 *  2. **Exige que cada una esté clasificada** en
 *     `apps/api/src/modules/privacidad/inventario-personal.ts`, sea por una
 *     entrada explícita o por la regla de autoría. Lo que no está, sale ROJO. Y
 *     lo contrario también: una entrada que el esquema ya no tiene sale ROJA,
 *     porque un inventario con filas muertas se lee como cobertura.
 *
 *  3. **Grita, sin ponerse rojo**, cuántas columnas guardan datos personales que
 *     NO se pueden alcanzar desde una identidad. Son los casos en que una
 *     persona ejerce su derecho de acceso y el sistema no puede responderle
 *     automáticamente porque no tiene cuenta: su nombre entró como texto libre.
 *     Eso no se arregla con código —hace falta un procedimiento— así que ponerlo
 *     rojo enseñaría a ignorar la puerta. Es el mismo gesto que el gate
 *     `procedencia` de one-gamer: no detecta una mentira, impide el silencio.
 *
 * ─────────────────────────────────────────────── LO QUE ESTE CONTROL NO HACE
 *
 * No dice si algo cumple la ley. No hay aquí ningún juicio jurídico, y
 * `data/privacidad.md` avisa por qué: «un mapeo legal hecho por el agente puede
 * dar falsa seguridad». Verde aquí significa «el mapa está completo y al día»,
 * nunca «estamos en regla».
 *
 * Uso:
 *   node scripts/check-inventario-personal.mjs
 *   node scripts/check-inventario-personal.mjs --esquema <archivo>   (sin base)
 *
 * Con base necesita `PSQL_BIN`, `BASE` y `SUPERUSUARIO` —los mismos que la
 * puerta— y si no puede ver el esquema sale ROJO: un control que no puede medir
 * no tiene derecho a decir verde.
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const INVENTARIO_TS = join(
  RAIZ,
  "apps",
  "api",
  "src",
  "modules",
  "privacidad",
  "inventario-personal.ts",
);

// ───────────────────────────────────────────────── Leer la declaración (puro)

/**
 * Las entradas declaradas en el inventario.
 *
 * Se lee como TEXTO y no se importa, que es lo que hacen `check-boundaries` y
 * `check-paginacion` con el resto del código de la API: importar TypeScript
 * desde un guion `.mjs` obligaría a arrastrar un transpilador a la puerta.
 */
export function entradasDe(ts) {
  const bloque = /export const INVENTARIO[^=]*=\s*\[([\s\S]*?)\n\];/.exec(ts);
  if (!bloque) return [];
  const entradas = [];
  const re =
    /\{\s*tabla:\s*"([^"]+)",\s*columna:\s*"([^"]+)",\s*clase:\s*"([^"]+)",\s*alcance:\s*"([^"]+)"/g;
  for (const m of bloque[1].matchAll(re)) {
    entradas.push({ tabla: m[1], columna: m[2], clase: m[3], alcance: m[4] });
  }
  return entradas;
}

/** Los nombres de columna que la declaración considera «quien lo hizo». */
export function autoriaDe(ts) {
  const bloque = /export const COLUMNAS_DE_AUTORIA[^=]*=\s*\[([\s\S]*?)\];/.exec(ts);
  if (!bloque) return [];
  return [...bloque[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/**
 * El patrón, tal cual lo declara el inventario.
 *
 * Devolverlo como CADENA y no como RegExp es deliberado: así se puede meter en
 * el `~*` de PostgreSQL, que es donde tiene que aplicarse para que la búsqueda
 * la haga la base y no una lista de tablas escrita aquí.
 */
export function patronDe(ts) {
  const m = /export const PATRON_COLUMNA_PERSONAL\s*=\s*\n?\s*\/(.+?)\/[a-z]*;/.exec(ts);
  return m ? m[1] : null;
}

// ─────────────────────────────────────────────────────── El juicio (puro)

const CLASES = new Set(["titular", "actuacion", "operativo", "no-personal"]);
const ALCANCES = new Set(["por-identidad", "sin-identidad", "no-aplica"]);

/**
 * Lo que está mal. Sale ROJO.
 *
 * `descubiertas` son `{tabla, columna, origen}` con origen `fk` o `patron`.
 */
export function problemas({ descubiertas, entradas, autoria }) {
  const malos = [];
  const clave = (x) => `${x.tabla}.${x.columna}`;
  const porClave = new Map(entradas.map((e) => [clave(e), e]));
  const vistas = new Set(descubiertas.map(clave));
  const esAutoria = (d) => d.origen === "fk" && autoria.includes(d.columna);

  // 1. Todo lo que el esquema tiene, classificado.
  for (const d of descubiertas) {
    const declarada = porClave.get(clave(d));
    if (!declarada && !esAutoria(d)) {
      malos.push(
        `${clave(d)} guarda o apunta a un dato personal (${d.origen}) y no está ` +
          `clasificada en el inventario. Añade una entrada o, si es autoría, su ` +
          `nombre de columna a COLUMNAS_DE_AUTORIA.`,
      );
      continue;
    }
    // 3. Dos fuentes de verdad para la misma columna es una de más.
    if (declarada && esAutoria(d)) {
      malos.push(
        `${clave(d)} está declarada a mano Y cubierta por la regla de autoría. ` +
          `Elige una: dos fuentes de verdad se contradicen el día que cambie una.`,
      );
    }
    // 4. Una llave foránea a una persona no puede ser «no-personal».
    if (declarada && d.origen === "fk" && declarada.clase === "no-personal") {
      malos.push(
        `${clave(d)} tiene llave foránea a una persona y está clasificada como ` +
          `no-personal. Por construcción lo es.`,
      );
    }
  }

  // 2. Nada muerto en el inventario.
  for (const e of entradas) {
    if (!vistas.has(clave(e))) {
      malos.push(
        `${clave(e)} está en el inventario y el esquema no la tiene. Una entrada ` +
          `muerta se lee como cobertura: bórrala o corrige el nombre.`,
      );
    }
  }

  // 5. Clases y alcances del catálogo, y coherentes entre sí.
  for (const e of entradas) {
    if (!CLASES.has(e.clase)) malos.push(`${clave(e)}: clase desconocida «${e.clase}».`);
    if (!ALCANCES.has(e.alcance)) malos.push(`${clave(e)}: alcance desconocido «${e.alcance}».`);
    if (e.clase === "no-personal" && e.alcance !== "no-aplica") {
      malos.push(`${clave(e)}: si no es personal, su alcance es «no-aplica».`);
    }
    if (e.clase !== "no-personal" && e.alcance === "no-aplica") {
      malos.push(`${clave(e)}: es un dato personal, así que su alcance no es «no-aplica».`);
    }
  }

  return malos;
}

/** Lo que falta y no es culpa del código. Sale VERDE y RUIDOSO. */
export function avisos({ entradas }) {
  const fuera = entradas.filter((e) => e.alcance === "sin-identidad");
  const dichos = [];
  if (fuera.length > 0) {
    dichos.push(
      `${fuera.length} columnas guardan datos personales que NO se alcanzan desde ` +
        `ninguna identidad. Una persona sin cuenta que ejerza su derecho de acceso ` +
        `NO puede ser atendida automáticamente:`,
    );
    for (const e of fuera) dichos.push(`    · ${e.tabla}.${e.columna}`);
    dichos.push(
      `  Hace falta un procedimiento por nombre o correo, y hoy NO existe ` +
        `(P-04: validación legal + responsable).`,
    );
  }
  return dichos;
}

// ─────────────────────────────────────────────────── Ver el esquema (impuro)

const SQL = (patron) => `
SELECT DISTINCT 'fk' AS origen,
       c.conrelid::regclass::text AS tabla,
       a.attname AS columna
  FROM pg_constraint c
  JOIN unnest(c.conkey) k ON true
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k
 WHERE c.contype = 'f'
   AND c.connamespace = 'public'::regnamespace
   AND c.confrelid IN ('person'::regclass, 'vt_identity'::regclass)
UNION
SELECT DISTINCT 'patron', table_name, column_name
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND column_name ~* '${patron.replace(/'/g, "''")}'
UNION
SELECT DISTINCT 'comentario', c.relname, a.attname
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public'
   AND c.relkind = 'r'
   AND a.attnum > 0
   AND NOT a.attisdropped
   AND col_description(a.attrelid, a.attnum) ~* 'dato personal'
 ORDER BY 2, 3;
`;

/** Pide el esquema a la base. Sin shell: `PSQL_BIN` puede traer varias palabras. */
function descubrirEnLaBase(patron) {
  const psql = (process.env.PSQL_BIN || "psql").trim().split(/\s+/);
  const base = process.env.BASE || "vt_ci";
  const superusuario = process.env.SUPERUSUARIO || "postgres";
  const salida = execFileSync(
    psql[0],
    [...psql.slice(1), "-U", superusuario, "-d", base, "-q", "-tA", "-F", "|"],
    { input: SQL(patron), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  );
  return filasDe(salida);
}

/** Convierte la salida de psql en filas. Pura, y por eso se puede probar. */
export function filasDe(texto) {
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split("|"))
    .filter((p) => p.length === 3)
    .map(([origen, tabla, columna]) => ({ origen, tabla, columna }));
}

// ────────────────────────────────────────────────────────────────── Ejecución

function principal() {
  const ts = readFileSync(INVENTARIO_TS, "utf8");
  const entradas = entradasDe(ts);
  const autoria = autoriaDe(ts);
  const patron = patronDe(ts);

  if (entradas.length === 0 || autoria.length === 0 || !patron) {
    console.error(
      "✗ No se pudo leer el inventario. ¿Cambió la forma de " +
        "apps/api/src/modules/privacidad/inventario-personal.ts?",
    );
    console.error(
      `  entradas=${entradas.length} autoria=${autoria.length} patron=${patron ? "sí" : "no"}`,
    );
    process.exit(1);
  }

  const i = process.argv.indexOf("--esquema");
  let descubiertas;
  if (i !== -1) {
    const ruta = process.argv[i + 1];
    if (!ruta || !existsSync(ruta)) {
      console.error(`✗ --esquema necesita un archivo que exista. Recibido: ${ruta}`);
      process.exit(1);
    }
    descubiertas = filasDe(readFileSync(ruta, "utf8"));
  } else {
    try {
      descubiertas = descubrirEnLaBase(patron);
    } catch (e) {
      console.error("✗ No se pudo leer el esquema de la base, así que no hay veredicto.");
      console.error("  Este control mide contra el esquema VIVO a propósito: un inventario");
      console.error("  contrastado contra un documento diría verde para siempre.");
      console.error(`  PSQL_BIN=${process.env.PSQL_BIN || "(psql del PATH)"}`);
      console.error(`  BASE=${process.env.BASE || "vt_ci"}`);
      console.error(`  ${String(e.stderr || e.message).trim().split("\n")[0]}`);
      process.exit(1);
    }
  }

  if (descubiertas.length === 0) {
    console.error("✗ El esquema no devolvió ni una columna. Eso no es un inventario limpio:");
    console.error("  es una consulta que no llegó a la base o una base sin migrar.");
    process.exit(1);
  }

  const malos = problemas({ descubiertas, entradas, autoria });
  const fk = descubiertas.filter((d) => d.origen === "fk").length;
  const pat = descubiertas.filter((d) => d.origen === "patron").length;
  const com = descubiertas.filter((d) => d.origen === "comentario").length;

  console.log(
    `Inventario de datos personales: ${entradas.length} entradas declaradas, ` +
      `${autoria.length} nombres de autoría.`,
  );
  console.log(
    `Esquema vivo: ${fk} columnas con llave foránea a una persona, ${pat} por nombre, ` +
      `${com} declaradas en un COMMENT.`,
  );

  if (malos.length > 0) {
    console.error(`\n✗ ${malos.length} problema(s):`);
    for (const m of malos) console.error(`  · ${m}`);
    process.exit(1);
  }

  console.log("✓ El mapa está completo y al día. Esto NO dice que se cumpla la ley 21.719:");
  console.log("  la validación jurídica es P-04 y es de un abogado.");

  /*
   * El aviso va AL FINAL, y no es estética: `paso()` de la puerta imprime, en
   * verde, únicamente la ÚLTIMA línea de la salida (`${salida##*$'\n'}`). Un
   * grito colocado en el medio no llega a quien mira la puerta correr, que es
   * exactamente el silencio que este control existe para romper.
   */
  const ruidos = avisos({ entradas });
  if (ruidos.length > 0) {
    console.log("");
    console.log(`  ⚠ ${ruidos[0]}`);
    for (const r of ruidos.slice(1)) console.log(r);
    const fuera = entradas.filter((e) => e.alcance === "sin-identidad").length;
    console.log(
      `⚠ ${fuera} columnas con datos personales que NO se alcanzan por identidad: ` +
        `sin procedimiento manual, el derecho de acceso no se puede servir a quien no tiene cuenta.`,
    );
  }
}

if (process.argv[1] && process.argv[1].endsWith("check-inventario-personal.mjs")) {
  principal();
}
