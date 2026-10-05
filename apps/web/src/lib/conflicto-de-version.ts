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
 * SE LEE EL MOTIVO. Ni la frase —una frase no es un contrato— ni, si el
 * motivo viene, una relectura del recurso: con `reason` no sale ningún GET.
 *
 * RESPALDO, SÓLO SIN MOTIVO CONOCIDO: se relee el recurso y se decide con
 * hechos, que es lo que esto hacía antes de que el API marcara el motivo
 * (75bdba1). Existe por la VENTANA DE DESPLIEGUE: empujar `main` publica la web
 * (Vercel) y no el API (Railway, a mano), así que una web nueva habla un rato
 * con un API anterior a f618ee1, que no manda `reason`. Sin esto, un conflicto
 * real de versión mostraría sólo la frase del servidor, sin el aviso ni la
 * salida «ver la versión actual».
 *
 *   · ya no es editable            → conflicto de estado (el API lo mira antes
 *                                    que la versión). No es de versión.
 *   · su versión no es la enviada  → con esa `expectedVersion` el guardado no
 *                                    podía pasar: es de versión.
 *   · misma versión, sigue editable, o no se pudo leer → no se afirma nada; la
 *     ficha deja el mensaje del servidor.
 *
 * SE PUEDE RETIRAR cuando producción corra un API con f618ee1 o posterior
 * (`pnpm vigilar`: el commit que anuncia `/health`) y no quede vuelta atrás
 * prevista a uno anterior. Al retirarlo se van también `versionEnviada`,
 * `releer` y `esEditable` de la firma.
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

/** Lo mínimo que hace falta saber del recurso releído. */
interface Releido {
  version: number;
}

/**
 * `releer` sólo se llama si el 409 no trae un motivo conocido. Lo que devuelve
 * no se pone en los campos: sirve para decidir, y nada más.
 */
export async function esConflictoDeVersion<T extends Releido>(
  error: unknown,
  versionEnviada: number,
  releer: () => Promise<T>,
  esEditable: (recurso: T) => boolean,
): Promise<boolean> {
  if (!esConflicto(error)) return false;
  const motivo = motivoDelConflicto(error);
  if (motivo !== null) return motivo === 'version_mismatch';

  // Respaldo para un API que no marca el motivo (ver la cabecera).
  let actual: T;
  try {
    actual = await releer();
  } catch {
    return false;
  }
  if (!esEditable(actual)) return false;
  return actual.version !== versionEnviada;
}
