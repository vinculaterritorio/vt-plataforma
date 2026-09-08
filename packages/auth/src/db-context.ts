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
  // ADR-042: Setear contexto de tenant LOCAL a transacción
  // H-010 FIX: set_config(name, value, is_local=true) debe estar en MISMA tx que query
  // RLS policy vt_current_org() lee este setting
  const orgIdStr = ctx.organizationId ? String(ctx.organizationId) : "";
  // Usar query text que incluya ambos: set y fn en mismo tx
  await tx.query(
    "SELECT set_config('vt.organization_id', $1::text, true) as _ctx_set",
    [orgIdStr]
  );
  return fn(tx);
}
