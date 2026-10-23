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

/**
 * El alcance de PLATAFORMA sólo mientras corre `fn`, dentro de una transacción
 * que sigue después — #388, migración 0113.
 *
 * Desde la 0113 la base deja dar de alta una organización, y cambiar su nombre
 * legal, su tipo o su región, sólo con `vt_alcance_de_plataforma()`. Las rutas
 * de `/admin/organizations` escriben aquí dentro y después, en la misma
 * transacción, apuntan la bitácora con el inquilino de la organización: eso no
 * tiene por qué heredar una autoridad que no necesita. Por eso, a diferencia de
 * `withPlatformContext`, al terminar `fn` se RETIRAN el alcance y la identidad.
 * Si `fn` lanza, la transacción se deshace entera y no hay nada que retirar.
 * NO se llama dentro de un `Promise.all`.
 */
export async function withPlatformScope<T>(
  tx: Tx,
  identityId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  const resultado = await withPlatformContext(tx, identityId, fn);
  await tx.query(
    "SELECT set_config('vt.alcance', '', true) AS _ctx_set, set_config('vt.identity_id', '', true) AS _id_set",
  );
  return resultado;
}

/**
 * Declara el alcance de REVISIÓN DE ADMISIBILIDAD para la transacción — 0081.
 *
 * Enviar un desafío a revisión es un acto explícito de compartir con quien
 * revisa. Las políticas de la 0081 sólo se abren si la transacción declara
 * `vt.alcance = 'admisibilidad'`: sin eso, la organización revisora ve
 * exactamente lo mismo que cualquier otra, sólo lo suyo. Así los listados de
 * necesidades, la exportación, los indicadores y la portabilidad no cambian de
 * alcance por el hecho de que exista la revisión.
 *
 * No es un interruptor: la base comprueba además que el inquilino sea la
 * organización que revisa (decisión del dueño, ratificada el 07-10-2026; interina
 * desde el 02-10: `kind = 'operador'`, misma región si ambas la declaran). Declararlo
 * desde una universidad o una empresa sigue dando cero filas ajenas.
 *
 * Fija también la identidad de la sesión: la decisión queda a nombre de quien
 * la toma y el disparador de `challenge` lo exige. Sale SIEMPRE de la sesión
 * (ADR-026).
 *
 * El alcance se RETIRA al terminar `fn`: los GUC locales duran toda la
 * transacción, y lo que venga después en la misma —otros servicios que el
 * controlador compone— no debe heredar una lectura más ancha que la suya. Si
 * `fn` lanza, la transacción se deshace entera y no hay nada que retirar.
 *
 * NO se llama dentro de un `Promise.all` con otras consultas de la misma
 * transacción: se intercalarían con el alcance puesto.
 */
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function withAdmissibilityReviewContext<T>(
  tx: Tx,
  ctx: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTenantContext(tx, ctx, async (t) => {
    // Sólo un uuid: `vt_current_identity()` lo convierte, y un valor que no lo
    // sea rompería la consulta entera en vez de dejarla sin identidad. Sin
    // identidad se puede leer lo enviado, pero la base no deja decidir.
    const identidad = String(ctx.identityId ?? "");
    await t.query(
      "SELECT set_config('vt.alcance', 'admisibilidad', true) AS _ctx_set, " +
        "set_config('vt.identity_id', $1::text, true) AS _id_set",
      [ES_UUID.test(identidad) ? identidad : ""],
    );
    const resultado = await fn(t);
    await t.query("SELECT set_config('vt.alcance', '', true) AS _ctx_set");
    return resultado;
  });
}

/**
 * Declara el alcance de INVITACIÓN RECIBIDA para la transacción — 0089, #343.
 *
 * Invitar a una organización a colaborar en un desafío es un acto explícito de
 * su dueña, con sello humano (la lista corta, RF-004). Las políticas de la 0089
 * sólo se abren si la transacción declara `vt.alcance = 'invitacion'`: con él,
 * la organización INVITADA lee su invitación mientras está vigente y el desafío
 * mientras está publicado, y puede responder su invitación. Sin él ve lo mismo
 * que cualquier otra, sólo lo suyo: los listados, la exportación, los
 * indicadores y la copia de la organización no cambian de alcance.
 *
 * No es un interruptor: la base comprueba que el inquilino sea la organización
 * que la invitación nombra (`invited_organization_id`, sellada por el motor) y
 * que la invitación esté vigente (DECISIÓN INTERINA del 08-10-2026, I-10:
 * aceptada, o enviada y en plazo). Declararlo desde una organización que nadie
 * invitó da cero filas ajenas.
 *
 * Es un alcance DISTINTO del de admisibilidad y no se combinan: el GUC lleva un
 * solo valor. Una operación que necesite los dos hace dos lecturas, cada una
 * con el suyo.
 *
 * El alcance se RETIRA al terminar `fn`, igual que el de admisibilidad y por lo
 * mismo. NO se llama dentro de un `Promise.all` con otras consultas de la misma
 * transacción.
 */
export async function withInvitationContext<T>(
  tx: Tx,
  ctx: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTenantContext(tx, ctx, async (t) => {
    await t.query("SELECT set_config('vt.alcance', 'invitacion', true) AS _ctx_set");
    const resultado = await fn(t);
    await t.query("SELECT set_config('vt.alcance', '', true) AS _ctx_set");
    return resultado;
  });
}

/**
 * Declara el alcance de GESTIÓN DEL MATCHING para la transacción — 0095, #351.
 *
 * Decisión del dueño (13-10-2026, L-214): el matching de un desafío publicado
 * lo gestiona la Secretaría Técnica. Las políticas de la 0095 sólo se abren si
 * la transacción declara `vt.alcance = 'matching'`: con él, la organización que
 * gestiona lee el desafío publicado y sus candidatos e invitaciones, propone,
 * pasa a lista corta, descarta e invita. Sin él ve lo mismo que cualquier otra,
 * sólo lo suyo.
 *
 * No es un interruptor: la base comprueba que el inquilino sea `kind =
 * 'operador'` y que la región calce (`vt_organizaciones_cuyo_matching_gestiona()`).
 * Declararlo desde una universidad o una empresa da cero filas ajenas.
 *
 * Fija también la identidad de la sesión: lo que el operador propone, pone en
 * lista corta o envía queda a nombre de quien actúa, y las políticas lo exigen
 * (`created_by`, `shortlisted_by` y `sent_by` = `vt_current_identity()`). Sale
 * SIEMPRE de la sesión (ADR-026).
 *
 * Es un alcance DISTINTO de los de admisibilidad e invitación y no se combinan.
 * Al terminar `fn` se RETIRAN el alcance y la identidad: con la identidad
 * puesta la base abre además a esa persona sus membresías en otras
 * organizaciones (0075), y lo que venga después en la misma transacción no
 * tiene por qué heredarlo. NO se llama dentro de un `Promise.all`.
 */
export async function withMatchingManagementContext<T>(
  tx: Tx,
  ctx: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTenantContext(tx, ctx, async (t) => {
    const identidad = String(ctx.identityId ?? "");
    await t.query(
      "SELECT set_config('vt.alcance', 'matching', true) AS _ctx_set, " +
        "set_config('vt.identity_id', $1::text, true) AS _id_set",
      [ES_UUID.test(identidad) ? identidad : ""],
    );
    const resultado = await fn(t);
    await t.query(
      "SELECT set_config('vt.alcance', '', true) AS _ctx_set, set_config('vt.identity_id', '', true) AS _id_set",
    );
    return resultado;
  });
}

/**
 * Declara el alcance de VALIDACIÓN DEL CANAL para la transacción — #005, 0124.
 *
 * La organización con mandato vigente en `canal_validador` (0122) lee los
 * borradores del canal de CUALQUIER organización territorial y decide sobre
 * ellos (admitir, pedir antecedentes, archivar) y convierte la admitida. Las
 * políticas de la 0124 sólo se abren si la transacción declara
 * `vt.alcance = 'canal_validacion'`: con él, el inquilino lee las necesidades
 * del canal que aún no convirtieron y las mueve por sus transiciones; sin él —
 * o declarándolo sin mandato, que `vt_el_inquilino_valida_el_canal()` comprueba
 * en la base— ve exactamente lo mismo que cualquier otra organización: sólo lo
 * suyo (fallo seguro).
 *
 * Es el mismo patrón que la admisibilidad (0081): el API declara la intención
 * y la base comprueba la capacidad. Mismo GUC, un solo valor: no se combina con
 * los demás alcances; una operación que necesite dos hace dos lecturas.
 *
 * Fija también la identidad de la sesión: la conversión de una necesidad del
 * canal ajena crea el desafío con `created_by` de quien convierte (la política
 * `challenge_nace_de_la_necesidad_del_canal` lo exige) y los eventos de
 * validación quedan a nombre de la persona que actúa. Sale SIEMPRE de la
 * sesión (ADR-026). Al terminar `fn` se RETIRAN el alcance y la identidad.
 * NO se llama dentro de un `Promise.all` con otras consultas de la misma
 * transacción: se intercalarían con el alcance puesto.
 */
export async function withCanalValidationContext<T>(
  tx: Tx,
  ctx: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTenantContext(tx, ctx, async (t) => {
    const identidad = String(ctx.identityId ?? "");
    await t.query(
      "SELECT set_config('vt.alcance', 'canal_validacion', true) AS _ctx_set, " +
        "set_config('vt.identity_id', $1::text, true) AS _id_set",
      [ES_UUID.test(identidad) ? identidad : ""],
    );
    const resultado = await fn(t);
    await t.query(
      "SELECT set_config('vt.alcance', '', true) AS _ctx_set, set_config('vt.identity_id', '', true) AS _id_set",
    );
    return resultado;
  });
}
