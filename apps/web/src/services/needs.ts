/**
 * Needs service — S-005/S-006/S-007
 * Draft needs, IA HITL, conversion to challenges
 */

import { apiClient } from './api';

export type NeedStatus = 'draft' | 'structured' | 'converted' | 'archived';
export type NeedVisibility = 'private' | 'ecosystem' | 'public';

export interface Need {
  id: string;
  title: string;
  description?: string;
  originalText?: string | null; // Immutable from creation
  territory?: string | null;
  /** Código único territorial de la comuna (#296); `territory` es su nombre oficial. */
  communeCut?: string | null;
  communeName?: string | null;
  regionCode?: string | null;
  regionName?: string | null;
  status: NeedStatus;
  visibility: NeedVisibility;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  /**
   * B-06. Sube en uno con cada guardado del borrador. Obligatoria en el
   * contrato (`Need.required`). La ficha la devuelve como `expectedVersion` al
   * guardar: así el servidor rechaza (409) el guardado de quien leyó una
   * versión que otra persona ya cambió, en vez de pisarla (#316).
   */
  version: number;
  /**
   * Nombre de la organización dueña. Llega en el LISTADO (`GET /needs`, desde
   * #327) y en la lectura de UNA necesidad (`GET /needs/{id}`, 0081). Las
   * respuestas de escritura no lo llevan.
   */
  organizationName?: string | null;
  /**
   * De quién es, dicho por el servidor, en el listado y en la ficha. `true`:
   * de la organización del contexto activo. `false`: de otra, y se lee en sólo
   * lectura —en el listado, la convertida de una empresa de la misma región
   * que lee una universidad (#327, 0092); por id, además, el origen de un
   * desafío enviado a la revisión de admisibilidad de la organización activa
   * (0081)—.
   *
   * FALLA CERRADO (#329): ausente NO es «propia». Sólo `true` explícito
   * habilita edición, asistente de IA y conversión; se decide con
   * `propiedadDe` (`lib/propiedad.ts`), nunca comparando organizaciones ni
   * mirando el rol. Las respuestas de escritura no lo llevan: quien las recibe
   * conserva el valor que leyó, no lo pisa con «ausente».
   */
  ownedByActiveOrganization?: boolean;
  /**
   * #355 (interina I-29): `true` cuando la lee el gobierno regional por su
   * relación de observación. Entonces la respuesta es la FICHA MÍNIMA
   * (`NeedObservada` del contrato): sólo `id`, `title`, `status`, `region`,
   * `observada` y `ownedByActiveOrganization: false`. Todo lo demás de este
   * tipo —descripción, texto original, territorio, fechas, versión, de quién
   * es, el desafío— NO llega, y la pantalla no lo pide ni lo inventa.
   * Lo dice el servidor; nunca se deduce del tipo de organización ni del rol.
   */
  observada?: boolean;
  /** Sólo en la ficha observada: la región que declara la empresa dueña. */
  region?: string | null;
  /** Desafío nacido de esta necesidad, si quien lee puede verlo; si no, nulo. */
  challengeId?: string | null;
  challengeStatus?: 'draft' | 'submitted' | 'admissible' | 'published' | 'closed' | null;
}

export interface NeedDraftInput {
  title?: string;
  description?: string;
  territory?: string | null;
  /** Con código, el servidor valida contra el catálogo y deriva `territory` (#296). */
  communeCut?: string | null;
  /** Sector del catálogo (`need_sector`). Obligatorio en altas nuevas de empresa. */
  sectorCode?: string | null;
  /**
   * La `version` que la pantalla leyó (B-06, #316). El contrato la deja
   * opcional, pero sin ella el servidor no tiene precondición y el último que
   * escribe gana: quien edite una necesidad ya leída la manda SIEMPRE.
   */
  expectedVersion?: number;
}

/**
 * Qué clase de territorio tiene una necesidad (#296), como lo filtra el API
 * (`GET /needs?territorio=`): `comuna` = con código de comuna; `texto` = texto
 * escrito antes de que la comuna se eligiera de la lista, sin conciliar;
 * `ninguno` = no se indicó.
 */
export type TipoDeTerritorio = 'comuna' | 'texto' | 'ninguno';

/** Los únicos campos de la necesidad donde una sugerencia puede aterrizar. */
export type CampoDeNecesidad = 'title' | 'description' | 'territory';

/** Los campos del DESAFÍO que se rellenan al convertir (S-007). */
export type CampoDeDesafio = 'objective' | 'scope';

/**
 * Dónde va una sugerencia: en qué entidad y en qué campo.
 *
 * La entidad importa tanto como el campo. Una sugerencia para el desafío NO se
 * escribe en la necesidad: viaja al paso de conversión y se guarda cuando la
 * persona convierte, que es el acto que crea el desafío.
 */
export type DestinoDeSugerencia =
  | { entidad: 'need'; campo: CampoDeNecesidad }
  | { entidad: 'challenge'; campo: CampoDeDesafio };

export interface AiSuggestion {
  suggestionId: string;
  kind: string; // síntesis | objetivo | antecedente faltante | clasificación preliminar
  text: string;
  /**
   * Campo donde se escribe si se aplica, o `null` si es ORIENTATIVA y no se
   * aplica a nada.
   *
   * Lo manda el servidor y no se deduce aquí. Antes del 13-09-2026 no existía y
   * la pantalla ofrecía «Aplicar» en las cuatro sugerencias: pulsar el de
   * «Objetivo esperado» borraba la descripción escrita por la persona, porque el
   * API escribía siempre en `description`. Un botón que promete algo que el
   * servidor va a rechazar —o peor, que va a cumplir en el campo equivocado— es
   * una mentira de la interfaz.
   */
  field: CampoDeNecesidad | null;
  /**
   * Destino completo. Distingue las tres situaciones que la pantalla tiene que
   * contar de forma distinta: va a un campo de la necesidad (se aplica aquí),
   * va a un campo del desafío (se usa al convertir), o no va a ninguna parte
   * (se lee y ya).
   */
  destino: DestinoDeSugerencia | null;
  /**
   * Qué hizo la persona con ella. `null` (o ausente, en la respuesta de
   * `structure-with-ai`, que las acaba de crear) es PENDIENTE: sigue a la vista.
   * Lo manda `GET /needs/:id/suggestions`, que es lo que permite recuperar las
   * sugerencias al recargar la ficha en vez de perderlas con el estado de React.
   */
  disposition?: DisposicionDeSugerencia | null;
}

export type DisposicionDeSugerencia = 'applied' | 'applied_edited' | 'discarded';

export interface AiSuggestions {
  suggestions: AiSuggestion[];
}

/**
 * Lo máximo que el API sirve de una vez (`TOPE_DEL_LISTADO`). Se pide explícito
 * porque **el valor por defecto es 100**, no el tope, y esta pantalla no pagina.
 */
import { TOPE_DEL_LISTADO } from "./listado";
// Se reexporta para que las pantallas lo lean del servicio que ya usan.
export { TOPE_DEL_LISTADO };

/**
 * List needs of active context (RLS; only own tenant) — S-004
 *
 * `limit` explícito — corregido el 07-09-2026. Esta llamada pedía `/needs` a
 * secas y se llevaba las cien primeras. El 06-09 se le puso tope al listado y el
 * defecto tardó un día en verse: cuando Agrícola pasó de cien necesidades, la del
 * corpus —la más vieja, y por tanto la última con `ORDER BY updated_at DESC`—
 * **desapareció de la pantalla**. Lo cazó una prueba de navegador que llevaba
 * meses en verde y que nadie había tocado.
 *
 * EL CORTE YA NO ES MUDO — 08-09-2026. Aquí decía que con más de 200 necesidades
 * la pantalla volvía a enseñar un trozo sin avisar, y que el arreglo era «trabajo
 * de pantalla». Eso es lo que se hizo: `getConTotal` lee `X-Total-Count`, que el
 * API ya emitía y nadie leía, y la lista dice cuántas hay de verdad.
 *
 * Lo que sigue sin haber es PAGINACIÓN: se ven las 200 primeras y no hay forma de
 * pedir las siguientes. Decirlo es estrictamente mejor que callarlo —una lista
 * truncada en silencio se lee igual que una completa—, pero no es lo mismo que
 * poder verlas. La forma de paginar es una decisión del dueño y está parqueada en
 * `gobernanza/DECISIONES_PARA_CERRAR_2026-09-08.md`.
 */
export async function listNeeds(
  status?: NeedStatus,
  filtros: { territorio?: TipoDeTerritorio } = {},
): Promise<{ items: Need[]; total: number | null }> {
  const params = new URLSearchParams();
  if (status) params.append('status', status);
  if (filtros.territorio) params.append('territorio', filtros.territorio);
  params.append('limit', String(TOPE_DEL_LISTADO));
  const { datos, total } = await apiClient.getConTotal<Need[]>(`/needs?${params.toString()}`);
  return { items: datos, total };
}

/**
 * Get need detail (404 if not visible) — S-005
 */
export async function getNeed(id: string): Promise<Need> {
  return apiClient.get<Need>(`/needs/${id}`);
}

/**
 * Create need in draft (organization from context; private by default) — S-005
 */
export async function createNeed(input: NeedDraftInput): Promise<Need> {
  return apiClient.post<Need>('/needs', input);
}

/**
 * Save draft (progressive save; doesn't publish; original_text immutable) — S-005
 */
export async function updateNeed(id: string, input: NeedDraftInput): Promise<Need> {
  return apiClient.patch<Need>(`/needs/${id}`, input);
}

/**
 * Request IA suggestions (HITL; doesn't persist) — S-006
 */
export async function requestAiSuggestions(id: string): Promise<AiSuggestions> {
  return apiClient.post<AiSuggestions>(`/needs/${id}/actions/structure-with-ai`);
}

/**
 * Las sugerencias vigentes de una necesidad, con lo que se hizo con cada una.
 *
 * 200 con lista vacía si no hay; 403 sin `need.update`; 404 si la necesidad es
 * de otra organización. La pantalla enseña las pendientes (`disposition` nulo).
 */
export async function getNeedSuggestions(id: string): Promise<AiSuggestions> {
  return apiClient.get<AiSuggestions>(`/needs/${id}/suggestions`);
}

/**
 * Apply suggestion (text as edited by person). El evento queda como acto de la
 * persona: `performed_by_ai=false` (C-19, #299) — S-006
 */
export async function applySuggestion(
  id: string,
  suggestionId: string,
  finalText: string,
  /**
   * Sólo `discarded` es una afirmación del cliente, porque descartar es una
   * INTENCIÓN y nadie más puede saberla.
   *
   * `applied` frente a `applied_edited` ya NO lo decide esta pantalla: el
   * servidor compara el texto con el que propuso el modelo y lo mide. Se sigue
   * enviando por compatibilidad del contrato, pero para esas dos el servidor
   * ignora lo que diga — antes le creía, y la bitácora podía afirmar «aplicada
   * sin editar» sobre un texto que la IA nunca escribió.
   */
  disposition: 'applied' | 'applied_edited' | 'discarded'
): Promise<Need> {
  return apiClient.post<Need>(`/needs/${id}/actions/apply-suggestion`, {
    suggestionId,
    finalText,
    disposition,
  });
}

/**
 * Convert need to challenge (transactional; preserves both rows) — S-007
 */
export async function convertNeedToChallenge(
  id: string,
  challengeInput?: { title?: string; objective?: string; scope?: string }
): Promise<Challenge> {
  return apiClient.post<Challenge>(`/needs/${id}/actions/convert`, challengeInput);
}

export interface Challenge {
  id: string;
  needId?: string | null; // Traceable link
  title: string;
  objective?: string | null;
  scope?: string | null;
  status: 'draft' | 'submitted' | 'admissible' | 'published' | 'closed';
  visibility: NeedVisibility;
  createdAt: string;
  /** B-06; obligatoria en el contrato (`Challenge.required`). */
  version: number;
}
