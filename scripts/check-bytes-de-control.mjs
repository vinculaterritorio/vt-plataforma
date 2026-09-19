#!/usr/bin/env node
/**
 * Prohíbe bytes de control crudos dentro del código fuente.
 *
 * **Por qué existe.** `apps/web/src/services/ai.ts` llevaba un byte NUL literal
 * dentro de una cadena —el centinela con el que se agrupan las filas sin
 * agente—. Funcionaba: la cadena vale lo mismo escrita `\u0000`. Lo que no
 * funcionaba era todo lo demás. Para `grep` un archivo con un NUL es binario, y
 * en vez de sus líneas responde «Binary file … matches». El día que se trazaron
 * los 125 requisitos de ANX-08 contra el repositorio, ese archivo se saltó
 * entero y `VT-M12-RF-011` salió como «no citado en ninguna parte» sin que nada
 * avisara. Un control de texto que no puede leer un archivo no dice que no
 * pudo: dice que no encontró nada, que es la respuesta equivocada más creíble.
 *
 * Se permiten los tres de siempre: tabulador, salto de línea y retorno de carro.
 * Cualquier otro se escribe ESCAPADO, que vale lo mismo y se puede leer.
 *
 * **Y un SEGUNDO barrido, por caracteres (19-09-2026).** El de arriba mira BYTES
 * menores que 0x20, lo que deja fuera POR CONSTRUCCIÓN a los invisibles de Unicode:
 * U+FEFF son los bytes EF BB BF, todos por encima de 0x20. Medido: se metió un
 * U+FEFF en mitad de `const limpio = texto` y este control dijo «sin bytes de
 * control», exit 0.
 *
 * No son más benignos que un NUL: son peores. Un NUL al menos vuelve el archivo
 * «binario» y grep lo dice en voz alta. Un U+FEFF en medio de una palabra no se ve,
 * no cambia nada visible, y parte un identificador o rompe una comparación. Y en un
 * literal es todavía peor: la línea 108 de `exports.controller.ts` se LEÍA como
 * `Buffer.from("" + csv)` —una cadena vacía— cuando de verdad llevaba dentro el BOM
 * que Excel necesita. Quien pase por ahí a limpiar «esa concatenación absurda»
 * rompe la exportación sin tocar nada que se vea.
 *
 * La regla no prohíbe el carácter: obliga a DELETREARLO. Escrito `\uFEFF` vale lo
 * mismo y se lee. La única excepción es el PRIMER carácter del archivo, que es donde
 * significa lo que dice su nombre; ahí no se pone rojo, se cuenta y se dice.
 *
 * Descendiente directo de la misma lección que dejó escrita `escapes mutilados`:
 * un `\b` escrito por un script se convierte en byte de control y el test queda
 * verde sin medir nada.
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, relative, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

const NO_MIRAR = new Set([
  "node_modules", ".git", ".next", ".turbo", "dist", "build",
  "coverage", "test-results", "playwright-report", "__pycache__",
]);

// Sólo texto que alguien lee o greperea. Un .png con bytes de control es normal.
const EXTENSIONES = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|sql|json|md|css|scss|yml|yaml|sh|txt|html)$/i;

/** Permitidos: 0x09 tab, 0x0A salto, 0x0D retorno. */
const permitido = (b) => b === 0x09 || b === 0x0a || b === 0x0d;
const esControl = (b) => (b < 0x20 && !permitido(b)) || b === 0x7f;

const NOMBRE = { 0x00: "NUL", 0x07: "BEL", 0x08: "BS (retroceso)", 0x0b: "VT", 0x0c: "FF", 0x1b: "ESC", 0x7f: "DEL" };

/**
 * Los invisibles de Unicode. El valor es su nombre, para poder decirlo.
 *
 * Medido sobre el repositorio ENTERO antes de añadirlos: de los siete, sólo U+FEFF
 * aparece —cinco veces, cuatro de ellas como primer carácter de su archivo— y los
 * otros seis están a cero. Esta lista no pide arreglar nada existente salvo esa
 * quinta: impide que entre la siguiente.
 *
 * Las claves van ESCAPADAS y no con el carácter dentro. Se escribieron con el
 * carácter en el primer intento y este mismo control las cazó, que es la
 * demostración más corta de por qué existe.
 */
export const INVISIBLES = new Map([
  ["\uFEFF", "U+FEFF marca de orden de bytes / espacio de ancho cero"],
  ["\u200B", "U+200B espacio de ancho cero"],
  ["\u200C", "U+200C no-juntador de ancho cero"],
  ["\u200D", "U+200D juntador de ancho cero"],
  ["\u2060", "U+2060 juntador de palabras"],
  ["\u180E", "U+180E separador de vocales mongol"],
  ["\u00A0", "U+00A0 espacio duro"],
]);

/**
 * Los invisibles de un texto, con línea y columna. Pura, y por eso se prueba.
 *
 * `alPrincipio` marca el carácter en la posición 0 en vez de omitirlo: quien llama
 * decide si lo cuenta o se pone rojo, y así la función no esconde nada.
 */
export function invisiblesDe(texto) {
  const encontrados = [];
  let linea = 1;
  let inicioDeLinea = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === "\n") {
      linea++;
      inicioDeLinea = i + 1;
      continue;
    }
    const nombre = INVISIBLES.get(c);
    if (!nombre) continue;
    encontrados.push({ linea, columna: i - inicioDeLinea + 1, nombre, alPrincipio: i === 0 });
  }
  return encontrados;
}

/*
 * EL UNIVERSO SE LEE DE GIT, NO DEL DISCO — 19-09-2026.
 *
 * Antes era un paseo recursivo con una lista de nombres a saltar, y esa lista se
 * quedó corta en cuanto aparecieron `.next-live`, `.next-verify` y `.next-vivo`.
 * Medido: el barrido por caracteres encontró 16 invisibles en los polyfills que
 * genera Next —artefactos que `.gitignore` declara en su línea 54, sin versionar—
 * y el control se habría puesto rojo por código que no es de este repositorio.
 *
 * `git ls-files -co --exclude-standard` lista lo rastreado MÁS lo nuevo sin
 * `git add` —el trabajo a medias sigue revisándose— y deja fuera lo ignorado. Es la
 * misma corrección que `check-trazabilidad.mjs` ya se hizo a sí mismo, y por el
 * mismo motivo: el conteo pasa a ser función del commit y del `.gitignore`, no del
 * directorio donde caiga la corrida.
 */
function archivos() {
  const salida = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
    cwd: RAIZ,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return salida
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => join(RAIZ, r))
    .filter((ruta) => EXTENSIONES.test(ruta) && existsSync(ruta));
}

/*
 * El trabajo va dentro de `principal()` y sólo corre si a este archivo se le llama
 * por su nombre. Sin esto, IMPORTARLO desde una prueba ejecuta el barrido entero y
 * termina con `process.exit(1)`: la suite moría antes del primer `assert`, medido
 * el 19-09-2026. Mismo gesto que `check-territorio.mjs`.
 */
function principal() {
  const hallazgos = [];
  /** Marcas de orden de bytes al PRINCIPIO: permitidas, contadas y dichas. */
  const marcasAlPrincipio = [];
  const revisados = archivos();

  for (const archivo of revisados) {
    const bytes = readFileSync(archivo);
    let linea = 1;
    let inicioDeLinea = 0;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0x0a) { linea++; inicioDeLinea = i + 1; continue; }
      if (!esControl(bytes[i])) continue;
      const b = bytes[i];
      const nombre = NOMBRE[b] || "0x" + b.toString(16).padStart(2, "0");
      hallazgos.push(
        `${relative(RAIZ, archivo).split("\\").join("/")}:${linea}:${i - inicioDeLinea + 1}  byte ${nombre}`
      );
    }

    /*
     * Segundo barrido, por CARACTERES. El de arriba no puede verlos: sus bytes están
     * todos por encima de 0x20. Se decodifica como UTF-8, que es lo que el
     * repositorio es.
     */
    const rel = relative(RAIZ, archivo).split(sep).join("/");
    for (const h of invisiblesDe(bytes.toString("utf8"))) {
      const donde = `${rel}:${h.linea}:${h.columna}`;
      if (h.alPrincipio) marcasAlPrincipio.push(donde);
      else hallazgos.push(`${donde}  ${h.nombre} — invisible: escríbelo escapado`);
    }
  }

  if (hallazgos.length) {
    console.error("Bytes de control crudos en el código fuente.\n");
    for (const h of hallazgos) console.error("  ✗ " + h);
    console.error(
      "\nEscríbelos escapados. Un archivo con uno de estos bytes es «binario» para" +
      "\ngrep y para casi toda herramienta de texto: los controles que lo recorran" +
      "\nno fallarán, simplemente no lo verán."
    );
    console.error(`\n${hallazgos.length} byte(s) de control en ${revisados.length} archivo(s) revisado(s).`);
    process.exit(1);
  }

  console.log(`Sin bytes de control ni invisibles: ${revisados.length} archivos revisados.`);
  if (marcasAlPrincipio.length) {
    /*
     * Verde y ruidoso, no rojo: al principio de un archivo, una marca de orden de
     * bytes significa lo que dice su nombre y no rompe nada. Pero se cuenta, porque
     * son archivos que empiezan con tres bytes que nadie ve y que alguna herramienta
     * tratará distinto.
     */
    console.log(`  ⚠ ${marcasAlPrincipio.length} archivo(s) empiezan con marca de orden de bytes:`);
    for (const d of marcasAlPrincipio) console.log(`      · ${d}`);
  }

}

const invocado =
  process.argv[1] && process.argv[1].endsWith("check-bytes-de-control.mjs");
if (invocado) {
  principal();
}
