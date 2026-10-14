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
 * ─────────────────────────────────────── A QUIÉN ALCANZA «QUIEN PRESENTA» (E2)
 *
 * Concilio del 13-10-2026, tercera ronda, 5 de 5 (interina, a ratificar por el
 * dueño): «quien presenta no decide» alcanza también a quien REGISTRÓ LA
 * NECESIDAD DE ORIGEN (`need.created_by`), no sólo a quien creó el desafío. La
 * necesidad la registra una persona y otra puede convertirla en desafío: las
 * dos presentaron.
 *
 *   · sin necesidad de origen (`need_id` nulo: creación directa, RF-003) rige
 *     sólo `challenge.created_by`;
 *   · con necesidad de origen, hace falta haberla LEÍDO para saber quién la
 *     registró. Si en este contexto la base no la devuelve, se NIEGA: no saber
 *     quién la registró no es saber que no fue quien mira (falla cerrado).
 *
 * Las lecturas del servicio traen para eso dos columnas derivadas junto a la
 * fila del desafío: `need_legible` y `need_created_by`. Quien revisa desde otra
 * organización lee la necesidad de origen por la política de la 0081/0082; no
 * se abrió ninguna política para esto.
 *
 * Ni `created_by` ni `need_created_by` salen de aquí hacia el cliente, ni
 * ningún identificador de persona. Lo que viaja es un booleano y un texto, y el
 * texto es UNO: no distingue si quien mira registró la necesidad, creó el
 * desafío o no se pudo saber.
 */
import type { RequestContext } from "@vt/contracts";

type Fila = Record<string, unknown>;

/**
 * Qué pasó y qué hacer, para quien presentó. Sirve igual a quien actúa
 * como su organización que a quien actúa como Secretaría Técnica: no la manda a
 * «la Secretaría Técnica» como si fuera otro sitio. Sin nombres de restricción,
 * de tabla ni de columna.
 *
 * Es el texto del 403 de `POST /challenges/:id/actions/review`, el del CHECK si
 * alguna vez llegara a dispararse, y el motivo que lleva la ficha.
 */
export const MENSAJE_DE_AUTORREVISION =
  "Quien registró la necesidad o el desafío no decide su admisibilidad. " +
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

/** El 403 del guard cuando el rol del contexto no revisa. La ficha da el suyo: `motivoDeRolEnLaFicha`. */
export const mensajeDeRolQueNoRevisaAdmisibilidad = (
  ctx: Pick<RequestContext, "organizationKind">,
): string =>
  ctx.organizationKind === "empresa"
    ? "La admisibilidad de un desafío la revisa la Secretaría Técnica, no la empresa que lo registra. Envíalo a revisión y espera su respuesta."
    : "La revisión de admisibilidad corresponde a quien gestiona, no a quien registra el desafío.";

/**
 * El motivo de ROL que lleva la ficha (H7 del CONTRA de #350). La ficha sólo da
 * motivo sobre un desafío `submitted`, y ahí la frase del guard para la empresa
 * —«Envíalo a revisión y espera su respuesta»— pide hacer lo que ya está
 * hecho. La primera frase es la misma; cambia lo que hay que hacer, que es
 * esperar. El 403 del guard, para quien INTENTA la acción, no se toca: responde
 * antes de mirar la fila y no sabe en qué estado está el desafío.
 */
export const motivoDeRolEnLaFicha = (ctx: Pick<RequestContext, "organizationKind">): string =>
  ctx.organizationKind === "empresa"
    ? "La admisibilidad de un desafío la revisa la Secretaría Técnica, no la empresa que lo registra. " +
      "Este desafío ya está en revisión: espera su respuesta."
    : mensajeDeRolQueNoRevisaAdmisibilidad(ctx);

/** ¿Creó esta identidad el desafío? Sin constancia de quién lo creó, no. */
export const esLaAutoraDelDesafio = (
  fila: Fila,
  quien: Pick<RequestContext, "identityId">,
): boolean =>
  fila.created_by !== null &&
  fila.created_by !== undefined &&
  String(fila.created_by) === String(quien.identityId);

/**
 * ¿Presentó esta identidad lo que se revisa? Es LA comprobación de identidad:
 * la llaman `registrarRevision`, para el 403, y `loQuePuedeDecidirQuienMira`,
 * para el booleano de la ficha. Si un día alcanza a alguien más (quien envió a
 * revisión, por ejemplo), se añade aquí y las dos cambian a la vez.
 *
 * La fila tiene que traer `need_legible` y `need_created_by` cuando tiene
 * `need_id`: sin `need_legible === true` se responde `true`, que es negar.
 */
export const presentoLoQueSeRevisa = (
  fila: Fila,
  quien: Pick<RequestContext, "identityId">,
): boolean => {
  if (esLaAutoraDelDesafio(fila, quien)) return true;
  if (fila.need_id === null || fila.need_id === undefined) return false;
  if (fila.need_legible !== true) return true;
  return (
    fila.need_created_by !== null &&
    fila.need_created_by !== undefined &&
    String(fila.need_created_by) === String(quien.identityId)
  );
};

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
 *      así que para quien además es la autora manda este motivo. La ficha lo
 *      dice con `motivoDeRolEnLaFicha`, que no manda a enviar lo ya enviado;
 *   2. el servicio: quien presentó —creó el desafío o registró su necesidad
 *      de origen— no lo decide (`presentoLoQueSeRevisa`).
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
      motivoNoPuedeDecidirAdmisibilidad: motivoDeRolEnLaFicha(ctx),
    };
  }
  if (presentoLoQueSeRevisa(fila, ctx)) {
    return { puedeDecidirAdmisibilidad: false, motivoNoPuedeDecidirAdmisibilidad: MENSAJE_DE_AUTORREVISION };
  }
  return { puedeDecidirAdmisibilidad: true, motivoNoPuedeDecidirAdmisibilidad: null };
};
