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
 * Que una pantalla la LLAME: mismo verbo y mismo camino COMPLETO, con comodín
 * en cada parámetro. Se leen las llamadas reales del front --`apiClient.get(…)`,
 * `fetch("/api/v1/…")`, `href="/api/v1/…"`-- y, si la llamada vive en una función
 * de `apps/web/src/services/`, se exige además que alguna pantalla use esa
 * función. Sigue siendo una lectura estática y se dice: no comprueba que el
 * enlace funcione ni que alguien llegue a él. Para eso están las pruebas de
 * navegador.
 *
 * ─────────────────────────────── LO QUE DABA VERDE DE MÁS HASTA EL 01-10-2026 (#313)
 *
 * La primera versión comparaba el camino sólo HASTA EL PRIMER PARÁMETRO e
 * ignoraba el verbo: bastaba que el front nombrara `/needs` en cualquier parte
 * para dar por alcanzadas `DELETE /needs/:id/lo-que-sea` y todas sus hermanas.
 * El cero del 19-09 era de ese control, no del producto. Tenía además dos
 * puntos ciegos: sólo leía decoradores con comillas dobles --uno con comillas
 * simples no existía para él-- y sólo `apps/api/src/controllers/`, así que las
 * rutas de acceso de `modules/auth` no se miraban.
 *
 * Ahora compara verbo y camino entero, lee todo `apps/api/src`, y un decorador
 * de ruta o una llamada del front que NO SABE LEER lo pone en rojo: lo que el
 * lector no entiende no puede contarse ni como servido ni como alcanzado.
 *
 * ──────────────────────────────────────── LAS QUE NO DEBEN TENER PANTALLA
 *
 * Van declaradas una a una con su motivo. Declarar es una decisión; olvidarse no lo
 * es, y ésa es toda la diferencia entre esta lista y un número que sube solo.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = join(RAIZ, "apps", "api", "src");
const FRONT = join(RAIZ, "apps", "web", "src");

/** La issue donde el dueño decide qué operaciones sin pantalla la reciben y cuáles se retiran. */
export const DECISION_PENDIENTE = "#314";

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
   *
   * Y volvió el 15-10-2026 (#368), esta vez con razón: la pantalla de quien
   * gestiona el matching llama ahora a la ruta POR DESAFÍO, que alcanza lo que
   * la Secretaría Técnica envía en nombre de la empresa (0101). La global queda
   * sin llamador.
   */
  [
    "POST /collaboration-invitations/actions/expire-overdue",
    "#368 · la pantalla llama a la ruta por desafío (POST /challenges/:id/collaboration-invitations/actions/expire-overdue); " +
      "la global se conserva para una web desplegada antes de #368 —sin ella, su llamada daría 404— y su retiro lo decide el concilio",
  ],
  /*
   * #331 (19-10-2026): las dos rutas de la región observada tienen pantalla:
   * `/procesos` (bandeja del gobierno regional) las llama por
   * `listarProcesosObservados` y `obtenerProcesoObservado`
   * (apps/web/src/services/procesos.ts). Se borran las dos declaraciones que
   * las exceptuaban mientras la web de #331 no existía.
   */
  [
    "GET /auth/callback",
    "vuelta del ingreso OIDC: la llama el navegador redirigido por el proveedor de identidad, no una pantalla",
  ],

  /*
   * ─────────────── SIN PANTALLA Y SIN DECISIÓN: a la espera de #314 (01-10-2026)
   *
   * Lo que sigue NO son rutas que no deban tener pantalla. Son operaciones de
   * producto que se construyeron, se contrataron y se prueban, y que ninguna
   * pantalla llama. Las destapó #313 al comparar verbo y camino completo: el
   * control anterior las daba por alcanzadas porque el front nombraba el
   * comienzo de su camino.
   *
   * Se declaran una a una, y no subiendo `HUERFANAS_MAXIMO`, para que la puerta
   * siga en verde sin mentir: cualquier ruta NUEVA sin pantalla la pone en rojo,
   * y cada una de éstas sale del listado el día que tenga pantalla (el control
   * falla si una declarada ya está alcanzada) o se retire del API (falla si la
   * ruta ya no existe). Qué se hace con cada una lo decide el dueño en #314;
   * este guion las imprime en cada corrida para que no se olviden.
   *
   * Dos motivos, y se dice cuál: «el front no la llama» —no hay ni función de
   * servicio— y «servicio sin llamador» —la función existe en
   * `apps/web/src/services/` y ninguna pantalla la importa—.
   */
  /*
   * #421 (S-012): GET /audit/:subjectType/:subjectId/times ya tiene pantalla.
   * La sección «Tiempos» del historial del desafío la llama. La ruta sigue en
   * el API; no se mide una necesidad ni un proyecto.
   */
  // Acceso
  ["GET /auth/logout", "#314 · cierre de sesión por navegación: el front cierra con POST /auth/logout; ésta no la llama nadie"],
  ["GET /auth/status", "#314 · estado de la sesión: el front lee GET /session; ésta no la llama nadie"],
  // M02 capacidades y taxonomía
  ["POST /capability-taxonomy", "#314 · crear una categoría de la taxonomía: el front no la llama"],
  ["PATCH /capability-taxonomy/:id/parent", "#314 · mover una categoría de la taxonomía: el front no la llama"],
  // M10 indicadores
  ["GET /indicators/definitions/:code/series", "#314 · serie de un indicador: servicio sin llamador, getSeries()"],
  [
    "GET /indicators/definitions/:code/comparison",
    "#314 · comparación entre periodos de un indicador: servicio sin llamador, getComparison()",
  ],
  /*
   * POST /indicators/definitions/:code/actions/sign ya la llama
   * `firmarDefinicion` desde admin/indicadores. La declaración «el front no la
   * llama» había quedado vieja y ponía el control en rojo.
   */
  // M07 prácticas: Oleada A cableó asignación, checkpoints y cierre en
  // InternshipsList — ya no van en SIN_PANTALLA.
  // Oleada B B1: edición/cierre de cupo y áreas disciplinares aún sin UI.
  ["PATCH /internships/programs/:id", "Oleada B B1 · editar carrera: API lista; la pestaña Oferta aún no edita in-place"],
  ["PATCH /internships/supply/:id", "Oleada B B1 · editar cupo en borrador: API lista; la UI publica al crear"],
  [
    "POST /internships/supply/:id/actions/close",
    "Oleada B B1 · cerrar cupo: API lista; sin control en la pestaña Oferta todavía",
  ],
  [
    "PUT /internships/opportunities/:id/areas",
    "Oleada B B1 · áreas disciplinares N:M: setOpportunityAreas() existe; la UI dirige por carrera, no por taxonomía",
  ],
  [
    "POST /internships/students/:id/actions/record-consent",
    "Oleada B B2 · consentir después del alta: createStudentEnrollment ya sella al crear; recordStudentConsent() sin llamador en UI",
  ],
  [
    "GET /internships/reports/:id/scores",
    "Oleada B B3 · puntajes de rúbrica: API lista; la UI muestra nota oficial agregada, no el desglose por criterio",
  ],
  [
    "PATCH /internships/templates/:id",
    "Oleada B B3 · editar plantilla en borrador: API lista; la UI crea y publica, no edita in-place (D21: vigente → nueva versión)",
  ],
  // M11 conocimiento
  ["GET /knowledge/assets/:id", "#314 · ficha de un activo de conocimiento: el front no la llama"],
  ["PATCH /knowledge/assets/:id", "#314 · editar un activo de conocimiento: el front no la llama"],
  // M13 financiamiento
  ["PATCH /funding/sources/:id", "#314 · editar una fuente de financiamiento: servicio sin llamador, updateSource()"],
  // M07 reuniones
  ["POST /meetings/:id/participants", "#314 · sumar un participante a una reunión: servicio sin llamador, addParticipant()"],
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
 *    0 · 01-10-2026 (#313), Y EL CERO DE ARRIBA NO ERA VERDAD. Al comparar verbo y
 *        camino completo aparecieron 25 rutas que ninguna pantalla llama: 22 de
 *        producto, dos de acceso y la vuelta del ingreso OIDC. El tope NO se sube:
 *        las 24 que esperan decisión van declaradas una a una en SIN_PANTALLA con
 *        `#314`, y la vuelta del ingreso con su motivo propio.
 *
 * CERO SIN DECLARAR, y eso NO significa que el producto esté completo: significa
 * que toda ruta que el API sirve la llama alguna pantalla o está declarada con su
 * motivo. Las declaradas con `#314` son funcionalidad construida y escondida, y
 * por eso se imprimen en cada corrida.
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
 *
 * ─────────────────────────────── LO QUE NO SABE LEER, LO DICE (#313, 01-10-2026)
 *
 * Se reconoce un decorador a comienzo de línea con `()` o con UNA cadena literal
 * --comillas dobles, simples o invertidas sin `${}`--. Cualquier otra forma
 * (`@Get(RUTA)`, `@Controller({ path: … })`, `@Get(["a", "b"])`, `@All(…)`) sale
 * en `ilegibles` y `principal()` falla: hasta hoy la expresión regular sólo veía
 * comillas dobles y lo demás, sencillamente, no existía.
 */
export function leerDecoradores(fuente) {
  const rutas = [];
  const ilegibles = [];
  /*
   * Un solo barrido que reconoce las dos cosas, para que el orden entre ellas sea
   * el del archivo. Con dos expresiones separadas habría que reconstruirlo, y
   * reconstruir un orden que ya existe es la manera de perderlo.
   */
  const decoradores = /^[ \t]*@(Controller|Get|Post|Patch|Delete|Put|All|Head|Options)\(([^\n]*)/gm;
  let prefijo = null;
  for (const m of fuente.matchAll(decoradores)) {
    const cual = m[1];
    const linea = fuente.slice(0, m.index).split("\n").length;
    const argumento = /^\s*(?:"([^"]*)"|'([^']*)'|`([^`$]*)`)?\s*\)/.exec(m[2]);
    if (!argumento || ["All", "Head", "Options"].includes(cual)) {
      ilegibles.push(`línea ${linea}: ${m[0].trim()}`);
      continue;
    }
    const valor = (argumento[1] ?? argumento[2] ?? argumento[3] ?? "").replace(/^\/+|\/+$/g, "");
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
  return { rutas, ilegibles };
}

/** Sólo las rutas; `leerDecoradores` da además lo que no supo leer. */
export function rutasDe(fuente) {
  return leerDecoradores(fuente).rutas;
}

// ───────────────────────────────────────────────── Las llamadas del front

const HUECO = "\u0001";
const VERBO_DE_CLIENTE = {
  get: "GET",
  getConTotal: "GET",
  post: "POST",
  postForm: "POST",
  postConIdempotencia: "POST",
  patch: "PATCH",
  put: "PUT",
  delete: "DELETE",
};

/**
 * Lee el literal que empieza en `fuente[i]` (comilla doble, simple o invertida).
 * Devuelve su texto con cada `${…}` sustituido por HUECO, el código de cada
 * hueco y dónde acaba. `null` si ahí no hay un literal.
 */
function leerLiteral(fuente, i) {
  const comilla = fuente[i];
  if (comilla !== '"' && comilla !== "'" && comilla !== "`") return null;
  let texto = "";
  const huecos = [];
  let j = i + 1;
  while (j < fuente.length) {
    const c = fuente[j];
    if (c === "\\") {
      texto += fuente[j + 1] ?? "";
      j += 2;
    } else if (c === comilla) {
      return { texto, huecos, fin: j + 1 };
    } else if (comilla === "`" && c === "$" && fuente[j + 1] === "{") {
      const cierre = finDeBloque(fuente, j + 1, "{", "}");
      if (cierre === -1) return null;
      huecos.push(fuente.slice(j + 2, cierre));
      texto += HUECO;
      j = cierre + 1;
    } else if (c === "\n" && comilla !== "`") {
      return null;
    } else {
      texto += c;
      j += 1;
    }
  }
  return null;
}

/** Índice del `cierra` que casa con el `abre` de `fuente[i]`, saltando literales. */
function finDeBloque(fuente, i, abre, cierra) {
  let hondo = 0;
  let j = i;
  while (j < fuente.length) {
    const c = fuente[j];
    if (c === '"' || c === "'" || c === "`") {
      const literal = leerLiteral(fuente, j);
      // Un apóstrofo suelto (texto de JSX, una expresión regular) no es un
      // literal: se sigue de largo en vez de tragarse el resto del archivo.
      j = literal ? literal.fin : j + 1;
      continue;
    }
    if (c === abre) hondo += 1;
    else if (c === cierra) {
      hondo -= 1;
      if (hondo === 0) return j;
    }
    j += 1;
  }
  return -1;
}

/**
 * De un literal del front a los segmentos de un camino del API: `["needs", "*",
 * "documents"]`, con `*` donde va un valor que se compone en ejecución. `null`
 * si no es un camino que se pueda leer.
 */
export function caminoDe(literal) {
  let { texto } = literal;
  const huecos = [...literal.huecos];
  // `${API_BASE}/session`, `${base}/api/v1/auth/providers`: el prefijo es el origen.
  if (texto.startsWith(HUECO + "/")) {
    texto = texto.slice(1);
    huecos.shift();
  }
  texto = texto.replace(/^\/api\/v1(?=\/)/, "");
  if (!texto.startsWith("/")) return null;
  const segmentos = [];
  let n = 0;
  for (const crudo of texto.split("?")[0].split("/").slice(1)) {
    let segmento = crudo;
    const propios = [];
    for (const c of crudo) if (c === HUECO) propios.push(huecos[n++]);
    if (propios.length > 0 && segmento !== HUECO) {
      /*
       * Un hueco PEGADO a texto. Al final del segmento, detrás del texto
       * (`/organizations${cola}`, `/prescreens${q ? `?${q}` : ""}`), es la
       * query: no es parte del camino y se quita. Darlo por comodín haría de
       * `/organizations${cola}` un `/*` que alcanza cualquier ruta de un
       * segmento. En cualquier otra posición (`/exports/${tipo}.csv`) es un
       * segmento compuesto y vale como comodín.
       */
      const esQuery = propios.length === 1 && segmento.endsWith(HUECO);
      segmento = esQuery ? segmento.slice(0, -1) : HUECO;
    }
    if (segmento === "") continue;
    segmentos.push(segmento === HUECO ? "*" : segmento);
  }
  return segmentos.length > 0 ? segmentos : null;
}

/** Índice del `>` que cierra el `<` de `fuente[i]`; el de `=>` no cuenta. */
function finDeGenerico(fuente, i) {
  let hondo = 0;
  for (let j = i; j < fuente.length && j < i + 2000; j += 1) {
    const c = fuente[j];
    if (c === "<") hondo += 1;
    else if (c === ">" && fuente[j - 1] !== "=") {
      hondo -= 1;
      if (hondo === 0) return j;
    }
  }
  return -1;
}

/**
 * `condición ? literal : literal` a partir de `fuente[i]`: los dos literales, o
 * `null` si lo que hay no es exactamente eso. La condición no puede traer
 * literales ni paréntesis propios más allá de una llamada sencilla.
 */
function ramasDeTernario(fuente, i) {
  const m = /^[\w.\s!()]*\?\s*/.exec(fuente.slice(i, i + 200));
  if (!m) return null;
  const enSi = i + m[0].length;
  const si = leerLiteral(fuente, enSi);
  if (!si) return null;
  const dosPuntos = /^\s*:\s*/.exec(fuente.slice(si.fin, si.fin + 50));
  if (!dosPuntos) return null;
  const enNo = si.fin + dosPuntos[0].length;
  const no = leerLiteral(fuente, enNo);
  if (!no || !/^\s*,?\s*\)/.test(fuente.slice(no.fin, no.fin + 20))) return null;
  return [
    { literal: si, en: enSi },
    { literal: no, en: enNo },
  ];
}

const enComentario = (fuente, i) => {
  const linea = fuente.slice(fuente.lastIndexOf("\n", i) + 1, i);
  return /^\s*(\*|\/\/|\/\*)/.test(linea) || /(^|\s)\/\//.test(linea);
};

/**
 * Las llamadas al API que hace un archivo del front: verbo, camino y, si el
 * archivo es de `services/`, la función de primer nivel que las contiene.
 *
 * Reconoce `apiClient.<verbo>(literal)`, `fetch(literal con /api/v1 …, { method })`
 * y cualquier otro literal que empiece por `/api/v1/` (un `href`, una
 * redirección), que cuenta como GET. Una llamada a `apiClient` cuyo primer
 * argumento NO es un literal sale en `ilegibles`.
 */
export function llamadasDe(fuente, archivo = "", esServicio = /(^|\/)services\//.test(archivo)) {
  const llamadas = [];
  const ilegibles = [];
  const vistos = new Set();
  const lineaDe = (i) => fuente.slice(0, i).split("\n").length;
  const anotar = (verbo, literal, i) => {
    const camino = caminoDe(literal);
    if (!camino) return false;
    vistos.add(i);
    llamadas.push({
      verbo,
      camino,
      archivo,
      linea: lineaDe(i),
      esServicio,
      funcion: funcionQueContiene(fuente, i),
    });
    return true;
  };

  for (const m of fuente.matchAll(/\bapiClient\s*\.\s*(\w+)\s*/g)) {
    if (enComentario(fuente, m.index)) continue;
    const verbo = VERBO_DE_CLIENTE[m[1]];
    const muestra = `${archivo}:${lineaDe(m.index)}: ${fuente.slice(m.index, m.index + 60).split("\n")[0]}`;
    /*
     * El argumento de tipo se salta contando ángulos, no con una expresión
     * regular: `apiClient.patch<{ id: string; done: boolean }>(…)` lleva `;` y
     * `{}` dentro, y la versión que los excluía no veía la llamada --ni la
     * contaba ni la daba por ilegible--.
     */
    let en = m.index + m[0].length;
    if (fuente[en] === "<") {
      const cierre = finDeGenerico(fuente, en);
      if (cierre === -1) {
        ilegibles.push(muestra);
        continue;
      }
      en = cierre + 1;
    }
    const parentesis = /^\s*\(\s*/.exec(fuente.slice(en, en + 80));
    if (!verbo || !parentesis) {
      ilegibles.push(muestra);
      continue;
    }
    en += parentesis[0].length;
    const literal = leerLiteral(fuente, en);
    if (!literal) {
      // `cond ? "/a?x=…" : "/a"`: dos literales, y los dos son la llamada.
      const ramas = ramasDeTernario(fuente, en);
      if (ramas && ramas.every((rama) => anotar(verbo, rama.literal, rama.en))) continue;
    }
    if (!literal || !anotar(verbo, literal, en)) ilegibles.push(muestra);
  }
  for (const m of fuente.matchAll(/\bfetch\s*\(\s*/g)) {
    if (enComentario(fuente, m.index)) continue;
    const en = m.index + m[0].length;
    const literal = leerLiteral(fuente, en);
    if (!literal || !/^\u0001?\/api\/v1\/|^\u0001\//.test(literal.texto)) continue;
    if (literal.texto.startsWith(HUECO) && !/API_BASE|base|origen/i.test(literal.huecos[0])) continue;
    const cierre = finDeBloque(fuente, m.index + m[0].indexOf("("), "(", ")");
    const argumentos = fuente.slice(literal.fin, cierre === -1 ? literal.fin + 400 : cierre);
    const metodo = /\bmethod\s*:\s*["'`](\w+)["'`]/.exec(argumentos)?.[1]?.toUpperCase() ?? "GET";
    anotar(metodo, literal, en);
  }
  for (const m of fuente.matchAll(/["'`](?:\$\{[^}]*\})?\/api\/v1\//g)) {
    if (vistos.has(m.index) || enComentario(fuente, m.index)) continue;
    const literal = leerLiteral(fuente, m.index);
    if (literal) anotar("GET", literal, m.index);
  }
  return { llamadas, ilegibles };
}

const DECLARACION =
  /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|class)\s+(\w+)|^(?:export\s+)?(?:const|let)\s+(\w+)\s*[=:]/gm;

/** La función o constante de primer nivel dentro de la cual cae el índice `i`. */
function funcionQueContiene(fuente, i) {
  let nombre = null;
  for (const m of fuente.matchAll(DECLARACION)) {
    if (m.index > i) break;
    nombre = m[1] ?? m[2];
  }
  return nombre;
}

/**
 * Qué funciones de `services/` usa de verdad alguna pantalla.
 *
 * Una función de servicio que ninguna pantalla importa es una llamada que nadie
 * hace: la ruta que nombra sigue sin pantalla, y con el control anterior
 * contaba como alcanzada. «Usada» es que su nombre aparezca, como
 * identificador, en un archivo que no sea de `services/` ni una prueba, o
 * dentro de otra función de servicio que a su vez esté usada (cierre
 * transitivo). Dos servicios con una función del mismo nombre se confunden
 * hacia el lado seguro: basta que se use una.
 *
 * `archivos` es `[{ ruta, fuente, esServicio }]`.
 */
export function funcionesUsadas(archivos) {
  const tramos = [];
  for (const { fuente, esServicio } of archivos) {
    if (!esServicio) continue;
    const declaradas = [...fuente.matchAll(DECLARACION)];
    declaradas.forEach((m, k) => {
      tramos.push({
        nombre: m[1] ?? m[2],
        cuerpo: fuente.slice(m.index + m[0].length, declaradas[k + 1]?.index ?? fuente.length),
      });
    });
  }
  const nombra = (texto, nombre) => {
    let desde = texto.indexOf(nombre);
    while (desde !== -1) {
      const antes = texto[desde - 1] ?? " ";
      const despues = texto[desde + nombre.length] ?? " ";
      if (!/[\w$]/.test(antes) && !/[\w$]/.test(despues)) return true;
      desde = texto.indexOf(nombre, desde + 1);
    }
    return false;
  };
  const pantallas = archivos.filter((a) => !a.esServicio).map((a) => a.fuente);
  const usadas = new Set();
  for (const { nombre } of tramos) {
    if (pantallas.some((texto) => nombra(texto, nombre))) usadas.add(nombre);
  }
  for (let crecio = true; crecio; ) {
    crecio = false;
    for (const { nombre } of tramos) {
      if (usadas.has(nombre)) continue;
      if (tramos.some((t) => t.nombre !== nombre && usadas.has(t.nombre) && nombra(t.cuerpo, nombre))) {
        usadas.add(nombre);
        crecio = true;
      }
    }
  }
  return usadas;
}

// ───────────────────────────────────────────────── El juicio

const segmentosDeRuta = (ruta) =>
  ruta
    .slice(ruta.indexOf(" ") + 1)
    .split("/")
    .filter(Boolean)
    .map((s) => (s.startsWith(":") ? ":" : s));

/**
 * Las rutas que una llamada alcanza. Verbo igual, mismo número de segmentos y,
 * segmento a segmento: un literal del front casa con el mismo literal o con un
 * parámetro de la ruta; un comodín del front casa con cualquier cosa.
 *
 * Y como el router, un literal gana a un parámetro: `GET /organizations/mine`
 * alcanza `/organizations/mine`, no además `/organizations/:id`.
 */
export function rutasAlcanzadas(llamada, rutas) {
  let candidatas = rutas
    .filter((r) => r.startsWith(`${llamada.verbo} `))
    .map((r) => ({ ruta: r, segmentos: segmentosDeRuta(r) }))
    .filter(
      ({ segmentos }) =>
        segmentos.length === llamada.camino.length &&
        segmentos.every((s, i) => llamada.camino[i] === "*" || s === ":" || s === llamada.camino[i]),
    );
  llamada.camino.forEach((segmento, i) => {
    if (segmento === "*") return;
    if (candidatas.some((c) => c.segmentos[i] === segmento)) {
      candidatas = candidatas.filter((c) => c.segmentos[i] === segmento);
    }
  });
  return candidatas.map((c) => c.ruta);
}

/**
 * ¿Alguna pantalla llama esta ruta? Verbo y camino completo.
 *
 * `usadas` es el conjunto de `funcionesUsadas`; sin él, toda llamada cuenta. Una
 * llamada de `services/` dentro de una función que ninguna pantalla usa NO
 * alcanza nada.
 */
export function mencionada(ruta, llamadas, usadas = null) {
  // Con UNA ruta no hay desempate literal/parámetro que hacer: eso lo ve
  // `huerfanas`, que las mira todas a la vez.
  return huerfanas([ruta], llamadas, new Map(), usadas).length === 0;
}

/** El juicio, separado de la lectura de archivos para poder probarlo. */
export function huerfanas(rutas, llamadas, sinPantalla, usadas = null) {
  const alcanzadas = new Set();
  for (const ll of llamadas) {
    if (usadas !== null && ll.esServicio && ll.funcion !== null && !usadas.has(ll.funcion)) continue;
    for (const r of rutasAlcanzadas(ll, rutas)) alcanzadas.add(r);
  }
  return rutas.filter((r) => !sinPantalla.has(r) && !alcanzadas.has(r)).sort();
}

/**
 * Por qué una huérfana lo es: el front no la nombra, o la nombra una función de
 * servicio que ninguna pantalla usa. Es lo que hay que saber para arreglarla.
 */
export function motivoDeHuerfana(ruta, llamadas) {
  const muertas = llamadas.filter((ll) => rutasAlcanzadas(ll, [ruta]).length > 0);
  if (muertas.length === 0) return "el front no la llama";
  const nombres = [...new Set(muertas.map((ll) => `${ll.funcion}() en ${ll.archivo}`))];
  return `sólo la llama ${nombres.join(", ")}, que ninguna pantalla usa`;
}

/** Declaraciones que ya no corresponden a ninguna ruta: se leen como cobertura. */
export function declaracionesMuertas(rutas, sinPantalla) {
  const vivas = new Set(rutas);
  return [...sinPantalla.keys()].filter((r) => !vivas.has(r)).sort();
}

/** Declaraciones de rutas que SÍ tienen pantalla: una excusa que ya no hace falta. */
export function declaracionesDeSobra(rutas, llamadas, sinPantalla, usadas = null) {
  const sinDeclarar = new Set(huerfanas(rutas, llamadas, new Map(), usadas));
  return [...sinPantalla.keys()].filter((r) => rutas.includes(r) && !sinDeclarar.has(r)).sort();
}

function archivosDe(dir, filtro, salida = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) archivosDe(p, filtro, salida);
    else if (filtro(p.replace(/\\/g, "/"))) salida.push(p);
  }
  return salida;
}

/** Lee el API y el front de verdad. Separado de `principal` para poder medirlo. */
export function leerRepositorio() {
  const rutas = [];
  const ilegibles = [];
  const controladores = archivosDe(
    API,
    (p) => p.endsWith(".ts") && !p.endsWith(".test.ts") && !p.includes("/src/demo/"),
  );
  for (const archivo of controladores) {
    const fuente = readFileSync(archivo, "utf8");
    if (!/^[ \t]*@Controller\(/m.test(fuente)) continue;
    const leido = leerDecoradores(fuente);
    rutas.push(...leido.rutas);
    ilegibles.push(...leido.ilegibles.map((i) => `${relative(RAIZ, archivo)} · ${i}`));
  }

  const archivos = archivosDe(
    FRONT,
    // `app/api/` es el proxy de Next hacia el API: reenvía cualquier camino, no
    // llama a ninguno. Leerlo daría un `/*` que lo alcanza todo.
    (p) => (p.endsWith(".ts") || p.endsWith(".tsx")) && !p.includes(".test.") && !p.includes("/src/app/api/"),
  ).map((ruta) => ({
    ruta: relative(RAIZ, ruta).replace(/\\/g, "/"),
    fuente: readFileSync(ruta, "utf8"),
    esServicio: ruta.replace(/\\/g, "/").includes("/src/services/"),
  }));
  const llamadas = [];
  for (const { ruta, fuente, esServicio } of archivos) {
    const leido = llamadasDe(fuente, ruta, esServicio);
    llamadas.push(...leido.llamadas);
    ilegibles.push(...leido.ilegibles);
  }
  return { rutas: [...new Set(rutas)], llamadas, usadas: funcionesUsadas(archivos), ilegibles };
}

function principal() {
  if (!existsSync(API) || !existsSync(FRONT)) {
    console.error("✗ No están los directorios que hay que comparar. ¿Se movió el árbol?");
    process.exit(1);
  }

  const { rutas, llamadas, usadas, ilegibles } = leerRepositorio();
  if (rutas.length === 0) {
    console.error("✗ Cero rutas leídas. Eso no es un API sin rutas: es un lector roto.");
    process.exit(1);
  }
  if (llamadas.length === 0) {
    console.error("✗ Cero llamadas leídas en el front. Eso no es un front mudo: es un lector roto.");
    process.exit(1);
  }
  if (ilegibles.length > 0) {
    console.error("✗ Hay decoradores de ruta o llamadas del front que este control no sabe leer:");
    for (const i of ilegibles) console.error(`  · ${i}`);
    console.error(
      "\nLo que no se lee no se puede contar ni como servido ni como alcanzado. " +
        "Escríbelo con un literal, o enseña al lector la forma nueva (con su prueba).",
    );
    process.exit(1);
  }

  const muertas = declaracionesMuertas(rutas, SIN_PANTALLA);
  const deSobra = declaracionesDeSobra(rutas, llamadas, SIN_PANTALLA, usadas);
  const sueltas = huerfanas(rutas, llamadas, SIN_PANTALLA, usadas);
  const pendientes = [...SIN_PANTALLA.values()].filter((motivo) => motivo.includes(DECISION_PENDIENTE)).length;

  console.log(
    `${rutas.length} rutas servidas · ${llamadas.length} llamadas del front leídas · ` +
      `${SIN_PANTALLA.size} declaradas sin pantalla (${pendientes} a la espera de ${DECISION_PENDIENTE}) · ` +
      `${sueltas.length} huérfanas (tope ${HUERFANAS_MAXIMO}).`,
  );

  if (muertas.length > 0) {
    console.error("\n✗ Declaraciones que ya no corresponden a ninguna ruta:");
    for (const m of muertas) console.error(`  · ${m} — bórrala de SIN_PANTALLA.`);
    process.exit(1);
  }

  if (deSobra.length > 0) {
    console.error("\n✗ Declaradas «sin pantalla» y alguna pantalla YA las llama:");
    for (const m of deSobra) console.error(`  · ${m} — bórrala de SIN_PANTALLA.`);
    process.exit(1);
  }

  if (sueltas.length > HUERFANAS_MAXIMO) {
    console.error(
      `\n✗ ${sueltas.length} rutas sin pantalla y el tope son ${HUERFANAS_MAXIMO}. ` +
        `Una ruta que ninguna pantalla alcanza es una que sólo existe para curl:`,
    );
    for (const r of sueltas) console.error(`  · ${r} — ${motivoDeHuerfana(r, llamadas)}`);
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

  if (pendientes > 0) {
    /*
     * Verde y RUIDOSO. Estas rutas no están mal escritas: están sin terminar, y su
     * funcionalidad no existe para quien usa el producto. Callarlo convierte la
     * declaración en un permiso.
     */
    console.log(`  ⚠ ${pendientes} operaciones de producto que sólo se pueden usar con curl (${DECISION_PENDIENTE}):`);
    for (const [ruta, motivo] of SIN_PANTALLA) {
      if (motivo.includes(DECISION_PENDIENTE)) console.log(`      · ${ruta}`);
    }
  }
}

if (process.argv[1] && process.argv[1].endsWith("check-rutas-huerfanas.mjs")) {
  principal();
}
