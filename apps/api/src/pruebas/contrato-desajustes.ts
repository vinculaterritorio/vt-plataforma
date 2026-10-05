/**
 * Respuestas que HOY no cumplen su esquema del contrato y cuyo arreglo no cabe
 * en el commit que las encontró (#312).
 *
 * Es una lista de DEFECTOS, no de permisos. Cada entrada nombra la operación,
 * qué falla y la issue donde se decide. Mientras esté aquí:
 *
 *   · la operación NO cuenta como validada en el contador de cobertura;
 *   · su desajuste no pone en rojo la suite que la llama;
 *   · `contrato-cobertura-de-respuestas.test.ts` exige que el desajuste SIGA
 *     ocurriendo: una entrada que sobrevive a su arreglo se pone en rojo y hay
 *     que borrarla. Una excepción que vive más que su motivo es un permiso.
 *
 * Lo que NO va aquí: un desajuste donde el API es lo correcto y el contrato va
 * por detrás. Eso se arregla en el contrato, en el mismo commit.
 */
export interface DesajusteConocido {
  /** Qué no cumple, en una línea. */
  motivo: string;
  /** Dónde se decide o se arregla. */
  issue: string;
}

/*
 * Vacía desde el 05-10-2026. Las dos entradas que tuvo —`POST` y
 * `GET /admin/memberships/invitations`, con `creadaEn` como `Date.toString()`
 * en vez de ISO 8601— se arreglaron en el producto
 * (`db/membresia-pendiente.repository.ts`) y se borraron en ese commit.
 */
export const DESAJUSTES_CONOCIDOS: Readonly<Record<string, DesajusteConocido>> = {};
