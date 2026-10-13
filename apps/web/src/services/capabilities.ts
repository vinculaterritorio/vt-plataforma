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
  puedeValidar?: boolean;
  motivoNoPuedeValidar?: string | null;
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

/** RF-007. Compartir con el ecosistema es un acto explícito, no un default. */
export function setVisibility(id: string, visibility: string): Promise<Capability> {
  return apiClient.patch<Capability>(`/capabilities/${id}/visibility`, { visibility });
}

export function listTaxonomy(): Promise<TaxonomyNode[]> {
  return apiClient.get<TaxonomyNode[]>("/capability-taxonomy");
}

export interface UpdateCapabilityInput {
  title?: string;
  description?: string | null;
  subjectType?: string;
  subjectUnit?: string | null;
  taxonomyId?: string | null;
  availability?: string | null;
}

/** #344 (Punto 2): Edición de una capacidad propia desde su fila. */
export function updateCapability(
  id: string,
  input: UpdateCapabilityInput,
): Promise<Capability> {
  return apiClient.patch<Capability>(`/capabilities/${id}`, input);
}
