/**
 * Qué ACTOR es quien pide — el predicado, en UN solo sitio (#327; lo pide
 * reutilizar el inventario de #332).
 *
 * La regla del dueño del 05-10-2026 está escrita por actor —empresa,
 * universidad, gobierno regional—, y el código sólo conoce dos datos: el ROL de
 * la membresía y el TIPO de la organización del contexto. La interina I-4 del
 * 07-10-2026 dice que el permiso se decide con los dos ATADOS, y la I-3 que en
 * una organización `estado` el rol es `gestor_regional`. Eso es lo que hay aquí:
 *
 *   empresa             →  `empresa`     + `representante_empresarial`
 *   universidad         →  `universidad` + `gestor_institucional`
 *   Secretaría Técnica  →  `operador`    + `gestor_regional`
 *   gobierno regional   →  `estado`      + `gestor_regional`
 *
 * Las dos últimas llevan el MISMO rol: lo único que las separa es el tipo. Quien
 * pregunte sólo por `gestor_regional` las confunde.
 *
 * Una membresía cuyo rol NO es el de su tipo de organización —las hay, son
 * anteriores a la 0085 y no se corrigen solas— no es ninguno de los cuatro:
 * los cuatro predicados devuelven `false`, y eso no autoriza nada.
 *
 * `ctx.organizationKind` lo lee el servidor de `organization.kind` al resolver
 * la sesión; jamás viene del cliente (ADR-026).
 *
 * ───────────────────────────── EL GOBIERNO REGIONAL: TIPO, ROL Y RELACIÓN (#355)
 *
 * El tipo y el rol NO distinguen al gobierno regional de OTRO organismo del
 * Estado: la interina I-2 dice que GORE es una organización `estado` «con
 * relación de observación» y que CORFO y SERCOTEC son `estado` que no observan.
 * Hasta el 15-10-2026 esa relación no existía y `esGobiernoRegional` miraba sólo
 * tipo y rol, así que llamaba gobierno regional a CORFO, a SERCOTEC y a una
 * Secretaría Técnica dada de alta como `estado` (en la copia de producción del
 * 01-10-2026 la ÚNICA organización `estado` era la Secretaría Técnica de
 * Vinculación Ñuble). Por eso no tenía llamadores.
 *
 * Desde la 0112 (#355, interina I-29 del concilio del 15-10-2026) la relación
 * existe: `regional_observation`, que escribe sólo la administración de la
 * plataforma. Así que hay DOS predicados y no se confunden:
 *
 *   · `esOrganismoDelEstado(ctx)` — `estado` + `gestor_regional`. Síncrono, sin
 *     base. Es condición NECESARIA y NO abre nada: CORFO también lo es.
 *   · `esGobiernoRegional(tx, ctx)` — lo anterior Y una relación de observación
 *     VIGENTE de esa organización, leída en la base con su inquilino (la RLS de
 *     `regional_observation` deja a cada observadora ver sólo la suya). Es lo
 *     que declara el alcance `observacion` en
 *     `modules/needs/lectura-de-la-region.ts`. La base comprueba además, por su
 *     cuenta, el tipo, la relación, la región y el estado de cada necesidad
 *     (`vt_empresas_que_observa`, 0112): son dos llaves.
 */
import { rolCorrespondeAlTipo, type RequestContext, type TipoDeOrganizacion } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";

/** Contexto activo con membresía real, en una organización de ese tipo y con el rol de ese tipo. */
const conElRolDeSuTipo = (ctx: RequestContext, tipo: TipoDeOrganizacion): boolean =>
  Boolean(ctx.organizationId) &&
  Boolean(ctx.membershipId) &&
  ctx.organizationKind === tipo &&
  rolCorrespondeAlTipo(ctx.role, tipo);

/** `empresa` + `representante_empresarial`. */
export const esEmpresa = (ctx: RequestContext): boolean => conElRolDeSuTipo(ctx, "empresa");

/** `universidad` + `gestor_institucional`. */
export const esUniversidad = (ctx: RequestContext): boolean => conElRolDeSuTipo(ctx, "universidad");

/** `operador` + `gestor_regional`: quien revisa la admisibilidad (0081). */
export const esSecretariaTecnica = (ctx: RequestContext): boolean => conElRolDeSuTipo(ctx, "operador");

/**
 * `estado` + `gestor_regional`: un organismo del Estado. NO ABRE NADA: CORFO y
 * SERCOTEC también lo son (I-2). Para el gobierno regional, `esGobiernoRegional`.
 */
export const esOrganismoDelEstado = (ctx: RequestContext): boolean => conElRolDeSuTipo(ctx, "estado");

/** Las filas de lo que devuelve `Tx.query`, sea un arreglo o `{ rows }`. */
const filasDe = (resultado: unknown): unknown[] =>
  Array.isArray(resultado) ? resultado : ((resultado as { rows?: unknown[] } | null)?.rows ?? []);

/**
 * ¿Tiene la organización del CONTEXTO una relación de observación VIGENTE
 * (`regional_observation`, 0112)? Se lee con su inquilino: la RLS de la tabla
 * sólo le deja ver la suya, y la condición lo repite. Sin organización, no.
 */
export const tieneObservacionVigente = async (tx: Tx, ctx: RequestContext): Promise<boolean> => {
  if (!ctx.organizationId) return false;
  return withTenantContext(tx, ctx, async (t) => {
    // La 0112 va RETENIDA (O-4 del CONTRA de #331): con el API desplegado y la
    // base sin ella, consultar la tabla daba 42P01 y un 500 en GET /needs para
    // todo organismo del Estado. Sin la tabla no hay relación posible: es «sin
    // relación», no un error. Se pregunta ANTES, con `to_regclass`, que no
    // falla: un 42P01 capturado dejaría la transacción abortada para lo que
    // venga después en ella.
    const tabla = filasDe(
      await t.query(`SELECT to_regclass('public.regional_observation') IS NOT NULL AS existe`),
    );
    if ((tabla[0] as { existe?: unknown } | undefined)?.existe !== true) return false;
    const filas = filasDe(
      await t.query(
        `SELECT 1 AS vigente FROM regional_observation
          WHERE observer_organization_id = vt_current_org() AND revoked_at IS NULL
          LIMIT 1`,
      ),
    );
    return filas.length > 0;
  });
};

/**
 * El GOBIERNO REGIONAL (#355, I-29): un organismo del Estado con el rol de su
 * tipo Y con una relación de observación vigente. Sólo pregunta a la base si
 * lo primero se cumple.
 */
export const esGobiernoRegional = async (tx: Tx, ctx: RequestContext): Promise<boolean> =>
  esOrganismoDelEstado(ctx) && (await tieneObservacionVigente(tx, ctx));

/**
 * ¿Ve esta sesión la analítica AGREGADA del territorio? — #332, interina I-11
 * del 07-10-2026: «la vista agregada del territorio es de GORE (y de la
 * administración de plataforma), siempre con k = 5». Lo usan la comparación
 * entre organizaciones de M10 y el conteo territorial de `/network/by-region`.
 *
 * La regla tiene las dos autoridades del resto de las políticas territoriales:
 *   · el gobierno regional: `estado` + `gestor_regional` + relación VIGENTE
 *     (la lee aquí, en la base, con el inquilino del contexto);
 *   · la administración de la plataforma: otro eje que el rol (LEARN-003), que
 *     la ve sin ser organismo del Estado ni tener relación.
 *
 * Para cualquier otra sesión responde `false` SIN tocar la base: el
 * cortocircuito de `esGobiernoRegional` decide por tipo y rol, que el contexto
 * ya trae. Que devuelva `false` NO autoriza a denegar por sí solo: es la
 * condición que USA el servicio para callar o servir; el 403 lo escribe quien
 * protege la ruta (la comparación) o `territorioDeLaRed` (el conteo).
 */
export const puedeVerAgregadosTerritoriales = async (
  tx: Tx,
  ctx: RequestContext,
): Promise<boolean> => {
  if (ctx.platformAdmin === true) return true;
  return esGobiernoRegional(tx, ctx);
};
