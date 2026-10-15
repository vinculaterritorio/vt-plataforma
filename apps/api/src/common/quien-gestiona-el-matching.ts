/**
 * Quién gestiona el matching de un desafío: el ROL y el TIPO de organización,
 * atados — #353 (el corte; decisión del dueño del 13-10-2026, L-214: «A ·
 * Secretaría Técnica»). Mismo patrón que `need.create` (#333) y capacidades
 * (#330): decisión interina I-4, «el permiso se decide con rol y tipo atados».
 *
 * ─────────────────────────────────────────────── POR QUÉ ES UN ARCHIVO APARTE
 *
 * La regla la pregunta más de una vez el mismo sistema, y tiene que contestar
 * lo mismo con las mismas palabras:
 *
 *   · `PolicyGuard`, antes de dejar pasar `match.manage` (buscar compatibles,
 *     proponer, lista corta, descartar, invitar, caducar): el 403;
 *   · la ficha del desafío (`challenges.controller`, `matchingAccess`), que le
 *     dice a la pantalla si quien mira gestiona o sólo lee la lista corta;
 *   · el servicio de matching, que traduce a la misma frase lo que la BASE
 *     niega si el guard fallara (la 0100: una dueña que no es operador no
 *     escribe ni sus candidatos ni sus invitaciones).
 *
 * ─────────────────────────────────────────────────── DÓNDE ESTÁ LA AUTORIDAD
 *
 * En la base, no aquí (lección de la 0081/0085): la persona que tiene una
 * membresía en una empresa y otra en la Secretaría Técnica escribe, con el
 * contexto de la empresa, con el inquilino de la empresa, y la 0100 no le deja
 * escribir nada. Este archivo decide el 403 temprano y la frase; si se
 * equivocara, la base lo para igual.
 *
 * `organizationKind` lo lee el servidor de `organization.kind` al resolver la
 * sesión; jamás viene del cliente (ADR-026). Si falta, no es un operador: se
 * deniega.
 */
import { TIPO_QUE_GESTIONA_EL_MATCHING, type RequestContext } from "@vt/contracts";

/** La mitad «rol» de la regla. La mitad «tipo» es `TIPO_QUE_GESTIONA_EL_MATCHING`. */
export const ROLES_QUE_GESTIONAN_EL_MATCHING: readonly string[] = ["gestor_regional"];

/** Por qué un contexto no gestiona el matching. En el orden en que se comprueba. */
export type ImpedimentoParaGestionarElMatching = "rol" | "tipo_de_organizacion";

/** Lo único que la regla mira del contexto. */
export type QuienPregunta = Pick<RequestContext, "role" | "organizationKind">;

/** `null` si ese contexto gestiona el matching. */
export const impedimentoParaGestionarElMatching = (
  ctx: QuienPregunta,
): ImpedimentoParaGestionarElMatching | null => {
  if (!ROLES_QUE_GESTIONAN_EL_MATCHING.includes(ctx.role)) return "rol";
  if (ctx.organizationKind !== TIPO_QUE_GESTIONA_EL_MATCHING) return "tipo_de_organizacion";
  return null;
};

export const gestionaElMatching = (ctx: QuienPregunta): boolean =>
  impedimentoParaGestionarElMatching(ctx) === null;

/**
 * Qué pasó y qué hacer. Sin nombres de rol, de tipo ni de política. A la
 * empresa —la que más llega aquí, desde su desafío— se le dice qué SÍ ve.
 */
export const mensajeDeNoGestionarElMatching = (
  ctx: Pick<RequestContext, "organizationKind">,
  impedimento: ImpedimentoParaGestionarElMatching,
): string => {
  if (ctx.organizationKind === "empresa") {
    return (
      "El matching de los desafíos lo gestiona la Secretaría Técnica de tu región: desde la cuenta de una empresa " +
      "se consulta la lista corta y el estado de cada invitación, pero no se propone, no se decide ni se invita. " +
      "Si hay algo que mover, pídeselo a la Secretaría Técnica."
    );
  }
  return impedimento === "rol"
    ? "El matching de los desafíos lo gestiona la Secretaría Técnica (gestor regional). " +
        "Si tienes ese rol en la Secretaría Técnica, cambia a ese contexto desde la barra superior; " +
        "si no, tu organización consulta la lista corta y las invitaciones de sus desafíos."
    : "El matching de los desafíos lo gestiona la Secretaría Técnica, y la organización con la que estás trabajando no lo es. " +
        "Si perteneces a la Secretaría Técnica, cambia a ese contexto desde la barra superior; " +
        "si no, tu organización consulta la lista corta y las invitaciones de sus desafíos.";
};
