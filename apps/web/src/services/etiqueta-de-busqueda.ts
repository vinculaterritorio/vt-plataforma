/**
 * Cómo se dice, en castellano, lo que el buscador global devuelve de cada cosa.
 *
 * El servicio de búsqueda del API proyecta una columna de la base como
 * `contexto` —`status` en siete ramas, `kind` en organizaciones y `visibility`
 * en capacidades— y el desplegable la pintaba TAL CUAL. Medido conduciendo el
 * producto el 09-09-2026: buscando «frambuesa» salía `draft` mientras la tabla
 * de la misma pantalla decía `BORRADOR`.
 *
 * NO SE ESCRIBEN ETIQUETAS NUEVAS AQUÍ: se reutilizan los mapas de `labels.ts`,
 * que es lo que usan las fichas. Si el buscador tradujera por su cuenta,
 * «Enviado» y «Presentado» convivirían para el mismo estado y quien busca
 * creería que son dos cosas distintas.
 *
 * Devuelve `null` —y no el valor crudo— cuando no sabe: enseñar el valor crudo
 * es exactamente el defecto que esto arregla, y un `?? valor` lo devolvería en
 * silencio. Quien pinta decide qué hacer con el `null`; hoy, no pintar nada.
 */
import {
  NEED_STATUS_LABEL,
  CHALLENGE_STATUS_LABEL,
  PROJECT_STATUS_LABEL,
  AGREEMENT_STATUS_LABEL,
  CAPABILITY_VISIBILITY_LABEL,
  KNOWLEDGE_STATUS,
  TRAINING_OFFER_STATUS_LABEL,
  INTERNSHIP_STATUS_LABEL,
  ORGANIZATION_KIND_LABEL,
} from "./labels";

/**
 * Una rama del buscador por cada `tipo` que devuelve el API. Las claves tienen
 * que ser exactamente las de `RAMAS` en el servicio de búsqueda: una prueba lee
 * ese archivo y exige que coincidan por los dos lados —ni falta ni sobra—.
 */
const ETIQUETAS_POR_TIPO: Record<string, Record<string, string>> = {
  need: NEED_STATUS_LABEL,
  challenge: CHALLENGE_STATUS_LABEL,
  project: PROJECT_STATUS_LABEL,
  organization: ORGANIZATION_KIND_LABEL,
  agreement: AGREEMENT_STATUS_LABEL,
  capability: CAPABILITY_VISIBILITY_LABEL,
  knowledge_asset: KNOWLEDGE_STATUS,
  training_offer: TRAINING_OFFER_STATUS_LABEL,
  internship_opportunity: INTERNSHIP_STATUS_LABEL,
};

/** Los tipos que este módulo sabe traducir. */
export const TIPOS_DEL_BUSCADOR: string[] = Object.keys(ETIQUETAS_POR_TIPO);

/**
 * El vocabulario que se da por posible en cada tipo, para poder recorrerlo en
 * las pruebas. Sale de los mapas de `labels.ts`, que a su vez espejan los CHECK
 * de la base: ver la advertencia de `etiqueta-de-busqueda.test.ts` sobre lo que
 * eso NO garantiza.
 */
export const VOCABULARIO_DECLARADO: Record<string, string[]> = Object.fromEntries(
  Object.entries(ETIQUETAS_POR_TIPO).map(([tipo, mapa]) => [tipo, Object.keys(mapa)]),
);

export function etiquetaDeBusqueda(tipo: string, valor: string | null): string | null {
  if (!valor) return null;
  const mapa = ETIQUETAS_POR_TIPO[tipo];
  if (!mapa) return null;
  return mapa[valor] ?? null;
}
