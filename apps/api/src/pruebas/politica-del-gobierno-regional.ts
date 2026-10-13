/**
 * La política de lectura del GOBIERNO REGIONAL, instalada sólo mientras dura
 * una prueba — #327, decisión que falta.
 *
 * La migración 0092 deja esta política ESCRITA Y SIN EJECUTAR: abrirla le
 * daría la lectura a toda organización `estado`, y la base
 * no distingue al gobierno regional de otro organismo del Estado (el motivo,
 * medido, está en `common/actor.ts` y en la cabecera de la migración).
 *
 * Para poder medir por HTTP qué haría —la ficha del gobierno regional va por un
 * camino propio que de otro modo nadie ejercita—, una prueba la instala, mide y
 * la retira. Es la MISMA sentencia que el bloque «GOBIERNO REGIONAL» de la
 * migración; `necesidad-convertida-en-su-region-http.test.ts` compara los dos
 * textos para que no diverjan.
 *
 * Por qué es seguro: la suite del API no corre ficheros en paralelo
 * (`fileParallelism: false`), `CREATE POLICY` exige ser dueño de la tabla (el
 * rol de la aplicación no puede), y la política sólo actúa para un organismo
 * del Estado que declare `vt.alcance = 'region'`. Si la política YA existe
 * —alguien la instaló de verdad— no se toca: ni se crea ni se retira.
 */
import type { MigradorConTenant } from "./migrador-con-tenant";

export const POLITICA_DEL_GOBIERNO_REGIONAL = "need_convertida_la_lee_el_gobierno_regional";

/** La sentencia, tal como está (comentada) en la migración 0092. */
export const CREAR_POLITICA_DEL_GOBIERNO_REGIONAL = `CREATE POLICY need_convertida_la_lee_el_gobierno_regional ON need
  FOR SELECT
  USING (
    status = 'converted'
    AND organization_id = ANY ((SELECT vt_empresas_cuya_necesidad_convertida_lee('estado'))::uuid[])
  );`;

export async function politicaDelGobiernoRegionalInstalada(migrador: MigradorConTenant): Promise<boolean> {
  const r = await migrador.sinTenant<{ n: string }>(
    `SELECT count(*)::text AS n FROM pg_policy
      WHERE polrelid = 'public.need'::regclass AND polname = $1`,
    [POLITICA_DEL_GOBIERNO_REGIONAL],
  );
  return r.rows[0]?.n === "1";
}

/**
 * Instala la política y devuelve cómo retirarla. Si ya estaba, no hace nada y
 * lo que devuelve tampoco: no se retira lo que esta prueba no puso.
 */
export async function instalarPoliticaDelGobiernoRegional(
  migrador: MigradorConTenant,
): Promise<() => Promise<void>> {
  if (await politicaDelGobiernoRegionalInstalada(migrador)) return async () => undefined;
  await migrador.sinTenant(CREAR_POLITICA_DEL_GOBIERNO_REGIONAL.replace(/;\s*$/, ""));
  return async () => {
    await migrador.sinTenant(`DROP POLICY IF EXISTS ${POLITICA_DEL_GOBIERNO_REGIONAL} ON need`);
  };
}
