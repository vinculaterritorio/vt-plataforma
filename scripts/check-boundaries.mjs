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
 * Desde entonces hay una lista explícita de las aristas que existen, cada una
 * con su motivo, y un trinquete: sólo puede bajar.
 *
 * ─────────────────────── EL SEGUNDO AGUJERO DE LA MISMA FAMILIA, 14-09-2026
 *
 * El arreglo del 07-09 cambió una regex por tres, y tres regex siguen midiendo
 * la ORTOGRAFÍA del import, no a dónde lleva. Tres formas de escribir lo mismo
 * seguían pasando en silencio, probadas plantando fugas reales en el árbol:
 *
 *   · `../../audit/audit.service` — desde un SUBDIRECTORIO dentro del módulo.
 *     La tercera regex exigía exactamente un `../`. Hoy los 68 archivos viven
 *     en la raíz de su módulo y por eso no había explotación; el día que
 *     alguien ordene un módulo en carpetas, la ceguera se estrenaba sola.
 *   · `../audit` — el barril del vecino, sin barra final. Las regex exigían
 *     la barra.
 *   · `@/modules/audit` — el alias, también sin barra.
 *
 * Por eso la detección ya no es una ortografía: se RESUELVE la ruta como la
 *resolvería Node —contra el directorio del archivo que importa, con
 * `path.posix`, que se comporta igual en Windows y en Linux; T03-F2 ya enseñó
 * que este guion corría a ciegas en win32 por una diferencia de plataforma— y
 * se pregunta dónde aterriza. Da igual con cuántos `../` o con qué alias se
 * escriba: si aterriza en `modules/<otro>`, es una arista.
 *
 * El detector es una función pura y exportada, y sus casos —los tres agujeros
 * incluidos— viven en `scripts/pruebas/check-boundaries.test.mjs`. Sobre el
 * árbol real, el cambio es neutro y está medido: las mismas 12 aristas, cero
 * nuevas, cero falsos positivos, y `ARISTAS_MAXIMAS` no se toca — ese número
 * sólo baja, y bajarlo es del dueño.
 *
 * Se ejecuta en el job `lint` de cada Pull Request.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, dirname, basename, posix } from "node:path";
import { fileURLToPath } from "node:url";

// T03-F2: URL.pathname en win32 produce "/F:/..." y el check pasaba en vacío
// (0 módulos revisados). fileURLToPath resuelve la ruta real en ambos SO.
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(RAIZ, "apps/api/src");
const MODULOS = join(SRC, "modules");
const IMPORT_RE = /(?:import|from|require\()\s*['"]([^'"]+)['"]/g;

/**
 * A qué módulo ajeno lleva un import, o null si no cruza ninguna frontera.
 *
 * `archivo` es la ruta del archivo que importa, relativa a `apps/api/src` y en
 * cualquier separador (se normaliza aquí: en win32 `relative()` devuelve
 * barras invertidas, y ésa es exactamente la clase de diferencia que ya dejó a
 * este guion ciego una vez). `spec` es el texto del import tal como está
 * escrito. `conocidos` es el conjunto de módulos reales: sin él, `../db/pool`
 * parecería un cruce hacia un módulo llamado «db».
 *
 * Pura a propósito: no toca el disco, así que sus casos se prueban con rutas
 * sintéticas sin plantar fugas en el árbol de trabajo.
 */
export function moduloDestino(archivo, spec, conocidos) {
  const ruta = archivo.replace(/\\/g, "/");
  const propio = /^modules\/([^/]+)\//.exec(ruta)?.[1] ?? null;

  let objetivo;
  if (spec.startsWith("@/")) {
    // El alias apunta a la raíz de src, que es contra lo que ya es relativa `ruta`.
    objetivo = spec.slice(2);
  } else if (spec.startsWith(".")) {
    objetivo = posix.join(posix.dirname(ruta), spec);
  } else {
    // Paquete (@vt/contracts, nestjs, node:*): no es una frontera nuestra.
    return null;
  }

  // `(?:\/|$)`: el barril del vecino («../audit», sin barra) también es cruzar.
  const m = /^modules\/([^/]+)(?:\/|$)/.exec(posix.normalize(objetivo));
  if (!m) return null;
  const destino = m[1];
  if (destino === propio || !conocidos.has(destino)) return null;
  return destino;
}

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

function principal() {
  const usadas = new Set();
  const infracciones = [];
  let modulos = [];
  try { modulos = readdirSync(MODULOS).filter(m => statSync(join(MODULOS, m)).isDirectory()); } catch {}

  /** Qué nombres son módulos de verdad: sin esto, «../db/pool» parecería uno. */
  const MODULOS_CONOCIDOS = new Set(modulos);

  for (const modulo of modulos) {
    for (const archivo of archivos(join(MODULOS, modulo))) {
      const rel = relative(SRC, archivo);
      const src = readFileSync(archivo, "utf8");
      for (const [, spec] of src.matchAll(IMPORT_RE)) {
        const destino = moduloDestino(rel, spec, MODULOS_CONOCIDOS);
        if (!destino) continue;
        const arista = `${modulo} -> ${destino}`;
        if (PUBLICADAS.has(arista)) {
          usadas.add(arista);
        } else {
          infracciones.push(`${relative(RAIZ, archivo)} → importa el interior de "${destino}" (${spec})`);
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
}

/*
 * Corre como guion y calla como módulo: las pruebas importan `moduloDestino`
 * sin disparar el barrido. Se decide por el nombre del ejecutable y no
 * comparando URLs de archivo, que en win32 tropieza con la mayúscula de la
 * unidad — la clase de diferencia de plataforma que T03-F2 ya cobró una vez.
 */
if (basename(process.argv[1] ?? "") === "check-boundaries.mjs") {
  principal();
}
