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
 * ─────────────────────────────────────── LO QUE `esGobiernoRegional` NO SABE
 *
 * No distingue al gobierno regional de OTRO organismo del Estado. La interina
 * I-2 dice que GORE es una organización `estado` «con relación de observación»
 * y que CORFO y SERCOTEC son `estado` que no observan; esa relación no existe
 * en el modelo, así que para este predicado las tres son lo mismo.
 *
 * Y un dato medido, que es por lo que nadie debe abrir nada con él sin leer
 * esto: en la copia local de producción del 01-10-2026 (producción misma, NO
 * MEDIDA) la ÚNICA organización `estado` es la Secretaría Técnica de
 * Vinculación Ñuble, con cuatro membresías activas `gestor_regional`, y no hay
 * ninguna `operador`. Con esos datos `esGobiernoRegional` responde `true` para
 * la Secretaría Técnica y `esSecretariaTecnica` no responde `true` para nadie.
 * Es un defecto del dato, no del predicado, y corregirlo es del dueño.
 *
 * El predicado NO abre nada por sí solo. La base es la segunda barrera y mira
 * el tipo por su cuenta; la migración 0092 (#327) deja CERRADA la lectura del
 * gobierno regional justo por lo de arriba, como decisión que falta.
 */
import { rolCorrespondeAlTipo, type RequestContext, type TipoDeOrganizacion } from "@vt/contracts";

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
 * `estado` + `gestor_regional`. Ver arriba lo que NO distingue: es condición
 * necesaria para ser el gobierno regional, no suficiente.
 */
export const esGobiernoRegional = (ctx: RequestContext): boolean => conElRolDeSuTipo(ctx, "estado");
