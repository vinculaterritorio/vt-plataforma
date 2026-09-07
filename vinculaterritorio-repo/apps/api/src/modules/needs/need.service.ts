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

/**
 * Claves que `audit_event.detail` puede llevar. Es una lista blanca y no una
 * convención: la regla «sólo identificadores y códigos» estaba escrita en tres sitios
 * y no la imponía nadie, así que bastaba un descuido para dejar un correo o un token
 * en una tabla append-only, de la que no se puede borrar (VT-SEC-AUD-001).
 *
 * Añadir una clave aquí es una decisión revisable en el PR; añadirla en la llamada, no.
 */
const CLAVES_DE_DETALLE = new Set([
  "subjectId",
  "needId",
  "challengeId",
  "membershipId",
  "organizationId",
  "suggestionId",
  "disposition",
  "outcomeCode",
  "reason",
  // Linaje de IA: qué proveedor y qué modelo produjeron una sugerencia (B2 §54
  // pide esa trazabilidad para embeddings; vale igual para una sugerencia aplicada).
  "provider",
  "model",
]);

/** Identificador o código estable: sin espacios, sin arroba, corto. */
const VALOR_SEGURO = /^[A-Za-z0-9_.:-]{1,64}$/;

function validarDetalle(detalle: Record<string, unknown>): void {
  for (const [clave, valor] of Object.entries(detalle)) {
    if (!CLAVES_DE_DETALLE.has(clave)) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        `La auditoría no admite el campo "${clave}".`,
      );
    }
    if (valor === null || typeof valor === "boolean") continue;
    if (typeof valor !== "string" || !VALOR_SEGURO.test(valor)) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        `El valor de "${clave}" no es un identificador ni un código estable.`,
      );
    }
  }
}

/**
 * Registra un evento de negocio. `detalle` admite sólo identificadores y códigos
 * estables: nada de texto libre, correos ni nombres (data/privacidad.md §2.2, L-049).
 * Lo que no cumpla, no se escribe: se lanza.
 */
export async function auditar(
  tx: Tx,
  ctx: RequestContext,
  eventType: string,
  subjectType: string,
  subjectId: unknown,
  performedByAi = false,
  detalle: Record<string, string | boolean | null> = {},
): Promise<void> {
  validarDetalle(detalle);
  return withTenantContext(tx, ctx, async (t) => {
    await t.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        ctx.organizationId,
        ctx.identityId,
        eventType,
        subjectType,
        subjectId,
        performedByAi,
        JSON.stringify({ subjectId, ...detalle }),
        ctx.correlationId,
      ],
    );
  });
}

const audit = auditar;

/** Lee el historial de negocio de un objeto. RLS decide qué es visible. */
export const listarAuditoria = async (
  tx: Tx,
  ctx: RequestContext,
  subjectType: string,
  subjectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT a.event_type, a.performed_by_ai, a.occurred_at, a.detail, p.full_name AS actor_name
           FROM audit_event a
           LEFT JOIN vt_identity i ON i.id = a.actor_identity
           LEFT JOIN person p      ON p.id = i.person_id
          WHERE a.subject_type = $1 AND a.subject_id = $2
          ORDER BY a.occurred_at ASC`,
        [subjectType, subjectId],
      ),
    ),
  );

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

/** Guardado progresivo: no publica, no toca original_text ni visibility (S-005).
 *  B-06: validación optimista de versión (precondición esperada).
 */
export const guardarBorrador = async (tx: Tx, ctx: RequestContext, id: string, input: NeedDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [id]))[0];
    if (!need) throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");

    // B-06: validación optimista: si expectedVersion viene en input, debe coincidir
    if (input.expectedVersion !== undefined && input.expectedVersion !== need.version) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "La necesidad fue modificada por otro usuario. Recarga y reinicia el cambio.",
      );
    }

    const res = await t.query(
      `UPDATE need SET title = COALESCE($2, title), description = COALESCE($3, description),
        territory = COALESCE($4, territory), version = version + 1, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, input.title ?? null, input.description ?? null, input.territory ?? null],
    );
    const updated = rows(res)[0];
    if (!updated) throw new DomainError(ErrorCodes.CONFLICT, "El borrador no pudo guardarse.");
    await audit(t, ctx, "NeedUpdated", "need", id);
    return updated;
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
