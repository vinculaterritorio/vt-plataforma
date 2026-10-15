/**
 * Qué commit corre este proceso — #237 (R27-P0-07), sobre #173.
 *
 * Una sola respuesta para las dos preguntas que la hacen: la línea `[build]` del
 * arranque (`main.ts`) y el campo `commit` de `/health`. Dos lectores que
 * calculan por separado acaban discrepando, y el día que discrepen nadie sabe a
 * cuál creerle.
 *
 * ---------------------------------------------------------- DE DÓNDE SALE
 *
 * Dos fuentes, en este orden:
 *
 *   1. El fichero `apps/api/.vt-commit`, que escribe el `Dockerfile` EN TIEMPO
 *      DE CONSTRUCCIÓN a partir del argumento `VT_COMMIT`. Va dentro de la
 *      imagen: una vuelta atrás a una imagen anterior trae su propio fichero.
 *   2. La variable de entorno `VT_COMMIT`, que `scripts/desplegar-api.sh` fija
 *      como variable del servicio en Railway. Vive en la configuración, no en la
 *      imagen: una vuelta atrás desde el panel la deja apuntando al commit nuevo
 *      con la imagen vieja. Por eso va SEGUNDA.
 *
 * El fichero sólo gana si trae un SHA válido. Una imagen construida sin el
 * argumento lo trae con `desconocido`, que no es un SHA, y entonces manda la
 * variable: exactamente el comportamiento de antes de #237.
 *
 * ---------------------------------------------------------- QUÉ DEVUELVE
 *
 * Un SHA hexadecimal en minúsculas de 7 a 40 caracteres, o `null`. Nunca un
 * valor inventado ni uno «parecido»: `abc1234-sucio`, un SHA en mayúsculas o
 * cualquier texto con espacios o marcas es `null`. Como el valor sale en una
 * respuesta pública, validar aquí es también lo que impide reflejar lo que
 * alguien haya metido en la variable.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SHA = /^[0-9a-f]{7,40}$/;

/** Donde el `Dockerfile` deja el commit. `src/..` = `apps/api/`. */
export const FICHERO_DE_COMMIT = join(__dirname, "..", ".vt-commit");

/** El valor si es un SHA; si no, null. */
export function comoSha(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return SHA.test(limpio) ? limpio : null;
}

function leerFichero(ruta: string): string | null {
  try {
    // Sólo se llama con FICHERO_DE_COMMIT (`:39`, `:65`), compuesta de __dirname y un nombre constante; sin entrada externa.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    return readFileSync(ruta, "utf8");
  } catch {
    return null;
  }
}

/**
 * El commit de este proceso, o null si no se sabe.
 *
 * Los parámetros existen para las pruebas; en producción se llama sin ninguno.
 */
export function commitDeBuild(
  entorno: NodeJS.ProcessEnv = process.env,
  leer: (ruta: string) => string | null = leerFichero,
): string | null {
  return comoSha(leer(FICHERO_DE_COMMIT)) ?? comoSha(entorno.VT_COMMIT);
}
