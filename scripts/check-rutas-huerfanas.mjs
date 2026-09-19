#!/usr/bin/env node
/**
 * Ninguna ruta del API se queda sin pantalla sin que alguien lo decida.
 *
 * ───────────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * «¿Esto es una demo o un producto?» es una pregunta que se discute sin datos.
 * Este control la convierte en un número: cuántas de las rutas que el API sirve NO
 * las alcanza ninguna pantalla.
 *
 * Medido el 19-09-2026, la primera vez: **20 de 198**. Y entre ellas,
 * `GET /exports/needs.csv` --un requisito P0 con política propia, bitácora en la
 * misma transacción, tope de filas y defensa contra fórmulas en CSV, alcanzable
 * únicamente con `curl`-- y las tres del registro de incidentes, que es la
 * obligación de notificación de la Ley 21.719. Ninguna de las dos cosas se
 * descubrió leyendo: salieron de contar.
 *
 * ──────────────────────────────────────────────── QUÉ CUENTA COMO «ALCANZADA»
 *
 * Que el código del front MENCIONE su camino. Es una heurística y se dice: no
 * comprueba que el enlace funcione ni que alguien llegue a él, sólo que exista
 * quien lo nombre. Se equivoca hacia el lado seguro --una ruta mencionada y rota
 * cuenta como alcanzada-- y para eso están las pruebas de navegador.
 *
 * Lo que sí hace bien es lo que nadie hace a mano: no dejar que la lista crezca en
 * silencio.
 *
 * ──────────────────────────────────────── LAS QUE NO DEBEN TENER PANTALLA
 *
 * Van declaradas una a una con su motivo. Declarar es una decisión; olvidarse no lo
 * es, y ésa es toda la diferencia entre esta lista y un número que sube solo.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTROLADORES = join(RAIZ, "apps", "api", "src", "controllers");
const FRONT = join(RAIZ, "apps", "web", "src");

/**
 * Rutas que NO deben tener pantalla, cada una con su motivo.
 *
 * Que una esté aquí significa que alguien decidió que no la necesita, no que se
 * nos olvidó ponerle una.
 */
export const SIN_PANTALLA = new Map([
  ["GET /health", "sonda de alojamiento: la llama la infraestructura, no una persona"],
  ["GET /health/live", "ídem, y sin cookie: exigirle sesión la volvería inútil"],
  ["GET /health/ready", "ídem"],
  [
    "POST /test/session",
    "arnés de pruebas: acuña una sesión para las suites y está apagado fuera de ellas",
  ],
  [
    "POST /challenges/collaboration-invitations/actions/expire-overdue",
    "vencimiento automático: lo dispara un proceso programado, no alguien pulsando",
  ],
]);

/**
 * Cuántas pueden quedar sin pantalla y sin declarar. SÓLO PUEDE BAJAR.
 *
 * Historial, para que se vea que el trinquete se usa y no se ignora:
 *
 *   15 · 19-09-2026, primera medición del control. Eran 20 en bruto: cinco
 *        legítimas --que pasaron a declararse en SIN_PANTALLA-- y quince sin
 *        pantalla de verdad.
 *   10 · 19-09-2026, mismo día: el botón de exportar necesidades, la sección de
 *        incidentes en la pantalla de seguridad y el botón de exportar desafíos
 *        --que era la otra mitad del mismo requisito--.
 *
 * El número que queda es deuda CONOCIDA y no sorpresa: el matching de M07 (tres
 * acciones), el seguimiento de proyecto (tres), registrar una medición de
 * indicador, la bitácora de exportaciones, responder una invitación y las
 * sustituciones de membresía.
 */
export const HUERFANAS_MAXIMO = 10;

/** Las rutas que sirve el API, leídas de los decoradores. Pura: se prueba. */
export function rutasDe(fuente) {
  const base = /@Controller\((?:"([^"]*)")?\)/.exec(fuente);
  const prefijo = base ? base[1] || "" : "";
  const rutas = [];
  for (const m of fuente.matchAll(/@(Get|Post|Patch|Delete|Put)\((?:"([^"]*)")?\)/g)) {
    const camino = "/" + [prefijo, m[2] || ""].filter(Boolean).join("/");
    rutas.push(`${m[1].toUpperCase()} ${camino}`);
  }
  return rutas;
}

/**
 * ¿La menciona el front? Se compara el trozo ESTABLE del camino: hasta el primer
 * parámetro, porque el front lo compone con plantillas y `${id}` no está escrito.
 */
export function mencionada(ruta, textoDelFront) {
  const camino = ruta.slice(ruta.indexOf(" ") + 1);
  const estable = camino.split("/:")[0].replace(/\/$/, "");
  return estable.length > 1 && textoDelFront.includes(estable);
}

/** El juicio, separado de la lectura de archivos para poder probarlo. */
export function huerfanas(rutas, textoDelFront, sinPantalla) {
  return rutas.filter((r) => !sinPantalla.has(r) && !mencionada(r, textoDelFront)).sort();
}

/** Declaraciones que ya no corresponden a ninguna ruta: se leen como cobertura. */
export function declaracionesMuertas(rutas, sinPantalla) {
  const vivas = new Set(rutas);
  return [...sinPantalla.keys()].filter((r) => !vivas.has(r)).sort();
}

function leerRecursivo(dir, filtro) {
  let texto = "";
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) texto += leerRecursivo(p, filtro);
    else if (filtro(e.name)) texto += readFileSync(p, "utf8");
  }
  return texto;
}

function principal() {
  if (!existsSync(CONTROLADORES) || !existsSync(FRONT)) {
    console.error("✗ No están los directorios que hay que comparar. ¿Se movió el árbol?");
    process.exit(1);
  }

  const rutas = [];
  for (const archivo of readdirSync(CONTROLADORES)) {
    if (!archivo.endsWith(".ts") || archivo.endsWith(".test.ts")) continue;
    rutas.push(...rutasDe(readFileSync(join(CONTROLADORES, archivo), "utf8")));
  }
  if (rutas.length === 0) {
    console.error("✗ Cero rutas leídas. Eso no es un API sin rutas: es un lector roto.");
    process.exit(1);
  }

  const textoDelFront = leerRecursivo(
    FRONT,
    (n) => (n.endsWith(".ts") || n.endsWith(".tsx")) && !n.includes(".test."),
  );

  const muertas = declaracionesMuertas(rutas, SIN_PANTALLA);
  const sueltas = huerfanas(rutas, textoDelFront, SIN_PANTALLA);

  console.log(
    `${rutas.length} rutas servidas · ${SIN_PANTALLA.size} declaradas sin pantalla · ` +
      `${sueltas.length} huérfanas (tope ${HUERFANAS_MAXIMO}).`,
  );

  if (muertas.length > 0) {
    console.error("\n✗ Declaraciones que ya no corresponden a ninguna ruta:");
    for (const m of muertas) console.error(`  · ${m} — bórrala de SIN_PANTALLA.`);
    process.exit(1);
  }

  if (sueltas.length > HUERFANAS_MAXIMO) {
    console.error(
      `\n✗ ${sueltas.length} rutas sin pantalla y el tope son ${HUERFANAS_MAXIMO}. ` +
        `Una ruta que ninguna pantalla alcanza es una que sólo existe para curl:`,
    );
    for (const r of sueltas) console.error(`  · ${r}`);
    console.error(
      "\nDale pantalla, o decláralas en SIN_PANTALLA con su motivo. Subir el tope " +
        "es la tercera opción y hay que decir por qué en el mismo commit.",
    );
    process.exit(1);
  }

  /*
   * Y tampoco SOBRA. Un `<=` a secas deja holgura bajo el techo, y la holgura es
   * una ruta que entra gratis: se le da pantalla a una y el número no baja, así que
   * la siguiente que nazca huérfana cabe sin que nadie se entere.
   */
  if (sueltas.length < HUERFANAS_MAXIMO) {
    console.error(
      `\n✗ Quedan ${sueltas.length} huérfanas y el tope dice ${HUERFANAS_MAXIMO}. ` +
        `Baja HUERFANAS_MAXIMO a ${sueltas.length} en este mismo commit: la holgura ` +
        `bajo el techo es sitio libre para la siguiente.`,
    );
    process.exit(1);
  }

  if (sueltas.length > 0) {
    /*
     * Verde y RUIDOSO. Estas rutas no están mal escritas: están sin terminar, y su
     * funcionalidad no existe para quien usa el producto. Callarlo convierte el
     * tope en un permiso.
     */
    console.log(`  ⚠ ${sueltas.length} rutas que sólo se pueden usar con curl:`);
    for (const r of sueltas) console.log(`      · ${r}`);
  }
}

if (process.argv[1] && process.argv[1].endsWith("check-rutas-huerfanas.mjs")) {
  principal();
}
