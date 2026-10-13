/**
 * Quién decide la admisibilidad de un desafío — #350, concilio del 13-10-2026.
 *
 * ─────────────────────────────────────────────── POR QUÉ ES UN ARCHIVO APARTE
 *
 * Por lo mismo que `quien-mantiene-capacidades`: la regla la pregunta más de
 * una vez el mismo sistema, y tiene que contestar lo mismo con las mismas
 * palabras:
 *
 *   · `PolicyGuard`, antes de dejar pasar `challenge.review`: el ROL;
 *   · `registrarRevision` (`challenge.service`), antes de escribir la decisión:
 *     la IDENTIDAD;
 *   · la ficha del desafío (`comoDesafio`, `challenges.controller`), que le dice
 *     a la pantalla si quien mira puede decidir, para que no ofrezca un botón
 *     que el servidor va a negar: `puedeDecidirAdmisibilidad` y su motivo.
 *
 * ──────────────────────────────────────────────────────── LA REGLA DE IDENTIDAD
 *
 * Quien creó un desafío no decide su admisibilidad: separar a quien presenta de
 * quien decide es la regla (P-05; VT-AI-02-001). Va por IDENTIDAD y no por rol
 * ni por organización, porque una misma persona puede tener membresía en la
 * empresa que presenta y en la Secretaría Técnica que revisa: cambiar de
 * contexto no la convierte en otra persona.
 *
 * Hasta el 13-10-2026 esto lo imponía sólo la base, con el CHECK
 * `challenge_revision_no_es_autorrevision` de la 0036 (`reviewed_by` distinto
 * de `created_by`), y tenía un hueco medido: declarar INADMISIBLE no escribe
 * `reviewed_by` —escribe `closed_by`—, así que el CHECK no se disparaba y la
 * autora podía cerrar su propio desafío desde el contexto de la Secretaría
 * Técnica. Ahora lo comprueba el servicio, antes de escribir y para los tres
 * resultados. El CHECK sigue donde estaba, como segunda barrera.
 *
 * `created_by` no sale de aquí hacia el cliente: ni él ni ningún identificador
 * de persona. Lo que viaja es un booleano y un texto.
 */
import type { RequestContext } from "@vt/contracts";

type Fila = Record<string, unknown>;

/**
 * Qué pasó y qué hacer, para quien creó el desafío. Sirve igual a quien actúa
 * como su organización que a quien actúa como Secretaría Técnica: no la manda a
 * «la Secretaría Técnica» como si fuera otro sitio. Sin nombres de restricción,
 * de tabla ni de columna.
 *
 * Es el texto del 403 de `POST /challenges/:id/actions/review`, el del CHECK si
 * alguna vez llegara a dispararse, y el motivo que lleva la ficha.
 */
export const MENSAJE_DE_AUTORREVISION =
  "Este desafío lo creaste tú, y quien crea un desafío no decide su admisibilidad. " +
  "La tiene que decidir otra persona de la Secretaría Técnica. " +
  "No necesitas hacer nada más: mientras el desafío esté en revisión, espera esa decisión.";

/**
 * La mitad «rol» de la regla (P-05, decidido el 06-09-2026): gestor regional
 * —la Secretaría Técnica— y gestor institucional. `representante_empresarial`
 * no: sería admitir lo que su empresa presenta. Por qué estos dos, y qué
 * organización revisa lo de otra, está escrito en `policy.guard.ts` y en la
 * 0081; aquí sólo vive el conjunto, para que el guard y la ficha lean el mismo.
 */
export const ROLES_QUE_REVISAN_ADMISIBILIDAD: readonly string[] = ["gestor_regional", "gestor_institucional"];

/** El 403 del guard cuando el rol del contexto no revisa. La ficha lo repite como motivo. */
export const mensajeDeRolQueNoRevisaAdmisibilidad = (
  ctx: Pick<RequestContext, "organizationKind">,
): string =>
  ctx.organizationKind === "empresa"
    ? "La admisibilidad de un desafío la revisa la Secretaría Técnica, no la empresa que lo registra. Envíalo a revisión y espera su respuesta."
    : "La revisión de admisibilidad corresponde a quien gestiona, no a quien registra el desafío.";

/** ¿Creó esta identidad el desafío? Sin constancia de quién lo creó, no. */
export const esLaAutoraDelDesafio = (
  fila: Fila,
  quien: Pick<RequestContext, "identityId">,
): boolean =>
  fila.created_by !== null &&
  fila.created_by !== undefined &&
  String(fila.created_by) === String(quien.identityId);

/** Por qué lee el desafío la organización del contexto (`access` en el contrato). */
export type AccesoAlDesafio = "owner" | "admissibility_review" | "invitation";

/** El par que lleva la ficha. Nombres y forma, los de `puedeValidar` en capacidades. */
export interface LoQuePuedeDecidir {
  puedeDecidirAdmisibilidad: boolean;
  /**
   * Qué pasó y qué hacer, cuando hay una decisión pendiente y quien mira no
   * puede tomarla. `null` si puede, y `null` también cuando no hay nada que
   * decidir (el desafío no está en revisión, o se lee por invitación): ahí no
   * hay motivo que dar, igual que en capacidades sobre lo ajeno.
   */
  motivoNoPuedeDecidirAdmisibilidad: string | null;
}

const NADA_QUE_DECIDIR: LoQuePuedeDecidir = {
  puedeDecidirAdmisibilidad: false,
  motivoNoPuedeDecidirAdmisibilidad: null,
};

/**
 * Si quien mira puede decidir la admisibilidad de ESTE desafío, y por qué no.
 *
 * Tiene que ser la decisión que tomaría `POST /challenges/:id/actions/review`,
 * y en su mismo orden cuando hay algo que decidir:
 *
 *   0. ¿hay algo que decidir? Sólo sobre un desafío `submitted`, y sólo para
 *      quien lo lee como dueña o por el alcance de revisión. La invitada (0089)
 *      no decide nada: en esa ruta el desafío ni existe para ella. Y sin
 *      membresía (act-as de plataforma, que sólo consulta) tampoco;
 *   1. el guard (`challenge.review`): el rol. Responde antes de mirar la fila,
 *      así que para quien además es la autora manda este motivo;
 *   2. el servicio: quien creó el desafío no lo decide.
 *
 * `true` no promete el 2xx: entre la lectura y la pulsación otra persona puede
 * haber decidido, y el servidor responde entonces 409. Lo que sí promete es
 * que, si es `false`, el servidor lo va a negar.
 */
export const loQuePuedeDecidirQuienMira = (
  fila: Fila,
  ctx: Pick<RequestContext, "identityId" | "role" | "organizationKind" | "membershipId">,
  acceso: AccesoAlDesafio,
): LoQuePuedeDecidir => {
  if (acceso === "invitation" || fila.status !== "submitted" || !ctx.membershipId) return NADA_QUE_DECIDIR;
  if (!ROLES_QUE_REVISAN_ADMISIBILIDAD.includes(ctx.role)) {
    return {
      puedeDecidirAdmisibilidad: false,
      motivoNoPuedeDecidirAdmisibilidad: mensajeDeRolQueNoRevisaAdmisibilidad(ctx),
    };
  }
  if (esLaAutoraDelDesafio(fila, ctx)) {
    return { puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: MENSAJE_DE_AUTORREVISION };
  }
  return { puedeDecidirAdmisibilidad: true, motivoNoPuedeDecidirAdmisibilidad: null };
};
