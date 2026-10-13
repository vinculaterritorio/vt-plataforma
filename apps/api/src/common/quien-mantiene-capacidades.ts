/**
 * Quién mantiene capacidades: el ROL y el TIPO de organización, atados — #330,
 * decisión interina I-4 del 07-10-2026 («el permiso se decide con rol y tipo de
 * organización atados»; regla del dueño del 05-10-2026: la universidad es la
 * única que registra y edita capacidades).
 *
 * ─────────────────────────────────────────────── POR QUÉ ES UN ARCHIVO APARTE
 *
 * La regla la pregunta DOS veces el mismo sistema, y tienen que contestar lo
 * mismo:
 *
 *   · `PolicyGuard`, antes de dejar pasar `capability.create` y
 *     `capability.update` (registrar, editar, validar, cambiar la visibilidad);
 *   · la proyección de una capacidad (`capability.service`), que le dice a la
 *     pantalla qué puede hacer quien mira: `puedeValidar`,
 *     `puedeRetirarDictamen` y sus motivos. El contrato afirma que eso «es la
 *     misma decisión que toma PATCH».
 *
 * Hasta el 13-10-2026 la regla vivía sólo en el guard, y la proyección decidía
 * por su cuenta mirando quién registró y quién selló. Resultado, hallado por
 * CONTRA: a la representante de una EMPRESA que había sellado su propia
 * capacidad (existen 2 en producción, congeladas por I-9) se le decía
 * `puedeRetirarDictamen: true`, y el guard le respondía 403 a cualquier
 * escritura; y el motivo le hablaba de «tu universidad» y de incorporar a
 * «otra persona gestora», un paso que la 0085 hace imposible en una empresa.
 *
 * Una sola función, entonces, y los dos la importan. Los textos también viven
 * aquí: el 403 del guard y el motivo de la pantalla son la misma frase.
 *
 * `organizationKind` lo lee el servidor de `organization.kind` al resolver la
 * sesión; jamás viene del cliente (ADR-026). Si falta, no es una universidad:
 * se deniega.
 */
import { TIPO_QUE_REGISTRA_CAPACIDADES, type RequestContext } from "@vt/contracts";

/** La mitad «rol» de la regla. La mitad «tipo» es `TIPO_QUE_REGISTRA_CAPACIDADES`. */
export const ROLES_QUE_MANTIENEN_CAPACIDADES: readonly string[] = ["gestor_institucional"];

/** Por qué un contexto no mantiene capacidades. En el orden en que se comprueba. */
export type ImpedimentoParaMantenerCapacidades = "rol" | "tipo_de_organizacion";

/** Lo único que la regla mira del contexto. */
export type QuienPregunta = Pick<RequestContext, "role" | "organizationKind">;

/** `null` si ese contexto puede registrar, editar, validar y compartir capacidades. */
export const impedimentoParaMantenerCapacidades = (
  ctx: QuienPregunta,
): ImpedimentoParaMantenerCapacidades | null => {
  if (!ROLES_QUE_MANTIENEN_CAPACIDADES.includes(ctx.role)) return "rol";
  if (ctx.organizationKind !== TIPO_QUE_REGISTRA_CAPACIDADES) return "tipo_de_organizacion";
  return null;
};

/**
 * Qué pasó y qué hacer. Sin ids de rol ni de tipo, y sin mandar a nadie a
 * pedirle el acceso a quien gestiona su organización: desde L-196 (07-10-2026)
 * ningún rol de organización da membresías; sólo la administración de la
 * plataforma.
 */
export const mensajeDeNoMantenerCapacidades = (
  impedimento: ImpedimentoParaMantenerCapacidades,
): string =>
  impedimento === "rol"
    ? "El registro y edición de capacidades corresponde a las universidades (gestor institucional). " +
      "Si tienes ese rol en una universidad, cambia a ese contexto desde la barra superior; " +
      "si no, pídeselo a quien administra la plataforma."
    : "Las capacidades las registra y mantiene una universidad, y la organización con la que estás trabajando no lo es. " +
      "Si perteneces a una universidad, cambia a ese contexto desde la barra superior; " +
      "si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.";
