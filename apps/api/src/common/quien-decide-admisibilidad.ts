/**
 * Quién decide la admisibilidad de un desafío — #350, concilio del 13-10-2026.
 *
 * ─────────────────────────────────────────────── POR QUÉ ES UN ARCHIVO APARTE
 *
 * Por lo mismo que `quien-mantiene-capacidades`: la regla la pregunta más de
 * una vez el mismo sistema, y tiene que contestar lo mismo con las mismas
 * palabras:
 *
 *   · `registrarRevision` (`challenge.service`), antes de escribir la decisión;
 *   · la ficha del desafío (`comoDesafio`, `challenges.controller`), que le dice
 *     a la pantalla si quien mira puede decidir, para que no ofrezca un botón
 *     que el servidor va a negar.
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

/** ¿Creó esta identidad el desafío? Sin constancia de quién lo creó, no. */
export const esLaAutoraDelDesafio = (
  fila: Fila,
  quien: Pick<RequestContext, "identityId">,
): boolean =>
  fila.created_by !== null &&
  fila.created_by !== undefined &&
  String(fila.created_by) === String(quien.identityId);
