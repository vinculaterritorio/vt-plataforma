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
 * Descendiente directo de la misma lección que dejó escrita `escapes mutilados`:
 * un `\b` escrito por un script se convierte en byte de control y el test queda
 * verde sin medir nada.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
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

function archivos(dir) {
  let out = [];
  let entradas;
  try { entradas = readdirSync(dir); } catch { return out; }
  for (const e of entradas) {
    if (NO_MIRAR.has(e)) continue;
    const p = join(dir, e);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) out = out.concat(archivos(p));
    else if (EXTENSIONES.test(p)) out.push(p);
  }
  return out;
}

const hallazgos = [];
const revisados = archivos(RAIZ);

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

console.log(`Sin bytes de control: ${revisados.length} archivos de texto revisados.`);
