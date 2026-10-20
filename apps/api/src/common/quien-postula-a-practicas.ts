/**
 * Quién postula a una práctica o tesis: el ROL y el TIPO de organización,
 * atados — #314 grupo 2, decisión del dueño D-20.1 («Postula la universidad»,
 * `gobernanza/DECISIONES_DUENO_2026-10-20.md`), que reemplaza la guarda
 * interina de I-30 (antes, `apply` respondía 403 a todo el mundo).
 *
 * Un `gestor_institucional` de una organización `universidad` postula a SU
 * estudiante; nadie más postula. Mismo patrón que `quien-mantiene-capacidades`
 * (#330): la regla la preguntan dos sitios —`PolicyGuard` antes de
 * `internship.apply`, y el servicio de prácticas antes de escribir— y los dos
 * leen esta función y esta frase.
 *
 * `organizationKind` lo lee el servidor de `organization.kind` al resolver la
 * sesión; jamás viene del cliente (ADR-026). Si falta, no es una universidad:
 * se deniega.
 *
 * La base NO lo comprueba (0118, «LO QUE NO CIERRA»): sigue exigiendo lo de la
 * 0111 (la organización del inquilino es la postulante y la identidad es la de
 * la sesión). Esta es, hoy, la única barrera de rol y tipo.
 */
import { TIPO_QUE_POSTULA_A_PRACTICAS, type RequestContext } from "@vt/contracts";

/** La mitad «rol» de la regla. La mitad «tipo» es `TIPO_QUE_POSTULA_A_PRACTICAS`. */
export const ROLES_QUE_POSTULAN_A_PRACTICAS: readonly string[] = ["gestor_institucional"];

export type ImpedimentoParaPostular = "rol" | "tipo_de_organizacion";

export type QuienPregunta = Pick<RequestContext, "role" | "organizationKind">;

/** `null` si ese contexto puede postular (y retirar) a su estudiante. */
export const impedimentoParaPostular = (ctx: QuienPregunta): ImpedimentoParaPostular | null => {
  if (ctx.organizationKind !== TIPO_QUE_POSTULA_A_PRACTICAS) return "tipo_de_organizacion";
  if (!ROLES_QUE_POSTULAN_A_PRACTICAS.includes(ctx.role)) return "rol";
  return null;
};

/**
 * Qué pasó y qué hacer. Sin ids de rol ni de tipo. Desde L-196 ningún rol de
 * organización da membresías: el acceso lo da la administración de la
 * plataforma.
 */
export const mensajeDeNoPostular = (impedimento: ImpedimentoParaPostular): string =>
  impedimento === "tipo_de_organizacion"
    ? "A una práctica o tesis postula la universidad de la persona estudiante, y la organización " +
      "con la que estás trabajando no es una universidad. Si quieres ofrecer una práctica, publícala " +
      "desde esta misma pantalla; si perteneces a una universidad, cambia a ese contexto desde la barra superior."
    : "En una universidad, a las prácticas y tesis postula quien la gestiona (gestor institucional), " +
      "y tu rol no lo es. Si necesitas postular a una persona estudiante, pídeselo a quien gestiona " +
      "tu universidad o a quien administra la plataforma.";
