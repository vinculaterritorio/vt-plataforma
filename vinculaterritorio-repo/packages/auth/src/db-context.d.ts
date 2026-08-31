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
export declare function withTenantContext<T>(tx: Tx, ctx: RequestContext, fn: (tx: Tx) => Promise<T>): Promise<T>;
//# sourceMappingURL=db-context.d.ts.map