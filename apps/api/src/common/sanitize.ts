/**
 * Texto de usuario sin marcas ejecutables. VT-03, VT-07 (#219).
 *
 * UNA sola regla para toda la API. Hasta el 29-09-2026 había dos: esta, que
 * sólo miraban `title` y `description` de una necesidad, y otra lista distinta
 * en `sanitize.pipe.ts`, colgada sólo de `POST /needs`. El `PATCH` no pasaba
 * por la segunda y la primera no miraba `territory`, así que
 * `{"territory":"<img src=x onerror=…>"}` se guardaba con 200. Y el pipe
 * lanzaba `Error`, no `DomainError`: el ataque se bloqueaba con un 500
 * genérico que no decía qué pasó ni qué hacer. Hoy la regla vive aquí, la
 * aplica a todo cuerpo JSON `TextoSinMarcasPipe` (global, `APP_PIPE`) y los
 * servicios que escriben texto la vuelven a llamar como defensa en
 * profundidad: el mismo código, no una copia.
 *
 * Qué se rechaza, y por qué exactamente eso:
 *
 *  - `<` seguido de letra, `/`, `!` o `?`. Es la condición con la que el
 *    tokenizador HTML abre una etiqueta, un cierre, un comentario o una
 *    declaración. Cualquier otro `<` —«<5 hectáreas», «a < b»— lo emite como
 *    texto, y rechazarlo impediría escribir prosa. Sin etiqueta no hay dónde
 *    colgar `onerror=` ni `<script>`.
 *    EXCEPCIÓN: un correo o una URL `http(s)` entre ángulos —«Juan
 *    <juan@ubb.cl>», «<https://www.gore.cl>»—, que es como se pega un contacto
 *    o un enlace desde el correo. Se admiten sólo si no traen espacio, comilla,
 *    `=` ni otro `<`: sin eso el tokenizador no puede formar un atributo con
 *    valor, y una etiqueta sin atributos con valor no ejecuta nada.
 *  - Un esquema `javascript:`, `vbscript:` o `data:text/html` AL INICIO del
 *    valor, que es donde lo ejecuta un `href` o un `src`. Se mira después de
 *    quitar TAB, LF y CR, porque el analizador de URL de WHATWG los elimina:
 *    «java\tscript:alert(1)» en un `href` ES `javascript:` (QA CONTRA, #219).
 *    Anclado al inicio, «Curso de JavaScript: fundamentos» es prosa y pasa.
 *  - `on` + el nombre de un evento del DOM + `=`: `onerror=`, `onload=`,
 *    `onmouseover=`… por si el texto acabara interpolado en un atributo. Es una
 *    lista de eventos y no «`on` + letras», porque «online = 30 %», «ongoing=»,
 *    «once = 11» u «onda=» son texto. La regla primaria es la de etiqueta: sin
 *    etiqueta no hay atributo, y un evento nuevo que no esté en la lista sólo
 *    importaría si alguien pintara el texto dentro de un atributo sin comillas.
 *
 * Aparte, con su propio mensaje: U+0000. PostgreSQL no lo admite en `text`
 * («invalid byte sequence 0x00») y sin esto salía un 500.
 *
 * Qué NO se hace: no se limpia ni se reescribe el texto. Reescribir guarda
 * algo distinto de lo que la persona escribió sin decírselo; rechazar le dice
 * qué pasó y le deja decidir. Tampoco es una lista de palabras prohibidas:
 * «documento», «ventana», «importar» o «script» sueltos son texto.
 *
 * Límites conocidos, escritos para que nadie los descubra en producción:
 *  - «a<b» pegado a una letra se rechaza («caudal a<b en verano»): para el
 *    tokenizador es una etiqueta `<b …>`. Escribir «a < b» pasa.
 *  - Una URL entre ángulos con `=` (`<https://x.cl/?a=b>`) se rechaza.
 *  - Las entidades (`&lt;script&gt;`, `javascript&colon;`) se guardan tal cual:
 *    React no las decodifica ni en texto ni en atributos, así que se ven
 *    literales y no ejecutan.
 *
 * Las expresiones que se usan con `test` no llevan la bandera `g`. Con ella,
 * `RegExp.test` recuerda la posición y la llamada siguiente dice que un texto
 * limpio está sucio.
 */

import { DomainError, ErrorCodes } from "@vt/contracts";

const APERTURA_DE_ETIQUETA = /<[a-z!/?]/i;

/**
 * Correo o URL http(s) entre ángulos, sin nada que pueda formar un atributo
 * con valor. Sin cuantificadores anidados (`security/detect-unsafe-regex`).
 */
const ENTRE_ANGULOS_PERMITIDO = /<(?:[\w.+-]+@[\w-]+\.[\w.-]+|https?:\/\/[^\s<>"'`=]+)>/gi;

/**
 * El esquema, mirado sobre el valor sin TAB/LF/CR y sin los caracteres de
 * control y espacios iniciales (`sinPrefijoDeUrl`), que es lo que hace el
 * analizador de URL antes de leerlo.
 *
 * `data:` sólo cuenta con la forma de una URL de datos de verdad: el tipo
 * seguido de `;` (parámetros) o de la coma que abre el contenido. Sin eso el
 * navegador no la carga, y así «Data: text/html no aplica» —que empieza
 * igual— es prosa.
 */
const ESQUEMA_EJECUTABLE = /^(?:(?:javascript|vbscript)\s*:|data\s*:\s*text\/html\s*[;,])/i;

/**
 * Invisibles que se quitan de TODO el valor antes de mirar el esquema: TAB, LF
 * y CR (el analizador de URL los elimina) y los espacios Unicode y de ancho
 * cero (U+0085, U+00A0, U+1680, U+2000–U+200B, U+2028, U+2029, U+202F,
 * U+205F, U+3000, U+FEFF). Estos últimos no los quita el navegador —un href
 * con «java» + U+200B + «script:» no ejecuta—, pero sin quitarlos la promesa
 * «se rechaza javascript:» se sortea con un carácter que nadie ve (QA CONTRA
 * it. 3, #219). Es defensa en profundidad para el día en que otro consumidor
 * normalice el texto. Sólo afecta a la comprobación: el texto se guarda tal
 * cual lo escribió la persona.
 */
const INVISIBLES = /[\t\n\r\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff]/g;

/** Quita los INVISIBLES de todo el valor y, del inicio, todo carácter <= U+0020. */
function sinPrefijoDeUrl(entrada: string): string {
  const sinInvisibles = entrada.replace(INVISIBLES, "");
  let i = 0;
  while (i < sinInvisibles.length && sinInvisibles.charCodeAt(i) <= 0x20) i++;
  return sinInvisibles.slice(i);
}

/**
 * `on` + el nombre de un evento del DOM (HTML, SVG, animaciones, punteros,
 * medios) + `=`. Los sufijos `\w*` cubren familias (`onmouseover`,
 * `onkeydown`, `onpointerup`, `onanimationend`…). Literal y no construida
 * con `new RegExp`, para que el linter pueda leerla.
 */
const MANEJADOR_DE_EVENTO =
  /\bon(?:abort|afterprint|animation\w*|auxclick|before\w+|begin|blur|cancel|canplay\w*|change|click|close|command|content\w+|contextmenu|copy|cuechange|cut|dblclick|drag\w*|drop|durationchange|emptied|end|ended|error|focus\w*|formdata|fullscreen\w*|gotpointercapture|hashchange|input|invalid|key\w+|languagechange|load\w*|lostpointercapture|message\w*|mouse\w+|offline|online|page\w+|paste|pause|play\w*|pointer\w+|popstate|progress|ratechange|readystatechange|rejectionhandled|repeat|reset|resize|scroll\w*|search|security\w+|seek\w+|select\w*|show|slotchange|stalled|storage|submit|suspend|timeupdate|toggle|touch\w+|transition\w+|unhandledrejection|unload|visibilitychange|volumechange|waiting|webkit\w+|wheel|zoom)\s*=/i;

export function esSeguro(entrada: string | null | undefined): boolean {
  if (!entrada) return true;
  const sinContactos = entrada.replace(ENTRE_ANGULOS_PERMITIDO, "");
  if (APERTURA_DE_ETIQUETA.test(sinContactos)) return false;
  if (MANEJADOR_DE_EVENTO.test(entrada)) return false;
  if (ESQUEMA_EJECUTABLE.test(sinPrefijoDeUrl(entrada))) return false;
  return true;
}

/**
 * Nombre en castellano de cada clave de texto que la API recibe en un cuerpo.
 * Sale de los `@Body()` de `controllers/` y de los `*Input` de `modules/`
 * (29-09-2026). Una clave que no esté aquí se nombra «un campo («clave»)»:
 * se entiende, pero es la señal de que falta añadirla.
 */
const ETIQUETAS: Record<string, string> = {
  // necesidades, desafíos, proyectos
  title: "título", titulo: "título", description: "descripción", territory: "territorio",
  objective: "objetivo", scope: "alcance", summary: "resumen", mitigation: "mitigación",
  likelihood: "probabilidad", impact: "impacto", finalText: "texto final",
  suggestionId: "sugerencia", disposition: "decisión sobre la sugerencia",
  closureNote: "nota de cierre", priority: "prioridad", status: "estado",
  // organización
  legalName: "razón social", name: "nombre", abbreviation: "sigla", email: "correo",
  website: "sitio web", comunaCut: "comuna", communeCut: "comuna", cobertura: "cobertura", kind: "tipo",
  // archivos
  fileName: "nombre del archivo", mimeType: "tipo de archivo", contentBase64: "contenido del archivo",
  csv: "planilla CSV",
  // texto libre de los demás módulos
  reason: "motivo", note: "nota", rationale: "fundamento", content: "contenido",
  message: "mensaje", motivation: "motivación", statement: "enunciado", context: "contexto",
  reference: "referencia", response: "respuesta", result: "resultado", decision: "decisión",
  label: "etiqueta", personLabel: "nombre de la persona", place: "lugar", modality: "modalidad",
  role: "rol", origin: "origen", visibility: "visibilidad", severity: "gravedad",
  source: "fuente", sourceNote: "nota de la fuente", sourceUrl: "enlace de la fuente",
  officialUrl: "enlace oficial", currency: "moneda", topic: "tema", topics: "temas",
  text: "texto", texto: "texto", nota: "nota", motivo: "motivo", nombre: "nombre",
  etiqueta: "etiqueta", scopeLabel: "ámbito", taxonomyLabel: "clasificación",
  externalLabel: "nombre externo", organizationName: "nombre de la organización",
  personName: "nombre de la persona", unit: "unidad", availability: "disponibilidad",
  outcome: "resultado", code: "código", level: "nivel", valor: "valor",
};

export function etiqueta(campo: string): string {
  const hoja = campo.split(/[.[\]]/).filter(Boolean).pop() ?? campo;
  const nombre = ETIQUETAS[hoja];
  if (!nombre) return `un campo («${campo}»)`;
  return hoja === campo ? `«${nombre}»` : `«${nombre}» (${campo})`;
}

const error = (campo: string, que: string, hacer: string): DomainError =>
  new DomainError(
    ErrorCodes.VALIDATION_FAILED,
    `El campo ${etiqueta(campo)} ${que} y no se guardó nada. ${hacer}`,
    [{ field: campo }],
  );

/** El error de marcas, en un solo sitio: la misma frase para el pipe y los servicios. */
export function errorDeMarcas(campo: string): DomainError {
  return error(
    campo,
    "trae etiquetas HTML o código (por ejemplo «<img», «<script» o «javascript:»)",
    "Escríbelo como texto, sin esas marcas, y vuelve a guardar.",
  );
}

/** Lanza `VT_VALIDATION_FAILED` si el valor trae marcas o U+0000. `null` y vacío pasan. */
export function validarTextoLibre(campo: string, valor: unknown): void {
  if (typeof valor !== "string") return;
  if (valor.includes("\u0000")) {
    throw error(
      campo,
      "trae un carácter nulo (U+0000), que no se puede guardar",
      "Suele venir de copiar desde otro programa: vuelve a escribir el texto o pégalo como texto sin formato.",
    );
  }
  if (!esSeguro(valor)) throw errorDeMarcas(campo);
}

/**
 * Un campo de texto, visto por el servicio que lo escribe: ausente o `null`
 * pasan; cualquier cosa que no sea texto es 400. Sin esto, un `title` enviado
 * como lista llegaba a `pg` y se guardaba como literal de arreglo
 * (`{"a","b"}`) — QA CONTRA, #219.
 */
export function validarCampoDeTexto(campo: string, valor: unknown): void {
  if (valor === undefined || valor === null) return;
  if (typeof valor !== "string") {
    throw error(
      campo,
      `tiene que ser texto y llegó ${Array.isArray(valor) ? "una lista" : `un valor de tipo ${typeof valor}`}`,
      "Envíalo como texto y vuelve a guardar.",
    );
  }
  validarTextoLibre(campo, valor);
}

/** Varios campos de texto de una entrada, con `validarCampoDeTexto`. */
export function validarCamposDeTexto(input: unknown, campos: readonly string[]): void {
  if (input === null || typeof input !== "object") return;
  for (const campo of campos) validarCampoDeTexto(campo, (input as Record<string, unknown>)[campo]);
}

/** Nombre histórico, usado por `need.service`. Misma regla. */
export const validarCampoDeNecesidad = (campo: string, valor: unknown): void =>
  validarCampoDeTexto(campo, valor);

/**
 * Nombre que viene de fuera (claim `name` del proveedor de identidad) y se
 * guarda en `person.full_name`. No pasa por ningún pipe: si trae marcas o
 * U+0000, se guarda el respaldo en vez de rechazar el ingreso, porque la
 * persona no escribió ese valor en esta aplicación y no puede corregirlo aquí.
 */
export function nombreVisibleSeguro(nombre: unknown, respaldo: string): string {
  if (typeof nombre !== "string") return respaldo;
  const limpio = nombre.trim();
  if (!limpio || limpio.includes("\u0000") || !esSeguro(limpio)) return respaldo;
  return limpio;
}

/**
 * Más niveles que esto no los manda ningún formulario (el más hondo, la
 * cobertura de una organización, tiene dos). Sin tope, 30.000 listas anidadas
 * en 60 KB tumbaban la pila y salía un 500 en TODA ruta con cuerpo.
 */
export const PROFUNDIDAD_MAXIMA = 32;

/**
 * Recorre un cuerpo JSON y valida cada cadena y también cada CLAVE: una clave
 * con marcas no la lee ningún servicio hoy, pero un cuerpo que se guarde entero
 * (jsonb) la guardaría. Iterativo, con tope de profundidad: sin recursión no
 * hay pila que desbordar. No reescribe nada.
 */
export function validarCuerpo(valor: unknown): void {
  const pendientes: Array<{ v: unknown; ruta: string; nivel: number }> = [
    { v: valor, ruta: "", nivel: 0 },
  ];
  while (pendientes.length > 0) {
    const { v, ruta, nivel } = pendientes.pop()!;
    if (typeof v === "string") {
      validarTextoLibre(ruta || "cuerpo", v);
      continue;
    }
    if (v === null || typeof v !== "object") continue;
    if (nivel >= PROFUNDIDAD_MAXIMA) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        `Los datos vienen anidados más de ${PROFUNDIDAD_MAXIMA} niveles y no se guardó nada. Envíalos con la forma que pide el formulario.`,
      );
    }
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) {
        pendientes.push({ v: v[i], ruta: `${ruta}[${i}]`, nivel: nivel + 1 });
      }
      continue;
    }
    const entradas = Object.entries(v as Record<string, unknown>);
    for (let i = entradas.length - 1; i >= 0; i--) {
      const [clave, hijo] = entradas[i]!;
      if (clave.includes("\u0000") || !esSeguro(clave)) throw errorDeMarcas(ruta || "cuerpo");
      pendientes.push({ v: hijo, ruta: ruta ? `${ruta}.${clave}` : clave, nivel: nivel + 1 });
    }
  }
}

/** Un CUT de comuna son cinco dígitos. Otra cosa es el nombre, y se conserva. */
export function esValidoCUT(cut: string | null | undefined): boolean {
  return typeof cut === "string" && /^\d{5}$/.test(cut);
}
