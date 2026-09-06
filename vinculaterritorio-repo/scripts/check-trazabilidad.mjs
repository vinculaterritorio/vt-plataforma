#!/usr/bin/env node
/**
 * Cada requisito de ANX-08 está citado en el código, o declarado con el motivo
 * medido de por qué no lo está. No hay tercera opción.
 *
 * **Por qué hace falta.** Hasta el 06-09-2026 la respuesta a «¿cuánto falta?»
 * salía de leer documentos de gobernanza, y los documentos decían más de lo que
 * el código sostenía. Al contrastarlos por primera vez contra la hoja congelada
 * aparecieron trece requisitos sin una sola cita en el código, ocho de ellos P0
 * —y de esos, cinco estaban implementados y sólo les faltaba el identificador
 * escrito entero: `VT-M05-RF-011` figuraba como ausente y la postulación ya
 * podía colgar de un proyecto desde hacía días—.
 *
 * **La cita tiene que estar en el código.** Una cita en `gobernanza/` o en un
 * CSV de planificación no ata nada: son los documentos que ya dijeron de más.
 * Sólo cuenta lo que está dentro del monorepo —migraciones, servicios, guardas,
 * pantallas y pruebas—, que es lo que se ejecuta.
 *
 * **El archivo de declaraciones no cuenta como cita.** Se descubrió escribiéndolo:
 * declarar un requisito lo hacía desaparecer de la lista de no citados, y el
 * control se volvía una máquina de taparse a sí misma.
 *
 * **Se pone rojo por los dos lados.** Por lo que falta, y por lo que sobra: una
 * declaración de un requisito que ya está citado es una declaración caducada, y
 * caduca sola. Así la lista sólo puede encoger, y cero declaraciones es el final
 * del proyecto, medido y no opinado.
 *
 * Depende de `check-bytes-de-control.mjs`: un archivo con un byte de control es
 * binario para las herramientas de texto y su contenido no se ve. Es exactamente
 * como este barrido se equivocó la primera vez.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { requisitosDeAnx08 } from "./lee-anx08.mjs";
import { SIN_CITAR, CITADOS_FUERA_DE_ANX08 } from "./trazabilidad-declarada.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const ANX08 = join(
  RAIZ, "..", "definicion", "02_Baseline_Controlado", "Anexos",
  "VinculaTerritorio_DMR_V1_0_Baseline_Annexes",
  "ANX-08_VinculaTerritorio_Catalogo_Modulos_Funcionalidades_V1_0_Baseline.xlsx",
);

const NO_MIRAR = new Set([
  "node_modules", ".git", ".next", ".turbo", "dist", "build",
  "coverage", "test-results", "playwright-report", "__pycache__",
]);
const EXTENSIONES = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|sql|json|md|css|yml|yaml|sh|html|txt)$/i;
const NO_ES_CITA = new Set([join(RAIZ, "scripts", "trazabilidad-declarada.mjs")]);

// Acepta la forma abreviada "VT-M10-RF-007/008", que sí es una cita de las dos.
const RE_CITA = /VT-M(\d{2})-RF-(\d{3})((?:\/\d{3})*)/g;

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
    else if (EXTENSIONES.test(p) && !NO_ES_CITA.has(p)) out.push(p);
  }
  return out;
}

const requisitos = requisitosDeAnx08(ANX08);
const revisados = archivos(RAIZ);
if (revisados.length === 0) {
  console.error("cero archivos revisados: el barrido no midió nada");
  process.exit(1);
}

/** id -> archivos donde aparece. */
const citas = new Map();
for (const archivo of revisados) {
  const texto = readFileSync(archivo, "utf8");
  for (const [, mod, num, extra] of texto.matchAll(RE_CITA)) {
    const ids = [`VT-M${mod}-RF-${num}`];
    for (const n of extra.split("/").filter(Boolean)) ids.push(`VT-M${mod}-RF-${n}`);
    for (const id of ids) {
      if (!citas.has(id)) citas.set(id, new Set());
      citas.get(id).add(relative(RAIZ, archivo).split("\\").join("/"));
    }
  }
}

const declarados = new Map(SIN_CITAR.map((d) => [d.id, d]));
const discrepancias = new Map(CITADOS_FUERA_DE_ANX08.map((d) => [d.id, d]));
const problemas = [];

for (const [id, q] of requisitos) {
  const citado = citas.has(id);
  const declarado = declarados.has(id);
  if (!citado && !declarado) {
    problemas.push(`${id} (${q.prioridad}) «${q.titulo}» — sin una sola cita en el código y sin declarar. Cítalo donde esté implementado, o declara en scripts/trazabilidad-declarada.mjs por qué no lo está.`);
  }
  if (citado && declarado) {
    problemas.push(`${id} — declarado como no citado, pero está citado en ${[...citas.get(id)].join(", ")}. La declaración caducó: bórrala.`);
  }
}
for (const id of declarados.keys()) {
  if (!requisitos.has(id)) problemas.push(`${id} — declarado y no existe en ANX-08 hoja 4.`);
}
for (const id of citas.keys()) {
  if (requisitos.has(id) || discrepancias.has(id)) continue;
  problemas.push(`${id} — citado en ${[...citas.get(id)].join(", ")} y NO existe en ANX-08 hoja 4. Si es una contradicción de la línea base, decláralo en CITADOS_FUERA_DE_ANX08 con su motivo.`);
}
for (const id of discrepancias.keys()) {
  if (requisitos.has(id)) problemas.push(`${id} — declarado como ausente de ANX-08 y sí está en la hoja 4. Bórralo de CITADOS_FUERA_DE_ANX08.`);
  else if (!citas.has(id)) problemas.push(`${id} — declarado como discrepancia y ya no lo cita nadie. Bórralo de CITADOS_FUERA_DE_ANX08.`);
}

const citadosCongelados = [...requisitos.keys()].filter((id) => citas.has(id));
const p0 = [...requisitos.values()].filter((q) => q.prioridad === "P0");
const p0SinCitar = p0.filter((q) => !citas.has(q.id));

if (problemas.length) {
  console.error("Trazabilidad contra ANX-08:\n");
  for (const p of problemas) console.error("  ✗ " + p);
  console.error(`\n${problemas.length} problema(s) de trazabilidad.`);
  process.exit(1);
}

console.log(
  `${requisitos.size} requisitos en ANX-08 · ${citadosCongelados.length} citados en el código · ` +
  `${declarados.size} declarados con motivo · P0: ${p0.length - p0SinCitar.length}/${p0.length} citados · ` +
  `${revisados.length} archivos revisados`
);
