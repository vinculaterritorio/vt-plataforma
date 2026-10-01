/**
 * Qué es un UUID, en un solo sitio.
 *
 * Vivía dentro de `modules/needs/need.service.ts`, y desde allí lo importaban
 * `modules/challenges` —arista publicada de ADR-001— y, al escribir el
 * repositorio de sugerencias, también quiso importarlo `modules/ai`. Ahí saltó
 * la frontera, y con razón: «qué forma tiene un identificador» no es un
 * concepto del módulo de necesidades, así que ningún módulo debería tener que
 * cruzar a otro para preguntarlo.
 *
 * ─────────────────────────────────────────── POR QUÉ HAY UN GUARDIÁN Y NO UN CAST
 *
 * Las columnas `id` son de tipo `uuid`. `WHERE id = $1` con «no-es-un-uuid» NO
 * devuelve cero filas: revienta con 22P02 «invalid input syntax for type uuid»,
 * el filtro global no reconoce esa excepción y sale un **500** donde el contrato
 * promete 404. Además distingue: un id malformado se respondería distinto que
 * uno válido-pero-ajeno, y B3 §33 exige que inexistente y no-visible sean
 * indistinguibles.
 *
 * Comprobado a la fuerza el 13-09-2026: al poner una consulta nueva DELANTE de
 * `guardarBorrador` —que ya tenía el guardián— la ruta de aplicar sugerencia
 * empezó a devolver 500 con un id malformado. Una consulta nueva por delante de
 * una protegida deja la ruta desprotegida.
 */
import { Injectable, type PipeTransform } from "@nestjs/common";
import { DomainError, ErrorCodes } from "@vt/contracts";

export const ES_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
 * ─────────────────────────────────────────── EL MISMO GUARDIÁN, EN EL BORDE (#284)
 *
 * Needs y challenges comprueban la forma en el servicio. Los demás módulos no
 * lo hacían, y el contrato de #71 lo midió el 29-09-2026: un id malformado
 * daba 500 VT_INTERNAL_ERROR en proyectos, financiamiento, prácticas,
 * formación, conocimiento, matching, unidades, incidentes y la sustitución de
 * membresías (hallazgo H-71-09).
 *
 * Va como pipe de `@Param` y no como una comprobación más en cada servicio
 * porque son decenas de funciones, y la lección del 13-09 de arriba es justo
 * que la comprobación a mano se pierde en cuanto alguien añade una consulta
 * por delante. En el parámetro no hay «por delante»: corre antes que el
 * handler entero (y después del guard de policy, así que el anónimo sigue
 * recibiendo 401 y quien no tiene permiso, 403).
 *
 * Responde el 404 de B3 §33 y no un 400: un id que no puede existir es un
 * recurso que no existe. No filtra nada: quien lo mandó ya sabe que está mal
 * escrito, y lo que no se le dice es si uno BIEN escrito existe en otra
 * organización.
 */
export const MENSAJE_ID_INEXISTENTE =
  "Eso no existe o no está disponible. Revisa el enlace o vuelve al listado.";

/**
 * Un id que viaja en el CUERPO (`organizationId`, `membershipId`, `projectId`).
 *
 * Vacío es un campo sin rellenar: 400 que nombra el campo. Con algo que no es
 * un uuid, el mismo 404 que uno bien escrito que no existe. Sin esto, `""`
 * llegaba a `WHERE id = $1` y salía 500 «invalid input syntax for type uuid»
 * (medido en la QA de #223; #284).
 */
export const exigirIdDelCuerpo = (
  valor: unknown,
  mensajes: { falta: string; noExiste: string },
): string => {
  const id = typeof valor === "string" ? valor.trim() : "";
  if (!id) throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensajes.falta);
  if (!ES_UUID.test(id)) throw new DomainError(ErrorCodes.NOT_FOUND, mensajes.noExiste);
  return id;
};

@Injectable()
export class IdDeRuta implements PipeTransform<unknown, string> {
  transform(valor: unknown): string {
    const id = typeof valor === "string" ? valor : "";
    if (!ES_UUID.test(id)) throw new DomainError(ErrorCodes.NOT_FOUND, MENSAJE_ID_INEXISTENTE);
    return id;
  }
}
