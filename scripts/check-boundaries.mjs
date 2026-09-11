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
 * ─────────────────────────────────────────── EL AGUJERO QUE TENÍA, 07-09-2026
 *
 * Hasta hoy este guion sólo miraba rutas que contuvieran «modules/». Y un módulo
 * NO escribe eso para importar a su vecino: escribe «../audit/audit.service»,
 * porque ya está dentro de «modules/». El resultado es que la línea «ADR-001
 * verificado, sin cruces de frontera» llevaba meses saliendo verde con QUINCE
 * aristas entre módulos en el repositorio.
 *
 * Apareció de la peor forma posible: al mover una constante entre dos módulos,
 * el guion dijo que no había cruces y sí lo había. No lo reportó nadie; lo dejó
 * pasar en silencio, que es lo que hace un control roto.
 *
 * Ahora se miran las tres formas. Y como quince aristas no se deshacen en una
 * noche, hay una lista explícita de las que existen, cada una con su motivo, y
 * un trinquete: sólo puede bajar.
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

/**
 * Las aristas entre módulos que ya existen, con su motivo. **Sólo encoge.**
 *
 * Añadir algo aquí es una decisión que se escribe; olvidarse de mirar la
 * frontera no lo es. Cuando una desaparezca se quita de la lista, y el guion se
 * pone rojo si se queda declarada sin usarse: una lista que no encoge deja de
 * significar nada.
 */
const PUBLICADAS = new Map([
  [
    "agreements -> audit",
    "el escritor de la bitácora. Trece módulos lo usan, y ninguno puede escribir " +
      "un evento por su cuenta sin duplicar el contrato de detail que impone la " +
      "migración 0040. El sitio correcto es un paquete compartido, y mover trece " +
      "llamadas es un cambio con su propio commit y su propia revisión",
  ],
  ["capabilities -> audit", "lo mismo"],
  ["exports -> audit", "lo mismo"],
  ["funding -> audit", "lo mismo"],
  ["internships -> audit", "lo mismo"],
  ["knowledge -> audit", "lo mismo"],
  ["matching -> audit", "lo mismo"],
  ["meetings -> audit", "lo mismo"],
  ["organizations -> audit", "lo mismo"],
  ["projects -> audit", "lo mismo"],
  ["training -> audit", "lo mismo"],
  [
    "challenges -> needs",
    "ES_UUID, una expresión regular de cuatro líneas. Deuda pequeña y vieja: el " +
      "sitio correcto es un módulo compartido, y se arregla el día que alguien " +
      "toque ese archivo por otro motivo",
  ],
]);

/**
 * Trinquete: aristas admitidas hoy. Sólo baja, y se baja quitándolas.
 *
 * Empezó en 14 y bajó a 12 en el mismo commit: dos de las que declaré —needs y
 * challenges hacia audit— NO existían. Esos dos módulos escriben la bitácora
 * con su propio ayudante local. El guion las reportó como declaradas y sin usar,
 * que es la mitad que impide que esta lista se convierta en un cajón.
 */
const ARISTAS_MAXIMAS = 12;

const usadas = new Set();
const infracciones = [];
let modulos = [];
try { modulos = readdirSync(MODULOS).filter(m => statSync(join(MODULOS, m)).isDirectory()); } catch {}

/** Qué nombres son módulos de verdad: sin esto, «../db/pool» parecería uno. */
const MODULOS_CONOCIDOS = new Set(modulos);

for (const modulo of modulos) {
  for (const archivo of archivos(join(MODULOS, modulo))) {
    const src = readFileSync(archivo, "utf8");
    for (const [, spec] of src.matchAll(IMPORT_RE)) {
      // Tres formas de escribir lo mismo:
      //   ../../modules/otro/x  y  @/modules/otro/x   (desde fuera de modules/)
      //   ../otro/x                                   (desde DENTRO de modules/)
      // La tercera es la que se escapaba, y es justo la que un módulo usa.
      const m =
        spec.match(/(?:\.\.\/)+modules\/([a-z0-9-]+)\//i) ||
        spec.match(/^@\/modules\/([a-z0-9-]+)\//i) ||
        spec.match(/^\.\.\/([a-z0-9-]+)\//i);
      if (m && m[1] !== modulo && MODULOS_CONOCIDOS.has(m[1])) {
        const arista = `${modulo} -> ${m[1]}`;
        if (PUBLICADAS.has(arista)) {
          usadas.add(arista);
        } else {
          infracciones.push(`${relative(RAIZ, archivo)} → importa el interior de "${m[1]}" (${spec})`);
        }
      }
    }
  }
}

if (PUBLICADAS.size > ARISTAS_MAXIMAS) {
  console.error(
    `La lista de aristas publicadas tiene ${PUBLICADAS.size} y el tope es ${ARISTAS_MAXIMAS}. ` +
      "Ese número sólo baja: si hace falta una arista nueva, primero se quita otra.",
  );
  process.exit(1);
}

if (infracciones.length) {
  console.error("ADR-001: los módulos sólo pueden comunicarse por @vt/contracts.\n");
  for (const i of infracciones) console.error("  ✗ " + i);
  console.error(`\n${infracciones.length} infracción(es) de frontera.`);
  process.exit(1);
}
const muertas = [...PUBLICADAS.keys()].filter((a) => !usadas.has(a));
if (muertas.length) {
  console.error("Estas aristas estan declaradas y ya no existen.");
  console.error("Quitalas de PUBLICADAS y baja ARISTAS_MAXIMAS: una lista que no");
  console.error("encoge deja de significar nada.");
  for (const a of muertas) console.error("  · " + a);
  process.exit(1);
}

console.log(
  `ADR-001 verificado: ${modulos.length} módulo(s) revisado(s), sin cruces nuevos ` +
    `(${usadas.size} aristas publicadas en uso, tope ${ARISTAS_MAXIMAS}).`,
);
