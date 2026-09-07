/**
 * De dónde salió cada campo — VT-M12-RF-010.
 *
 * «Distinguir sugerencia de IA de dato validado». La tabla y el porqué de su
 * forma están en `db/migrations/0044`; aquí sólo está el uso.
 *
 * La regla es una y vale para todo lo que escriba en un campo de dominio:
 *
 *   · si lo escribió una persona a mano  -> 'manual'
 *   · si lo propuso la IA y se aplicó tal cual -> 'ia'
 *   · si lo propuso la IA y la persona lo cambió antes -> 'ia_editado'
 *
 * Y una consecuencia que conviene tener presente: **editar a mano un campo que
 * antes vino de la IA lo devuelve a 'manual'**. Es lo correcto —quien lo reescribe
 * se hace responsable de lo que queda— y por eso `guardarBorrador` marca sin
 * preguntar qué había antes.
 */
import type { RequestContext } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { withTenantContext } from "@vt/auth";

export const ORIGENES = ["manual", "ia", "ia_editado"] as const;
export type Origen = (typeof ORIGENES)[number];

/** Lo que el registro de disposiciones de una sugerencia significa como origen. */
export const ORIGEN_POR_DISPOSICION: Record<string, Origen> = {
  applied: "ia",
  applied_edited: "ia_editado",
};

/**
 * Deja escrito de dónde vino el valor que hay AHORA en ese campo. Reemplaza lo
 * anterior: la pregunta es por el dato actual, y el rastro de los cambios es
 * `audit_event`.
 */
export const marcarOrigen = async (
  tx: Tx,
  ctx: RequestContext,
  sujeto: "need" | "challenge",
  sujetoId: string,
  campos: string[],
  origen: Origen,
): Promise<void> => {
  if (campos.length === 0) return;
  await withTenantContext(tx, ctx, async (t) => {
    for (const campo of campos) {
      await t.query(
        `INSERT INTO field_origin
           (organization_id, subject_type, subject_id, field, origin, decided_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT ON CONSTRAINT field_origin_pk
         DO UPDATE SET origin = EXCLUDED.origin,
                       decided_by = EXCLUDED.decided_by,
                       decided_at = now()`,
        [ctx.organizationId, sujeto, sujetoId, campo, origen, ctx.identityId],
      );
    }
  });
};

/** Lo que sabe la aplicación del origen de los campos de un objeto. */
export const origenesDe = async (
  tx: Tx,
  ctx: RequestContext,
  sujeto: "need" | "challenge",
  sujetoId: string,
): Promise<Record<string, Origen>> =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = (await t.query(
      `SELECT field, origin FROM field_origin
        WHERE subject_type = $1 AND subject_id = $2`,
      [sujeto, sujetoId],
    )) as unknown;
    const salida: Record<string, Origen> = {};
    for (const fila of Array.isArray(filas) ? (filas as Record<string, string>[]) : []) {
      salida[String(fila.field)] = String(fila.origin) as Origen;
    }
    return salida;
  });
