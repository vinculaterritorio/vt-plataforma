/**
 * Capacidades — M02. Es el único listado del sistema que devuelve filas de
 * OTRAS organizaciones a propósito: buscar entre instituciones es el motivo de
 * existir del módulo.
 *
 * Por eso cada fila trae `ownedByMe`, y la pantalla tiene que usarlo. Mezclar
 * sin marcar lo propio y lo ajeno haría que alguien intentara validar una
 * capacidad que no es suya y recibiera un 404 sin entender por qué.
 *
 * `personName` llega en `null` cuando la capacidad es de otra organización, y no
 * es un dato que falte: es el recorte de RF-006. El nombre de una persona es
 * CL-2, y una búsqueda de capacidades no es un directorio de personas de otras
 * instituciones.
 */

import { apiClient } from "./api";
import { conTope } from "./listado";

export interface Capability {
  id: string;
  organizationId: string;
  organizationName: string | null;
  subjectType: string;
  subjectUnit: string | null;
  /** `null` fuera de la organización propia. Ver RF-006. */
  personName: string | null;
  title: string;
  description: string | null;
  taxonomyId: string | null;
  taxonomyLabel: string | null;
  validationStatus: string;
  visibility: string;
  availability: string | null;
  ownedByMe: boolean;
  /*
   * QUÉ PUEDE HACER QUIEN MIRA — lo decide el servidor, fila a fila.
   *
   * Los cuatro campos son la MISMA decisión que toma
   * `PATCH /capabilities/{id}/validation`, y los motivos son el mismo texto de
   * su 403: la pantalla no vuelve a calcular quién registró ni quién editó,
   * porque esos datos son personas y no viajan (concilio del 09-10-2026,
   * I-14 e I-15).
   *
   * Son OPCIONALES a propósito: un API anterior no los manda, y la web puede
   * desplegarse por delante de él (P5 de la misma acta). `undefined` significa
   * «este servidor no sabe quién puede», y la pantalla no ofrece lo que no
   * puede confirmar: el botón sólo sale con un `true` explícito.
   *
   * Desde el 13-10-2026 son `false` también cuando el rol o el tipo de
   * organización de quien mira no mantienen capacidades; el motivo es entonces
   * la frase del guard. La pantalla no distingue un caso de otro: pinta el
   * motivo que llegue.
   */
  /**
   * Quien mira puede validar o rechazar. `false` si la registró, si editó su
   * contenido por última vez, si no consta quién la registró o si es ajena.
   */
  puedeValidar?: boolean;
  /** Qué pasó y qué hacer cuando `puedeValidar` es `false` sobre una propia. */
  motivoNoPuedeValidar?: string | null;
  /**
   * La capacidad está validada o rechazada y quien mira puede devolverla a
   * «declarada» («Quitar validación»). `false` también cuando no hay dictamen
   * que retirar: entonces el motivo es `null`.
   */
  puedeRetirarDictamen?: boolean;
  /** Qué pasó y qué hacer cuando hay un dictamen y quien mira no puede retirarlo. */
  motivoNoPuedeRetirarDictamen?: string | null;
  createdAt: string;
}

export interface TaxonomyNode {
  id: string;
  code: string;
  label: string;
  parentId: string | null;
}

export interface CapabilityFilters {
  q?: string;
  taxonomyId?: string;
  validationStatus?: string;
  subjectType?: string;
  onlyMine?: boolean;
}

/**
 * Desde el 12-09-2026 el API respeta el `limit` que este servicio YA le mandaba
 * via `conTope` —hasta hoy lo IGNORABA, asi que la pantalla creia estar acotando
 * y no lo estaba— y ademas dice CUANTOS hay.
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y no es cero.
 */
export async function searchCapabilities(
  f: CapabilityFilters = {},
): Promise<{ capacidades: Capability[]; total: number | null }> {
  const qs = new URLSearchParams();
  // Un filtro vacío no se manda: el API responde 400 a un valor que no existe,
  // y "" no existe.
  if (f.q) qs.set("q", f.q);
  if (f.taxonomyId) qs.set("taxonomyId", f.taxonomyId);
  if (f.validationStatus) qs.set("validationStatus", f.validationStatus);
  if (f.subjectType) qs.set("subjectType", f.subjectType);
  if (f.onlyMine) qs.set("onlyMine", "true");
  const cola = qs.toString();
  const { datos, total } = await apiClient.getConTotal<Capability[]>(
    `/capabilities?${conTope(cola)}`,
  );
  return { capacidades: datos, total };
}

export function getCapability(id: string): Promise<Capability> {
  return apiClient.get<Capability>(`/capabilities/${id}`);
}

export function createCapability(input: {
  subjectType: string;
  title: string;
  description?: string;
  subjectPersonId?: string;
  subjectUnit?: string;
  taxonomyId?: string;
  availability?: string;
}): Promise<Capability> {
  return apiClient.post<Capability>("/capabilities", input);
}

/** RF-005. Sólo sobre capacidades propias: el API responde 404 sobre las demás. */
export function setValidationStatus(id: string, status: string): Promise<Capability> {
  return apiClient.patch<Capability>(`/capabilities/${id}/validation`, { status });
}

/**
 * RF-007. Compartir es un acto explícito, no un default.
 *
 * El valor del wire es `ecosistema`; a la persona se le dice «la región»
 * (I-6, `CAPABILITY_SHARED_SCOPE` en `labels.ts`).
 */
export function setVisibility(id: string, visibility: string): Promise<Capability> {
  return apiClient.patch<Capability>(`/capabilities/${id}/visibility`, { visibility });
}

export function listTaxonomy(): Promise<TaxonomyNode[]> {
  return apiClient.get<TaxonomyNode[]>("/capability-taxonomy");
}

/**
 * #423 (S-014). Crear y mover son del catálogo compartido: la tabla no lleva
 * organización, así que el cuerpo no manda `organizationId`. Quién puede
 * escribirlo lo decide el guard `platform.admin`.
 */
export function crearNodo(input: {
  code: string;
  label: string;
  parentId?: string | null;
}): Promise<TaxonomyNode> {
  return apiClient.post<TaxonomyNode>("/capability-taxonomy", input);
}

/** `parentId` null deja el nodo en la raíz. El API rechaza el ciclo. */
export function moverNodo(id: string, parentId: string | null): Promise<TaxonomyNode> {
  return apiClient.patch<TaxonomyNode>(`/capability-taxonomy/${id}/parent`, { parentId });
}

export interface UpdateCapabilityInput {
  title?: string;
  description?: string | null;
  subjectType?: string;
  subjectUnit?: string | null;
  taxonomyId?: string | null;
  availability?: string | null;
}

/**
 * Qué anuló una edición, con el mismo código que queda en la bitácora
 * (`CapabilityUpdated`, `detail.code`):
 *
 *   sello_anulado     la capacidad estaba validada o rechazada
 *   revision_anulada  estaba en revisión
 */
export type ValidacionAnulada = 'sello_anulado' | 'revision_anulada';

/**
 * La respuesta de `PATCH /capabilities/{id}`: la capacidad como quedó, MÁS
 * qué anuló esa edición. `validacionAnulada` sólo viaja aquí —ni la ficha ni
 * el listado lo traen—: es un dato de una edición, no de la capacidad.
 *
 * `null` es «no anuló nada» (estaba declarada, o no difería ningún valor y no
 * se escribió). Es opcional porque un API anterior no lo manda; `undefined`
 * NO es «anuló» ni se suple comparando `validationStatus` antes y después: si
 * alguien valida entre la carga y el guardado, los dos son «declarada».
 */
export interface CapabilityUpdated extends Capability {
  validacionAnulada?: ValidacionAnulada | null;
}

/**
 * #344 (Punto 2): Edición de una capacidad propia desde su fila.
 *
 * Un cambio real devuelve la capacidad a «declarada» y anula el sello o la
 * revisión que tuviera (I-13); un PATCH sin diferencias responde 200 con la
 * capacidad intacta. Se le pasa sólo lo que cambió: `camposCambiados`, en
 * `lib/cambios-de-capacidad.ts`. Qué anuló lo dice la propia respuesta.
 */
export function updateCapability(
  id: string,
  input: UpdateCapabilityInput,
): Promise<CapabilityUpdated> {
  return apiClient.patch<CapabilityUpdated>(`/capabilities/${id}`, input);
}
