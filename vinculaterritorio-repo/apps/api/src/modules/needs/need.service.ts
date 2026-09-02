/**
 * Servicio de dominio Need — VS-01 (VT-ES-0017, VT-ES-0019).
 * Specs: S-005, S-007 (specs/001-vs01/spec.md). DDL: db/migrations/0002.
 *
 * Reglas inviolables materializadas aquí:
 *  - organization_id SIEMPRE de ctx (jamás del input) — VT-TST-VS01-013, ADR-026.
 *  - Toda query corre dentro de withTenantContext (RLS, ADR-042).
 *  - original_text y visibility no se tocan por guardado ordinario (VT-AI-01-001, VT-SEC-VIS-001).
 *  - audit_event.detail: solo IDs/códigos — nunca texto libre (data/privacidad.md §2.2).
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, type NeedDraftInput, type ChallengeDraftInput } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

async function audit(tx: Tx, ctx: RequestContext, eventType: string, subjectType: string, subjectId: unknown, performedByAi = false, extraDetail?: Record<string, unknown>): Promise<void> {
  await tx.query(
    `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [ctx.organizationId, ctx.identityId, eventType, subjectType, subjectId, performedByAi, JSON.stringify({ subjectId, ...(extraDetail ?? {}) }), ctx.correlationId],
  );
}

/** Crear necesidad en borrador. Privada por defecto (default del DDL); org derivada del contexto. */
export const crearNecesidad = async (tx: Tx, ctx: RequestContext, input: NeedDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const res = await t.query(
      `INSERT INTO need (organization_id, created_by, title, description, original_text, territory)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        ctx.organizationId, // nunca de input
        ctx.identityId,
        input.title ?? "",
        input.description ?? "",
        input.description ?? null, // texto original preservado desde el primer guardado (WF-06)
        input.territory ?? null,
      ],
    );
    const need = rows(res)[0];
    if (!need) throw new DomainError(ErrorCodes.CONFLICT, "La necesidad no pudo crearse.");
    await audit(t, ctx, "NeedCreated", "need", need.id);
    return need;
  });

export const listarNecesidades = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(await t.query(`SELECT * FROM need ORDER BY updated_at DESC`, [])),
  );

export const obtenerNecesidad = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [id]))[0];
    // RLS ya filtró: inexistente y no-autorizado son indistinguibles (B3 §33).
    if (!need) throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
    return need;
  });

/** Guardado progresivo: no publica, no toca original_text ni visibility (S-005). */
export const guardarBorrador = async (tx: Tx, ctx: RequestContext, id: string, input: NeedDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [id]))[0];
    if (!need) throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
    const res = await t.query(
      `UPDATE need SET title = COALESCE($2, title), description = COALESCE($3, description),
        territory = COALESCE($4, territory), updated_at = now() WHERE id = $1 RETURNING *`,
      [id, input.title ?? null, input.description ?? null, input.territory ?? null],
    );
    const updated = rows(res)[0];
    if (!updated) throw new DomainError(ErrorCodes.CONFLICT, "El borrador no pudo guardarse.");
    await audit(t, ctx, "NeedUpdated", "need", id);
    return updated;
  });

export type SuggestionDisposition = "applied" | "applied_edited" | "discarded";

const DISPOSITION_EVENT: Record<SuggestionDisposition, string> = {
  applied: "SuggestionApplied",
  applied_edited: "SuggestionAppliedWithEdits",
  discarded: "SuggestionDiscarded",
};

/**
 * Aplicar/descartar una sugerencia de IA — S-006 (UI-06, HITL).
 * El texto final lo decide la persona; jamás toca original_text ni visibility
 * (VT-AI-01-001). Audita con performed_by_ai=true y detail de solo IDs/códigos.
 */
export const aplicarSugerencia = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { suggestionId: string; finalText: string; disposition: SuggestionDisposition },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [id]))[0];
    if (!need) throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
    let result = need;
    if (input.disposition !== "discarded") {
      const res = await t.query(
        `UPDATE need SET description = $2, updated_at = now() WHERE id = $1 RETURNING *`,
        [id, input.finalText],
      );
      result = rows(res)[0] ?? need;
    }
    await audit(t, ctx, DISPOSITION_EVENT[input.disposition], "need", id, true, {
      suggestionId: input.suggestionId,
      disposition: input.disposition,
    });
    return result;
  });

/** Conversión transaccional Need→Challenge: conserva la Need y el vínculo (S-007, VT-M03-RF-002). */
export const convertirEnDesafio = async (tx: Tx, ctx: RequestContext, needId: string, input: ChallengeDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1 FOR UPDATE`, [needId]))[0];
    if (!need) throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
    if (need.status === "converted")
      throw new DomainError(ErrorCodes.NEED_ALREADY_CONVERTED, "Esta necesidad ya fue convertida en desafío.");
    const res = await t.query(
      `INSERT INTO challenge (organization_id, need_id, created_by, title, objective, scope)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [ctx.organizationId, needId, ctx.identityId, input.title ?? need.title, input.objective ?? null, input.scope ?? null],
    );
    const challenge = rows(res)[0];
    if (!challenge) throw new DomainError(ErrorCodes.CONFLICT, "El desafío no pudo crearse.");
    await t.query(`UPDATE need SET status = 'converted', updated_at = now() WHERE id = $1`, [needId]);
    await audit(t, ctx, "ChallengeCreated", "challenge", challenge.id);
    await audit(t, ctx, "NeedConverted", "need", needId);
    return challenge;
  });
