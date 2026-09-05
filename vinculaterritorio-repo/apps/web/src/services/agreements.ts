/**
 * Convenios — M06.
 *
 * Cada convenio trae DOS estados y los dos importan:
 *
 *  - `status` es lo que la base guarda: `borrador`, `vigente` o `terminado`.
 *  - `effectiveStatus` es lo que ES hoy, calculado al responder: puede decir
 *    `vencido` o `por_comenzar`, que la base no admite guardar.
 *
 * La pantalla muestra el efectivo, porque es el que responde a «¿esto vale?».
 * Pero `status` sigue viajando: sin él no se distingue un convenio que caducó
 * de uno que alguien terminó, y esa diferencia importa cuando hay que explicar
 * por qué un proyecto se quedó sin amparo.
 */

import { apiClient } from "./api";

export interface Agreement {
  id: string;
  title: string;
  kind: string;
  summary: string | null;
  signedOn: string | null;
  validFrom: string | null;
  validUntil: string | null;
  status: string;
  effectiveStatus: string;
  terminatedOn: string | null;
  terminationNote: string | null;
  createdAt: string;
}

export interface AgreementParty {
  organizationId: string;
  organizationName: string;
  role: string;
}

export function listAgreements(): Promise<Agreement[]> {
  return apiClient.get<Agreement[]>("/agreements");
}

/** RF-007. `days` tiene valor por defecto en el servidor. */
export function listExpiring(days?: number): Promise<Agreement[]> {
  return apiClient.get<Agreement[]>(
    `/agreements/expiring${days === undefined ? "" : `?days=${days}`}`,
  );
}

export function createAgreement(input: {
  title: string;
  kind?: string;
  summary?: string;
  signedOn?: string;
}): Promise<Agreement> {
  return apiClient.post<Agreement>("/agreements", input);
}

export function activateAgreement(
  id: string,
  validFrom: string,
  validUntil: string,
): Promise<Agreement> {
  return apiClient.post<Agreement>(`/agreements/${id}/actions/activate`, {
    validFrom,
    validUntil,
  });
}

/** Terminar exige motivo: el API pide 10 caracteres y explica por qué. */
export function terminateAgreement(id: string, reason: string): Promise<Agreement> {
  return apiClient.post<Agreement>(`/agreements/${id}/actions/terminate`, { reason });
}

export function listParties(id: string): Promise<AgreementParty[]> {
  return apiClient.get<AgreementParty[]>(`/agreements/${id}/organizations`);
}

export function addParty(
  id: string,
  organizationId: string,
  role = "firmante",
): Promise<AgreementParty[]> {
  return apiClient.post<AgreementParty[]>(`/agreements/${id}/organizations`, {
    organizationId,
    role,
  });
}

export function linkProject(id: string, projectId: string): Promise<{ ok: boolean }> {
  return apiClient.post<{ ok: boolean }>(`/agreements/${id}/projects`, { projectId });
}
