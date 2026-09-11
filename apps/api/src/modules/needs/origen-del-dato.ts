/**
 * De dónde salió cada campo — VT-M12-RF-010.
 *
 * «Distinguir sugerencia de IA de dato validado». La tabla y el porqué de su
 * forma están en `db/migrations/0044`; aquí sólo está el uso.
 *
 * ─────────────────────────────────────────────── LOS OTROS TRES QUE CIERRA
 *
 * Tres declaraciones de trazabilidad decían lo mismo desde sitios distintos, y
 * ellas mismas lo anticipaban —«es la misma carencia que VT-M12-RF-010, y se
 * cierra con ella»—:
 *
 *   VT-DAT-002    distinguir datos declarados, calculados y sugeridos por IA
 *   VT-AI-01-002  diferenciar información declarada de sugerencias de IA
 *   VT-AI-01-004  permitir aceptar, corregir o rechazar sugerencias
 *
 * `VT-DAT-002` pide TRES categorías —«declarados, calculados y sugeridos por
 * IA»— y este vocabulario tiene dos. No es un descuido y no se arregla añadiendo
 * un valor `'calculado'` al CHECK, porque sería un valor que nadie escribiría
 * nunca: **un dato calculado en este sistema no se puede declarar**. Las cuatro
 * columnas `GENERATED ALWAYS AS ... STORED` que existen —`challenge.matchable`,
 * `match_candidate.invitable`, `internship_application.assignable`,
 * `training_gap.clusterable`— las rechaza PostgreSQL al escribirlas, por INSERT
 * y por UPDATE, con dos errores distintos. La distinción que pide el requisito
 * está impuesta por el motor de la forma más fuerte que hay: el valor declarado
 * no cabe. Está medido en `origen-del-dato-http.test.ts`, no supuesto.
 *
 * El tercero merece una nota. Aceptar y rechazar existían **de facto**: la
 * salida de la IA no se persiste, así que la persona copiaba lo que quisiera y
 * descartaba el resto. Lo que no quedaba era **registro de qué se aceptó**, y
 * sin eso «aceptar una sugerencia» y «escribirlo a mano» son indistinguibles al
 * día siguiente. Los tres valores de `origin` son ese registro, y `ia_editado`
 * es literalmente «corregir».
 *
 * Este texto iba a ir en la cabecera de la migración 0044, y no puede: la 0044
 * está sellada (ADR-072) y editarla —aunque sea un comentario— es exactamente lo
 * que el sello impide. El control saltó a la hora de haberlo escrito, sobre
 * quien lo escribió, y la respuesta correcta era mover el texto, no volver a
 * sellar.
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
