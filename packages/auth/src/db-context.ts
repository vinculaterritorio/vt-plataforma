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
  // set_config LOCAL a la transacción (no filtra entre conexiones del pool)
  const orgIdStr = ctx.organizationId ? String(ctx.organizationId) : "";

  // Setear organization_id para RLS policies
  await tx.query(
    "SELECT set_config('vt.organization_id', $1::text, true) as _ctx_set",
    [orgIdStr]
  );

  return fn(tx);
}

/**
 * Fija la IDENTIDAD de la sesión para la transacción — #263, ADR-077.
 *
 * `membership` sólo deja leer, sin inquilino, las filas de la identidad que
 * diga `vt.identity_id` (0075). Lo usan los caminos del plano de identidad:
 * resolver la sesión, listar los contextos que se pueden elegir y el derecho
 * de acceso del titular.
 *
 * `identityId` sale SIEMPRE de la sesión, en el servidor. Nunca de un cuerpo,
 * una ruta o una cabecera (ADR-026): quien lo fija con el de otra persona lee
 * las membresías de esa persona. Local a la transacción, como el inquilino
 * (LEARN-007): fuera de una transacción `set_config(..., true)` no dura ni a la
 * siguiente sentencia, y con `false` se quedaría pegado a la conexión del pool.
 */
export async function withIdentityContext<T>(
  tx: Tx,
  identityId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  await tx.query("SELECT set_config('vt.identity_id', $1::text, true) AS _ctx_set", [
    String(identityId ?? ""),
  ]);
  return fn(tx);
}

/**
 * Declara el alcance de PLATAFORMA para la transacción — #263, ADR-077.
 *
 * Sólo va detrás de `@RequirePolicy('platform.admin')`. No es un interruptor:
 * la política de `membership` exige además que `identityId` figure en
 * `platform_admin` con la persona habilitada, y eso lo comprueba la base. Si el
 * guard fallara, o si alguien llamara a esto desde otra ruta con una identidad
 * cualquiera, la lectura seguiría en cero filas.
 */
export async function withPlatformContext<T>(
  tx: Tx,
  identityId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  await tx.query("SELECT set_config('vt.alcance', 'plataforma', true) AS _ctx_set");
  return withIdentityContext(tx, identityId, fn);
}
