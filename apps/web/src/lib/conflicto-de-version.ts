/**
 * ¿Este 409 es porque OTRA PERSONA guardó mientras yo editaba? (#316, B-06)
 *
 * Las fichas de necesidad y de desafío mandan `expectedVersion` al guardar. El
 * mismo PATCH responde 409 `VT_CONFLICT` por dos causas distintas, y el API las
 * marca en `error.details[0].reason` (contrato: esquema `Error` de
 * `specs/001-vs01/contracts/openapi.yaml`):
 *
 *   · `version_mismatch` → la versión enviada no es la guardada: otra sesión
 *     guardó antes. Es el aviso de conflicto de versión.
 *   · `not_draft`        → el recurso ya no está en borrador. No es de versión:
 *     se muestra el mensaje del servidor, como con cualquier otro error.
 *
 * SE LEE EL MOTIVO, y nada más. Ni la frase —una frase no es un contrato— ni una
 * relectura del recurso para compararlo, que es lo que esto hacía mientras el
 * API no marcaba el motivo: costaba un GET tras cada 409.
 *
 * SIN `reason` (un API anterior a ese cambio, un 409 de otra causa, un motivo
 * que este cliente no conoce) NO SE AFIRMA NADA: no es un conflicto de versión
 * hasta que el servidor lo diga, y la ficha deja el mensaje del servidor. No se
 * conserva la relectura como respaldo: serían dos formas de decidir lo mismo, y
 * la segunda sólo correría contra un API que ya no existe.
 *
 * `services/api.ts` deja `details` en el `Error` que lanza (`errorDeRespuesta`),
 * y el proxy de la web reenvía el cuerpo tal cual.
 */

export type MotivoDeConflicto = 'version_mismatch' | 'not_draft';

/** El 409 `VT_CONFLICT` tal como lo deja `services/api.ts` en el `Error`. */
export function esConflicto(error: unknown): boolean {
  const e = error as { status?: unknown; code?: unknown } | null;
  return e?.status === 409 && e?.code === 'VT_CONFLICT';
}

/** El motivo que marcó el servidor, o `null` si no marcó ninguno conocido. */
export function motivoDelConflicto(error: unknown): MotivoDeConflicto | null {
  if (!esConflicto(error)) return null;
  const detalles = (error as { details?: unknown }).details;
  if (!Array.isArray(detalles)) return null;
  const primero = detalles[0] as { reason?: unknown } | null | undefined;
  const motivo = primero?.reason;
  return motivo === 'version_mismatch' || motivo === 'not_draft' ? motivo : null;
}

export function esConflictoDeVersion(error: unknown): boolean {
  return motivoDelConflicto(error) === 'version_mismatch';
}
