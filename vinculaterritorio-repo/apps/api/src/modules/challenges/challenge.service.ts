/**
 * Servicio de dominio Challenge — VS-01 (VT-ES-0018).
 * Specs: S-007 (specs/001-vs01/spec.md). DDL: db/migrations/0002:28-44.
 * Creación directa permitida (need_id NULL — VT-M03-RF-003). Nace draft+private; publicar
 * será una acción explícita futura (VT-SEC-VIS-001), nunca un PATCH de status (B3 §29).
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, type ChallengeDraftInput } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { ES_UUID } from "../needs/need.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/**
 * Mismo 404, palabra por palabra, para el id malformado y para el ajeno.
 * `challenge.id` es de tipo `uuid`: sin esta comprobación, «no-es-un-uuid» sale
 * por PostgreSQL como 22P02 y el filtro global lo convierte en 500. Ver la nota
 * larga en `need.service.ts`.
 */
const noExiste = (): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, "El desafío no existe o no está disponible.");
};

/** ¿Mandó el cliente esta clave? `null` = «déjalo vacío»; ausente = «no lo toques». */
const mandado = (input: object, clave: string): boolean =>
  Object.prototype.hasOwnProperty.call(input, clave) &&
  (input as Record<string, unknown>)[clave] !== undefined;

export const crearDesafio = async (tx: Tx, ctx: RequestContext, input: ChallengeDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!input.title) throw new DomainError(ErrorCodes.VALIDATION_FAILED, "El desafío requiere un título.");
    const res = await t.query(
      `INSERT INTO challenge (organization_id, need_id, created_by, title, objective, scope)
       VALUES ($1, NULL, $2, $3, $4, $5) RETURNING *`,
      [ctx.organizationId, ctx.identityId, input.title, input.objective ?? null, input.scope ?? null],
    );
    const challenge = rows(res)[0];
    if (!challenge) throw new DomainError(ErrorCodes.CONFLICT, "El desafío no pudo crearse.");
    await t.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
       VALUES ($1, $2, 'ChallengeCreated', 'challenge', $3, false, $4::jsonb, $5)`,
      [ctx.organizationId, ctx.identityId, challenge.id, JSON.stringify({ subjectId: challenge.id }), ctx.correlationId],
    );
    return challenge;
  });

export const listarDesafios = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => rows(await t.query(`SELECT * FROM challenge ORDER BY created_at DESC`, [])));

export const obtenerDesafio = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    const challenge = rows(await t.query(`SELECT * FROM challenge WHERE id = $1`, [id]))[0];
    if (!challenge) noExiste();
    return challenge!;
  });

export const editarBorrador = async (tx: Tx, ctx: RequestContext, id: string, input: ChallengeDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    const challenge = rows(await t.query(`SELECT * FROM challenge WHERE id = $1`, [id]))[0];
    if (!challenge) noExiste();
    if (challenge!.status !== "draft")
      throw new DomainError(ErrorCodes.CONFLICT, "Sólo un desafío en borrador puede editarse en VS-01.");

    // Solo lo que el cliente mandó. Con COALESCE, el `objective: null` que la
    // pantalla envía al vaciar el campo significaba «no lo toques» y el valor
    // viejo volvía bajo un «Borrador guardado».
    const asignaciones: string[] = [];
    const params: unknown[] = [id];
    const poner = (columna: string, valor: unknown) => {
      params.push(valor);
      asignaciones.push(`${columna} = $${params.length}`);
    };
    if (mandado(input, "title")) poner("title", input.title ?? "");
    if (mandado(input, "objective")) poner("objective", input.objective ?? null);
    if (mandado(input, "scope")) poner("scope", input.scope ?? null);

    const res = await t.query(
      `UPDATE challenge SET ${[...asignaciones, "updated_at = now()"].join(", ")} WHERE id = $1 RETURNING *`,
      params,
    );
    const updated = rows(res)[0];
    if (!updated) throw new DomainError(ErrorCodes.CONFLICT, "El borrador no pudo guardarse.");
    return updated;
  });
