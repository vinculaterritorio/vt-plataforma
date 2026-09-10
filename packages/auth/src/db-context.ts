/**
 * Fija el contexto de tenant para la transacción — ADR-042.
 *
 * `set_config(..., true)` lo hace LOCAL a la transacción: no se filtra entre
 * conexiones reutilizadas del pool. Sin esta llamada, las políticas RLS no
 * dejan pasar ninguna fila (fallo seguro).
 *
 * Toda consulta de dominio debe ejecutarse dentro de `withTenantContext`.
 */
import type { RequestContext } from "@vt/contracts";

export interface Tx {
  query(sql: string, params?: unknown[]): Promise<unknown>;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function withTenantContext<T>(
  tx: Tx,
  ctx: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const raw = typeof ctx.organizationId === "string" ? ctx.organizationId.trim() : "";
  // C-16: platform admin sin membresía llega con "". Un no-UUID aborta
  // vt_current_org() (::uuid) y deja la transacción inutilizable.
  const organizationId = UUID_RE.test(raw) ? raw : "";
  await tx.query("SELECT set_config('vt.organization_id', $1, true)", [organizationId]);
  return fn(tx);
}
