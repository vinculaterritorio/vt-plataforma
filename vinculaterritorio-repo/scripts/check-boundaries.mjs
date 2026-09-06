#!/usr/bin/env node
/**
 * Hace cumplir la regla de dependencias del ADR-001.
 *
 * Los módulos de dominio sólo se comunican por contratos publicados.
 *
 * Y VT-NFR-MAIN-001, «diseñar modularidad mantenible y bajo acoplamiento
 * innecesario»: el acoplamiento no se vigila leyendo, se vigila con esto. Un
 * módulo que importa el interior de otro pone la puerta en rojo.
 *
 * Y por eso esto es también VT-CORE-RF-003, «reutilizar objetos canónicos
 * compartidos y evitar duplicación entre módulos»: la regla que lo hace cierto
 * no es una convención, es este guion poniéndose rojo. El caso que lo enseña es
 * `challenge_taxonomy` (migración 0036), que clasifica un desafío con el MISMO
 * vocabulario que una capacidad —reutiliza `capability_taxonomy` de 0013— en vez
 * de plantar un árbol paralelo.
 * Prohibido: importar el interior de otro módulo (apps/api/src/modules/<otro>/...).
 * Permitido: @vt/contracts y los paquetes compartidos.
 *
 * Se ejecuta en el job `lint` de cada Pull Request.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// T03-F2: URL.pathname en win32 produce "/F:/..." y el check pasaba en vacío
// (0 módulos revisados). fileURLToPath resuelve la ruta real en ambos SO.
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODULOS = join(RAIZ, "apps/api/src/modules");
const IMPORT_RE = /(?:import|from|require\()\s*['"]([^'"]+)['"]/g;

function archivos(dir) {
  let out = [];
  let entradas;
  try { entradas = readdirSync(dir); } catch { return out; }
  for (const e of entradas) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out = out.concat(archivos(p));
    else if (/\.(ts|tsx|mts)$/.test(p)) out.push(p);
  }
  return out;
}

const infracciones = [];
let modulos = [];
try { modulos = readdirSync(MODULOS).filter(m => statSync(join(MODULOS, m)).isDirectory()); } catch {}

for (const modulo of modulos) {
  for (const archivo of archivos(join(MODULOS, modulo))) {
    const src = readFileSync(archivo, "utf8");
    for (const [, spec] of src.matchAll(IMPORT_RE)) {
      // Import relativo que sale del módulo hacia otro módulo hermano.
      const m = spec.match(/(?:\.\.\/)+modules\/([a-z0-9-]+)\//i)
             || spec.match(/^@\/modules\/([a-z0-9-]+)\//i);
      if (m && m[1] !== modulo) {
        infracciones.push(`${relative(RAIZ, archivo)} → importa el interior de "${m[1]}" (${spec})`);
      }
    }
  }
}

if (infracciones.length) {
  console.error("ADR-001: los módulos sólo pueden comunicarse por @vt/contracts.\n");
  for (const i of infracciones) console.error("  ✗ " + i);
  console.error(`\n${infracciones.length} infracción(es) de frontera.`);
  process.exit(1);
}
console.log(`ADR-001 verificado: ${modulos.length} módulo(s) revisado(s), sin cruces de frontera.`);
