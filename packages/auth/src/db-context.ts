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

export async function withTenantContext<T>(
  tx: Tx,
  ctx: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  // ADR-042: Setear contexto de tenant COMO TEXT (vt_current_org() hace cast a uuid)
  // H-010 FIX: Asegurar que set_config recibe string, no undefined/null
  const orgIdStr = ctx.organizationId ? String(ctx.organizationId) : "";
  await tx.query("SELECT set_config('vt.organization_id', $1, true)", [orgIdStr]);
  return fn(tx);
}
