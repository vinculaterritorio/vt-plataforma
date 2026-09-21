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
  /*
   * Aquí hubo una cuarta: el vencimiento automático de invitaciones. Se quitó al
   * arreglar el lector --su camino real no lleva el prefijo `challenges`-- y
   * resultó que el front SÍ lo llama. No hacía falta declararla: hacía falta leer
   * bien.
   */
  /*
   * LAS DOS DE ABAJO SON DEUDA CON FECHA, no una excepción permanente.
   *
   * La cobertura territorial (ADR-075, migración 0062) es el paso 2 de su plan;
   * el paso 3 es la pantalla. Se declaran aquí para que el estado quede DICHO
   * --hoy sólo se alcanzan con curl, o sea que ninguna persona puede declarar
   * dónde opera su organización-- en vez de subir el tope, que borraría la
   * deuda en vez de anotarla.
   *
   * Se borran de esta lista cuando la ficha propia las llame. Si alguien lee
   * esto y siguen aquí, el paso 3 no se hizo.
   */
  [
    "GET /organizations/mine/cobertura",
    "ADR-075 paso 2 de 5: el API existe y la pantalla es el paso 3. Sin ella, nadie puede declarar dónde opera su organización",
  ],
  [
    "PUT /organizations/mine/cobertura",
    "ídem: escribir la cobertura todavía no tiene formulario",
  ],
]);

/**
 * Cuántas pueden quedar sin pantalla y sin declarar. SÓLO PUEDE BAJAR.
 *
 * Historial, para que se vea que el trinquete se usa y no se ignora:
 *
 *   15 · 19-09-2026, primera medición. Eran 20 en bruto: cinco legítimas --que
 *        pasaron a declararse en SIN_PANTALLA-- y quince sin pantalla de verdad.
 *   10 · 19-09-2026: el botón de exportar necesidades, la sección de incidentes en
 *        la pantalla de seguridad y el botón de exportar desafíos.
 *    3 · 19-09-2026, y SIETE de esas diez NUNCA ESTUVIERON HUÉRFANAS: el lector
 *        tomaba el primer `@Controller` del archivo y se lo aplicaba a todos los
 *        métodos. Tres archivos tienen dos, y en `matching.controller.ts` el
 *        segundo cuelga de la raíz. Las acciones de matching, el seguimiento de
 *        proyecto y responder una invitación estaban conectadas desde siempre.
 *
 *        Se deja escrito porque es la lección: un control que señala código sano
 *        enseña a ignorarlo, y eso lo inutiliza más rápido que no tenerlo.
 *
 *    2 · 19-09-2026: el formulario de medición en el catálogo de indicadores. El
 *        tablero enseñaba los indicadores y no había manera de alimentarlos, así
 *        que sus cifras eran todas «sin datos» por construcción.
 *
 *    0 · 19-09-2026: el historial de sustituciones y las descargas del catálogo, los
 *        dos en la pantalla de membresías, que es la de gobierno de la organización.
 *
 * CERO, y eso NO significa que el producto esté completo: significa que toda ruta
 * que el API sirve tiene al menos una pantalla que la nombra. Lo que este control
 * mide es que no haya funcionalidad construida y escondida; si algo falta, faltará
 * en los dos lados a la vez, que es como se ve.
 *
 * Y el tope en cero tiene un efecto que conviene entender antes de tocarlo: a
 * partir de ahora, CUALQUIER ruta nueva sin pantalla pone la puerta roja el mismo
 * día. Esa es la idea. Si hace falta una que de verdad no lleva pantalla, se
 * declara en SIN_PANTALLA con su motivo; subir el tope es admitir que se construyó
 * algo que nadie puede usar.
 */
export const HUERFANAS_MAXIMO = 0;

/**
 * Las rutas que sirve el API, leídas de los decoradores.
 *
 * ─────────────────── UN ARCHIVO PUEDE TENER VARIOS `@Controller`, Y LO TIENE
 *
 * La primera versión tomaba el PRIMER `@Controller` del archivo y se lo aplicaba a
 * todos los métodos. Medido: tres archivos del repositorio tienen dos --matching,
 * meetings y projects-- y en `matching.controller.ts` el segundo cuelga de la RAÍZ
 * mientras el primero lleva prefijo `challenges`.
 *
 * El efecto era un FALSO POSITIVO ruidoso: las tres acciones de matching salían
 * como «sin pantalla» cuando el front las llama perfectamente, sólo que por su
 * camino de verdad. Un control que señala código sano enseña a ignorarlo, que es
 * la forma más rápida de que deje de servir.
 *
 * Ahora cada método se asocia al `@Controller` que lo PRECEDE, que es lo que hace
 * Nest.
 */
export function rutasDe(fuente) {
  const rutas = [];
  /*
   * Un solo barrido que reconoce las dos cosas, para que el orden entre ellas sea
   * el del archivo. Con dos expresiones separadas habría que reconstruirlo, y
   * reconstruir un orden que ya existe es la manera de perderlo.
   */
  const decoradores =
    /@(Controller|Get|Post|Patch|Delete|Put)\(\s*(?:"([^"]*)")?\s*\)/g;
  let prefijo = null;
  for (const m of fuente.matchAll(decoradores)) {
    const cual = m[1];
    const valor = m[2] || "";
    if (cual === "Controller") {
      prefijo = valor;
      continue;
    }
    /*
     * Un método ANTES de cualquier `@Controller` no es una ruta: es un decorador
     * suelto en un archivo que no declara controlador, y darlo por bueno inventaría
     * caminos que nadie sirve.
     */
    if (prefijo === null) continue;
    const camino = "/" + [prefijo, valor].filter(Boolean).join("/");
    rutas.push(`${cual.toUpperCase()} ${camino}`);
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
