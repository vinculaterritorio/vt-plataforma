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
 *  - Esquemas `javascript:`, `vbscript:` y `data:text/html`: ejecutan si el
 *    valor acaba en un `href` o un `src`, sin necesidad de etiqueta.
 *  - `on` + tres letras o más + `=` como palabra: la forma de un manejador de
 *    evento (`onload=`, `onerror=`, `oncut=`) por si el texto se interpolara en
 *    un atributo. Tres letras como mínimo para no rechazar «once = 11» ni
 *    «onda=», que son castellano.
 *
 * Qué NO se hace: no se limpia ni se reescribe el texto. Reescribir guarda
 * algo distinto de lo que la persona escribió sin decírselo; rechazar le dice
 * qué pasó y le deja decidir. Tampoco es una lista de palabras prohibidas:
 * «documento», «ventana», «importar» o «script» sueltos son texto.
 *
 * Las expresiones no llevan la bandera `g`. Con ella, `RegExp.test` recuerda
 * la posición y la llamada siguiente dice que un texto limpio está sucio.
 */

import { DomainError, ErrorCodes } from "@vt/contracts";

const MARCAS: readonly RegExp[] = [
  /<[a-z!/?]/i,
  /\b(?:javascript|vbscript)\s*:/i,
  /\bdata\s*:\s*text\/html/i,
  /\bon[a-z]{3,}\s*=/i,
];

export function esSeguro(entrada: string | null | undefined): boolean {
  if (!entrada) return true;
  return !MARCAS.some((patron) => patron.test(entrada));
}

/**
 * Nombre legible de los campos que más se escriben. El resto se nombra por su
 * clave: una etiqueta inventada sería peor que la clave tal cual.
 */
const ETIQUETAS: Record<string, string> = {
  title: "título",
  description: "descripción",
  territory: "territorio",
  objective: "objetivo",
  scope: "alcance",
  summary: "resumen",
  mitigation: "mitigación",
  finalText: "texto final",
  fileName: "nombre del archivo",
  reason: "motivo",
  note: "nota",
  closureNote: "nota de cierre",
  rationale: "fundamento",
  content: "contenido",
  message: "mensaje",
  legalName: "razón social",
};

const etiqueta = (campo: string): string => {
  const hoja = campo.split(/[.[\]]/).filter(Boolean).pop() ?? campo;
  const nombre = ETIQUETAS[hoja];
  return nombre && hoja === campo ? nombre : nombre ? `${nombre} (${campo})` : campo;
};

/** El error, en un solo sitio: la misma frase para el pipe y los servicios. */
export function errorDeMarcas(campo: string): DomainError {
  return new DomainError(
    ErrorCodes.VALIDATION_FAILED,
    `El campo «${etiqueta(campo)}» trae etiquetas HTML o código (por ejemplo «<img», «<script» o «javascript:») y no se guardó nada. Escríbelo como texto, sin esas marcas, y vuelve a guardar.`,
  );
}

/** Lanza `VT_VALIDATION_FAILED` si el valor trae marcas. `null` y vacío pasan. */
export function validarTextoLibre(campo: string, valor: unknown): void {
  if (typeof valor !== "string" || esSeguro(valor)) return;
  throw errorDeMarcas(campo);
}

/** Nombre histórico, usado por `need.service`. Misma regla. */
export const validarCampoDeNecesidad = (campo: string, valor: string | null | undefined): void =>
  validarTextoLibre(campo, valor);

/**
 * Recorre un cuerpo JSON y valida cada cadena, y también cada CLAVE: una clave
 * con marcas no la lee ningún servicio hoy, pero un cuerpo que se guarde entero
 * (jsonb) la guardaría. Devuelve el mismo objeto: no se reescribe nada.
 */
export function validarCuerpo(valor: unknown, ruta = ""): void {
  if (typeof valor === "string") {
    validarTextoLibre(ruta || "cuerpo", valor);
    return;
  }
  if (Array.isArray(valor)) {
    valor.forEach((v, i) => validarCuerpo(v, `${ruta}[${i}]`));
    return;
  }
  if (valor !== null && typeof valor === "object") {
    for (const [clave, v] of Object.entries(valor as Record<string, unknown>)) {
      if (!esSeguro(clave)) throw errorDeMarcas(ruta || "cuerpo");
      validarCuerpo(v, ruta ? `${ruta}.${clave}` : clave);
    }
  }
}

/** Un CUT de comuna son cinco dígitos. Otra cosa es el nombre, y se conserva. */
export function esValidoCUT(cut: string | null | undefined): boolean {
  return typeof cut === "string" && /^\d{5}$/.test(cut);
}
