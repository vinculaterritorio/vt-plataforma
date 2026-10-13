/**
 * La lectura de necesidades AJENAS de la misma región — #327; decisiones I-5 e
 * I-6 del 07-10-2026, ratificadas por el dueño el 13-10-2026.
 *
 * La migración 0092 abre la necesidad CONVERTIDA de una empresa a la
 * universidad de su misma región, y sólo cuando la transacción declara
 * `vt.alcance = 'region'`. Este archivo es el único sitio del API que lo
 * declara, y dice quién.
 *
 * ──────────────────────────────────────────── DOS LLAVES, Y LAS DOS HACEN FALTA
 *
 *   1. El API declara el alcance sólo para una UNIVERSIDAD CON EL ROL DE SU TIPO
 *      (I-4; `common/actor.ts`). La base no conoce el rol de la membresía: esta
 *      mitad sólo puede vivir aquí.
 *   2. La base comprueba por su cuenta el tipo de la organización, la región de
 *      las dos, el tipo de la dueña y el estado de la necesidad
 *      (`vt_empresas_cuya_necesidad_convertida_lee`). Declarar el alcance desde
 *      una empresa o un operador da cero filas ajenas.
 *
 * El GOBIERNO REGIONAL tiene las DOS llaves quitadas (C-3 del CONTRA,
 * 13-10-2026). La ratificación de I-5 dice que lo lee «GORE», pero QUIÉN es
 * gobierno regional en los datos quedó sin decidir
 * (`gobernanza/DECISIONES_DUENO_2026-10-13.md`), y `esGobiernoRegional`
 * —organización `estado` con `gestor_regional`— llamaría así a CORFO, a
 * SERCOTEC y a una Secretaría Técnica dada de alta como `estado`. Ni este
 * archivo declara el alcance para un organismo del Estado ni la 0092 instala su
 * política. Abrirlo, el día que se decida, es tocar los dos sitios a conciencia.
 *
 * ──────────────────────────────────────────────────── QUIÉN LO DECLARA, Y NO
 *
 * Lo declara UNA lectura: el listado `GET /needs`. La ficha `GET /needs/{id}`
 * no lo declara para nadie: sigue por el alcance de admisibilidad, que es el de
 * la 0081 y la 0083 (la universidad ya abría por id la necesidad convertida).
 *
 * NO lo declaran, y por eso no traen nada ajeno: la exportación en CSV (que usa
 * el mismo `listarNecesidades`, sin la opción), la búsqueda, los indicadores,
 * la bandeja, la portabilidad, el historial, los documentos y todas las
 * escrituras.
 *
 * `vt.alcance` tiene UN valor: mientras vale `region` no vale `admisibilidad`,
 * así que esta lectura no arrastra las de la 0081 (lo que la Secretaría Técnica
 * lee con un envío vigente no aparece en ningún listado).
 *
 * ──────────────────────────────────────────────────────────── LÍMITE MEDIDO
 *
 * Medido el 13-10-2026 sobre una base desechable con 60.002 necesidades (300
 * empresas de la región con 15.000 convertidas, y otras 300 de otra región):
 * para la universidad, la página del listado tardó 23,9 ms y el total 14,0 ms;
 * para una empresa con 100 necesidades, sin alcance, 1,4 ms y 0,4 ms (su plan
 * no cambia: la rama nueva no hace ni una búsqueda en el índice). La política
 * no llama a ninguna función por fila. Lo que sí crece es el listado mismo: se
 * ordena por `updated_at`, así que lee TODAS las filas legibles antes de cortar
 * la página. Con cientos de miles de ajenas legibles haría falta un índice por
 * fecha; hoy no se añade porque no hay ese volumen ni quién lo mida.
 */
import type { RequestContext } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { esUniversidad } from "../../common/actor";

/** El valor que la 0092 compara. Si cambia aquí, cambia en la migración. */
export const ALCANCE_DE_REGION = "region";

/**
 * ¿Declara el API el alcance de región para esta sesión?
 *
 * SÓLO una universidad con el rol de su tipo (`gestor_institucional`). La
 * empresa y la Secretaría Técnica, no. Un organismo del Estado, tampoco: quién
 * es «gobierno regional» está sin decidir (ver arriba). Una membresía cuyo rol
 * no es el de su tipo (anterior a la 0085), tampoco.
 */
export const leeNecesidadesConvertidasDeSuRegion = (ctx: RequestContext): boolean =>
  esUniversidad(ctx);

/**
 * Ejecuta `fn` con el inquilino fijado y el alcance de región declarado, y lo
 * RETIRA al terminar: los GUC locales duran toda la transacción, y lo que venga
 * después en la misma no debe heredar una lectura más ancha que la suya. Si
 * `fn` lanza, la transacción se deshace entera y no hay nada que retirar.
 *
 * No se llama dentro de un `Promise.all` con otras consultas de la misma
 * transacción: se intercalarían con el alcance puesto.
 */
export async function conLecturaDeLaRegion<T>(
  tx: Tx,
  ctx: RequestContext,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTenantContext(tx, ctx, async (t) => {
    await t.query("SELECT set_config('vt.alcance', $1, true) AS _ctx_set", [ALCANCE_DE_REGION]);
    const resultado = await fn(t);
    await t.query("SELECT set_config('vt.alcance', '', true) AS _ctx_set");
    return resultado;
  });
}
