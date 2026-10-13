/**
 * De qué LADO vino la respuesta a una invitación de colaboración — concilio del
 * 13-10-2026, P8; migración 0089 (#343). El espejo, en la web, de
 * `apps/api/src/common/lado-de-la-respuesta.ts`.
 *
 *   invited   la respondió la organización INVITADA, por su ruta;
 *   inviter   la organización que INVITA dejó anotada la respuesta que le
 *             dieron por otro medio. NO es una aceptación de la otra parte.
 *
 * Es un código de PARTE, no una persona. Quién la registró no sale por el API
 * por ninguna ruta, y ninguna pantalla lo dice. La base lo comprueba contra
 * quien escribe: ninguna de las dos organizaciones firma por la otra.
 *
 * Vive en un módulo propio y sin dependencias —no en `services/matching.ts`,
 * que es de quien invita, ni en `services/challenges.ts`, que es de quien lee—
 * porque lo leen las dos partes, y porque las pruebas de las pantallas simulan
 * esos dos servicios enteros: una función que viviera allí llegaría a la
 * pantalla como `undefined`.
 */
export type LadoDeLaRespuesta = "invited" | "inviter";

/**
 * El lado, o `null` si no se sabe. NO se interpreta lo que no sea uno de los
 * dos códigos: `null` (sin respuesta), ausente (un API anterior, que es lo que
 * hay en producción mientras la web se despliega antes que él) o un código que
 * esta web no conozca. Con `null` la pantalla no dice quién respondió: calla,
 * no lo supone.
 */
export function ladoQueRespondio(valor: unknown): LadoDeLaRespuesta | null {
  return valor === "invited" || valor === "inviter" ? valor : null;
}

/**
 * Lo que se le dice a la organización INVITADA de una invitación suya ya
 * respondida, en una línea (el listado). Para ella «quien invita» es el otro
 * lado: se dice el lado y no el nombre de la organización dueña del desafío,
 * porque quién gestiona el matching puede dejar de ser la dueña (#351).
 */
export function ladoDichoALaInvitada(lado: LadoDeLaRespuesta | null): string | null {
  if (lado === "inviter") return "la registró quien invita, no tu organización";
  if (lado === "invited") return "respondió tu organización";
  return null;
}

/**
 * Lo que se le dice a la organización que INVITA, en la línea de su candidato.
 * `inviter` es ella misma: lo dejó anotado, y se le recuerda que eso no es una
 * respuesta de la otra parte en la plataforma.
 */
export function ladoDichoAQuienInvita(lado: LadoDeLaRespuesta | null): string | null {
  if (lado === "invited") return "respondida por la organización invitada";
  if (lado === "inviter") {
    return "anotada por quien invita (la organización invitada no la respondió en la plataforma)";
  }
  return null;
}
