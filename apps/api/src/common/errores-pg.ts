/**
 * Traducir una violación de restricción de PostgreSQL a un error de dominio.
 *
 * ─── POR QUÉ AQUÍ Y NO EN EL FILTRO GLOBAL ────────────────────────────────────
 * El filtro global convierte toda excepción que no reconoce en 500 y, con
 * razón, no deja salir el texto del driver: trae nombres de tabla y de
 * restricción (B3 §32). Traducir allí por código SQL (23505 → 409) daría un
 * mensaje genérico —«ya existe»— que no dice qué hacer. Quien sabe qué
 * significa `internship_assignment_unica` para una persona es el servicio que
 * escribe la fila, así que cada servicio declara SUS restricciones con SU
 * mensaje y esta función sólo hace el emparejamiento. Lo que no está en la
 * tabla se relanza tal cual: seguirá siendo un 500, que es lo honesto para un
 * caso que nadie previó (#284, hallazgos H-71-05 y H-71-06).
 *
 * Los tres códigos que pueden llegar desde una escritura normal:
 *   23505 unique_violation      → 409 VT_CONFLICT
 *   23503 foreign_key_violation → 409 VT_CONFLICT (o 404 si la tabla lo dice)
 *   23514 check_violation       → 400 VT_VALIDATION_FAILED
 *
 * Y uno que sólo se traduce si la tabla nombra la restricción, porque lo firma
 * un disparador con `CONSTRAINT` (0113, #388):
 *   42501 insufficient_privilege → 403 VT_AUTH_FORBIDDEN
 * Un 42501 sin restricción (un privilegio de columna que falta) no está en
 * ninguna tabla y sigue siendo un 500.
 */
import { DomainError, ErrorCodes, type ErrorCode } from "@vt/contracts";

export interface Traduccion {
  mensaje: string;
  /** Por defecto: 23514 → VALIDATION_FAILED; 23505 y 23503 → CONFLICT. */
  codigo?: ErrorCode;
}

const CODIGOS_DE_RESTRICCION = new Set(["23505", "23503", "23514", "42501"]);

const campo = (e: unknown, clave: "code" | "constraint"): string =>
  typeof e === "object" && e !== null && clave in e
    ? String((e as Record<string, unknown>)[clave] ?? "")
    : "";

/** El código SQLSTATE de un error de node-postgres, o "" si no lo trae. */
export const codigoPg = (e: unknown): string => campo(e, "code");

/**
 * Ejecuta `fn` y, si PostgreSQL rechaza por una restricción de `porRestriccion`,
 * lanza el DomainError con el mensaje escrito para esa restricción.
 */
export const traducirRestricciones = async <T>(
  fn: () => Promise<T>,
  porRestriccion: Readonly<Record<string, Traduccion>>,
): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    const sqlstate = codigoPg(e);
    const traduccion = CODIGOS_DE_RESTRICCION.has(sqlstate)
      ? porRestriccion[campo(e, "constraint")]
      : undefined;
    if (!traduccion) throw e;
    const codigo =
      traduccion.codigo ??
      (sqlstate === "23514"
        ? ErrorCodes.VALIDATION_FAILED
        : sqlstate === "42501"
          ? ErrorCodes.AUTH_FORBIDDEN
          : ErrorCodes.CONFLICT);
    throw new DomainError(codigo, traduccion.mensaje);
  }
};
