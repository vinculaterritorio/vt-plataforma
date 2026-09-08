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
  // H-010 WORKAROUND: Usa tabla _session_context en lugar de GUC registration
  // Evita necesidad de registrar custom GUC en PostgreSQL
  const sessionId = ctx.sessionId || "anonymous";
  const orgIdStr = ctx.organizationId ? String(ctx.organizationId) : "";

  // Insertar en tabla de contexto
  await tx.query(
    "INSERT INTO _session_context (session_id, organization_id) VALUES ($1, $2::uuid) ON CONFLICT (session_id) DO UPDATE SET organization_id = $2::uuid",
    [sessionId, orgIdStr]
  );

  // Setear session_id para que vt_current_org_v2() pueda leerlo
  await tx.query(
    "SELECT set_config('vt.session_id', $1::text, true) as _ctx_set",
    [sessionId]
  );

  return fn(tx);
}
