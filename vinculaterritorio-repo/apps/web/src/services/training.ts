/**
 * Formación continua — M08.
 *
 * Dos cosas que la pantalla tiene que respetar y que el API ya impone:
 *
 *  - Sólo se agrupa una brecha que su dueña compartió con el ecosistema. La
 *    fila trae `clusterable` justo para eso: agrupar es decir en voz alta que
 *    esa brecha existe, y la decisión es de quien la registró, no de quien
 *    agrupa.
 *  - Finalizar una participación exige decir cómo terminó. No hay «finalizar»
 *    a secas: el resultado va en la misma llamada.
 */

import { apiClient } from "./api";

export interface TrainingGap {
  id: string;
  organizationId: string;
  organizationName: string | null;
  title: string;
  description: string | null;
  scopeType: string;
  scopeOrganizationId: string | null;
  scopeLabel: string | null;
  headcount: number;
  priority: string;
  visibility: string;
  status: string;
  clusterable: boolean;
  createdAt: string;
}

export interface TrainingCluster {
  id: string;
  organizationId: string;
  title: string;
  rationale: string | null;
  members: number;
  createdAt: string;
}

export interface TrainingOffer {
  id: string;
  organizationId: string;
  organizationName: string | null;
  title: string;
  description: string | null;
  modality: string;
  hours: number | null;
  level: string | null;
  startsOn: string | null;
  endsOn: string | null;
  visibility: string;
  status: string;
}

export interface TrainingEnrollment {
  id: string;
  offerId: string;
  personLabel: string;
  status: string;
  completedOn: string | null;
  result: string | null;
  resultNote: string | null;
  createdAt: string;
}

export function listGaps(): Promise<TrainingGap[]> {
  return apiClient.get<TrainingGap[]>("/training/gaps");
}

export function createGap(input: {
  title: string;
  scopeType: string;
  scopeLabel?: string;
  scopeOrganizationId?: string;
  headcount?: number;
  visibility?: string;
}): Promise<TrainingGap> {
  return apiClient.post<TrainingGap>("/training/gaps", input);
}

export function listClusters(): Promise<TrainingCluster[]> {
  return apiClient.get<TrainingCluster[]>("/training/clusters");
}

export function createCluster(title: string): Promise<TrainingCluster> {
  return apiClient.post<TrainingCluster>("/training/clusters", { title });
}

export function addToCluster(clusterId: string, gapId: string): Promise<unknown> {
  return apiClient.post<unknown>(`/training/clusters/${clusterId}/members`, { gapId });
}

export function listOffers(q?: string): Promise<TrainingOffer[]> {
  return apiClient.get<TrainingOffer[]>(
    `/training/offers${q ? `?q=${encodeURIComponent(q)}` : ""}`,
  );
}

export function createOffer(input: {
  title: string;
  modality?: string;
  hours?: number;
}): Promise<TrainingOffer> {
  return apiClient.post<TrainingOffer>("/training/offers", input);
}

export function publishOffer(id: string): Promise<TrainingOffer> {
  return apiClient.post<TrainingOffer>(`/training/offers/${id}/actions/publish`, {});
}

export function listEnrollments(offerId: string): Promise<TrainingEnrollment[]> {
  return apiClient.get<TrainingEnrollment[]>(`/training/offers/${offerId}/enrollments`);
}

export function enroll(offerId: string, personLabel: string): Promise<TrainingEnrollment> {
  return apiClient.post<TrainingEnrollment>(`/training/offers/${offerId}/enrollments`, {
    personLabel,
  });
}

/** RF-008. El resultado va aquí porque el API no admite finalizar sin él. */
export function completeEnrollment(
  id: string,
  result: string,
  note?: string,
): Promise<TrainingEnrollment> {
  return apiClient.post<TrainingEnrollment>(`/training/enrollments/${id}/actions/complete`, {
    result,
    note,
  });
}
