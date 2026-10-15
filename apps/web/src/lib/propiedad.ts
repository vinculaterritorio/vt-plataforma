/**
 * De quién es lo que se está mirando, según lo dijo el SERVIDOR (#329).
 *
 * El API marca cada necesidad con `ownedByActiveOrganization`: `true` si es de
 * la organización del contexto activo, `false` si es de otra y se lee en sólo
 * lectura. La pantalla decide con ese campo qué ofrecer. No compara
 * organizaciones —el `organizationId` no viaja como autoridad (ADR-026)— ni
 * consulta una lista de roles.
 *
 * FALLA CERRADO (concilio del 13-10-2026). Hasta #329 la web leía «ausente =
 * propia»: si una respuesta llegaba sin el campo —un API anterior, una ruta que
 * no lo declara, un proxy que lo pierde— la ficha ofrecía editar, pedir
 * asistencia de IA y convertir una necesidad que podía ser de otra
 * organización. El API lo habría negado, pero la pantalla lo prometía, y el
 * asistente habría mandado texto ajeno al proveedor si el control del servidor
 * fallaba alguna vez. Ahora sólo un `true` explícito es «propia».
 *
 * Tres respuestas y no dos, porque a la persona se le dicen cosas distintas:
 * de una ajena se sabe de quién es; de una sin confirmar no se afirma nada.
 */
export type Propiedad = 'propia' | 'ajena' | 'sin-confirmar';

export function propiedadDe(recurso: { ownedByActiveOrganization?: unknown }): Propiedad {
  // Comparación estricta con los dos booleanos: `"true"`, `1` o `null` no son
  // una afirmación del contrato y caen en «sin confirmar».
  if (recurso.ownedByActiveOrganization === true) return 'propia';
  if (recurso.ownedByActiveOrganization === false) return 'ajena';
  return 'sin-confirmar';
}

/** Sólo `true` explícito: lo único que habilita edición, IA y conversión. */
export function esPropia(recurso: { ownedByActiveOrganization?: unknown }): boolean {
  return propiedadDe(recurso) === 'propia';
}

/**
 * ¿La lee el gobierno regional por observación? Sólo `true` explícito del
 * servidor (#355, interina I-29). Una necesidad observada es, además, ajena:
 * `esPropia` ya la deja en sólo lectura; esto decide además que su ficha es la
 * MÍNIMA (título, estado y región) y que no se pidan documentos, historial ni
 * desafíos, que el API niega a quien observa. Nunca se deduce del tipo de la
 * organización activa ni del rol.
 */
export function esObservada(recurso: { observada?: unknown }): boolean {
  return recurso.observada === true;
}
