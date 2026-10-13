/**
 * De qué LADO vino la respuesta a una invitación de colaboración, en un solo
 * sitio (0089, #343; concilio del 13-10-2026, P8).
 *
 * Dos organizaciones pueden dejar una respuesta en la misma invitación: la
 * INVITADA, que responde la suya, y la que INVITA, que anota la que le dieron
 * por otro medio. La fila guarda cuál de las dos fue (`responded_side`) y qué
 * persona la registró (`responded_by`), y la base lo comprueba contra quien
 * escribe.
 *
 * ─── LO QUE SALE POR EL API, Y LO QUE NO ─────────────────────────────────────
 * Sale el LADO, a las dos partes: un código de dos valores que no identifica a
 * nadie. La PERSONA no sale por ninguna ruta —ni su identificador ni su
 * nombre—: es de la organización que respondió, y la otra parte no tiene por
 * qué saberla. Quien necesite la persona tiene la bitácora de SU organización,
 * donde el evento lo firma su propia gente.
 *
 * ─── DOS VOCABULARIOS, UNA TRADUCCIÓN ────────────────────────────────────────
 * La columna habla como las demás columnas de estado de la tabla
 * (`invitada` | `quien_invita`); el contrato, como los demás códigos que la
 * 0089 le añadió (`access: owner | admissibility_review | invitation`). La
 * traducción vive aquí y sólo aquí: el servicio escribe la columna con estas
 * constantes, y los controladores y la bitácora publican con `ladoDeLaRespuesta`.
 */

/** Los dos valores de `collaboration_invitation.responded_side` (CHECK de la 0089). */
export const LADO_EN_LA_BASE = {
  invitada: "invitada",
  quienInvita: "quien_invita",
} as const;

/** Lo que publica el API (`respondedBy`, `invitationRespondedBy`) y lleva el evento de bitácora. */
export const LADOS_DE_LA_RESPUESTA = ["invited", "inviter"] as const;
export type LadoDeLaRespuesta = (typeof LADOS_DE_LA_RESPUESTA)[number];

/**
 * La columna → el código del contrato. `null` mientras no hay respuesta, y
 * también ante un valor que no sea ninguno de los dos: lo que no se reconoce no
 * se publica como si fuera uno de ellos.
 */
export const ladoDeLaRespuesta = (respondedSide: unknown): LadoDeLaRespuesta | null => {
  if (respondedSide === LADO_EN_LA_BASE.invitada) return "invited";
  if (respondedSide === LADO_EN_LA_BASE.quienInvita) return "inviter";
  return null;
};
