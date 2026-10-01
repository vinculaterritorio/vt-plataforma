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

const FECHA_DE_INVITACION: DesajusteConocido = {
  motivo:
    "creadaEn llega como `Date.toString()` («Thu Oct 01 2026 20:13:34 GMT-0300 (hora de verano de Chile)») " +
    "y el contrato promete `format: date-time`: `db/membresia-pendiente.repository.ts` hace " +
    "`String(f.creada_en)` en vez de `toISOString()`. El texto depende de la zona y del idioma del servidor",
  issue: "propuesta en la entrega de #312 (defecto del API: fecha de invitación sin formato ISO)",
};

export const DESAJUSTES_CONOCIDOS: Readonly<Record<string, DesajusteConocido>> = {
  "POST /admin/memberships/invitations": FECHA_DE_INVITACION,
  "GET /admin/memberships/invitations": FECHA_DE_INVITACION,
};
