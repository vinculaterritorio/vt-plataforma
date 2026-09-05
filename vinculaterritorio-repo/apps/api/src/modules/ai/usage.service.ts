/**
 * Registro de uso de IA — M12, RF-004 y RF-005.
 * DDL: db/migrations/0022_registro_de_ia.sql.
 *
 * Proveedor y modelo ya se anotaban en el historial de auditoría. El consumo no,
 * y sin él el registro no sirve para lo único que sirve un registro de consumo:
 * decidir. Saber que se usa Gemini flash-lite no responde a si conviene seguir
 * usándolo.
 *
 * Dos cosas que este módulo no hace, a propósito:
 *
 *  - **No convierte tokens a dinero.** El precio de un modelo cambia sin avisar
 *    y un número guardado con el precio de hoy miente mañana. Se guardan los
 *    tokens, que son un hecho; el precio es una consulta.
 *  - **No falla la petición si el registro falla.** Que no se pueda anotar el
 *    gasto no es razón para negarle la ayuda a quien la pidió. Se avisa por
 *    consola y se sigue: el registro es importante, la persona lo es más.
 */
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import type { ConsumoDelModelo } from "./ai.port";

export interface InteraccionDeIa {
  /** Qué función pidió la ayuda. Código estable, nunca texto libre (RF-003). */
  purpose: string;
  subjectType: string;
  subjectId?: string | null;
  provider: string;
  model: string;
  outcome: "ok" | "no_disponible";
  usage?: ConsumoDelModelo | undefined;
  latencyMs?: number | undefined;
}

export const registrarInteraccion = async (
  tx: Tx,
  ctx: RequestContext,
  i: InteraccionDeIa,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    await t.query(
      `INSERT INTO ai_interaction
         (organization_id, requested_by, purpose, subject_type, subject_id,
          provider, model, outcome, prompt_tokens, output_tokens, total_tokens, latency_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        ctx.organizationId,
        ctx.identityId,
        i.purpose,
        i.subjectType,
        i.subjectId ?? null,
        i.provider,
        i.model,
        i.outcome,
        // Ausente es NULL, nunca cero: «no lo sabemos» y «no consumió» no son lo
        // mismo, y sólo uno de los dos se puede sumar.
        i.usage?.promptTokens ?? null,
        i.usage?.outputTokens ?? null,
        i.usage?.totalTokens ?? null,
        i.latencyMs ?? null,
      ],
    );
  });

/** Lo que gastó esta organización. RLS ya decidió que es sólo la suya. */
export const listarInteracciones = async (
  tx: Tx,
  ctx: RequestContext,
): Promise<Record<string, unknown>[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const r = await t.query(
      `SELECT provider, model, outcome,
              count(*)::int                  AS llamadas,
              sum(total_tokens)::bigint      AS tokens,
              max(created_at)                AS ultima
         FROM ai_interaction
        GROUP BY provider, model, outcome
        ORDER BY max(created_at) DESC`,
    );
    return Array.isArray(r) ? (r as Record<string, unknown>[]) : [];
  });
