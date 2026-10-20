/**
 * Prácticas y tesis — M07.
 *
 * Dos cosas que la pantalla tiene que respetar y que el API ya impone:
 *
 *  - Una oportunidad publicada la ve cualquiera, pero sólo la gobierna quien la
 *    publicó. `organizationId` viene en cada fila para poder distinguirlo.
 *  - Ver una postulación y decidir sobre ella son cosas distintas: la
 *    institución que acompaña a la postulante la ve, y seleccionar es de quien
 *    publicó. El API responde 404 a la otra; la pantalla no debe ofrecer el
 *    botón para que nadie descubra la regla a base de errores.
 */

import { apiClient } from "./api";
import { conTope } from "./listado";

export interface Opportunity {
  id: string;
  organizationId: string;
  organizationName: string | null;
  kind: string;
  title: string;
  description: string | null;
  vacancies: number;
  startsOn: string | null;
  endsOn: string | null;
  applicationsCloseOn: string | null;
  subjectType: string | null;
  subjectId: string | null;
  status: string;
}

export interface Application {
  id: string;
  opportunityId: string;
  applicantName: string | null;
  applicantOrganizationName: string | null;
  motivation: string | null;
  status: string;
  selectedAt: string | null;
  rejectedReason: string | null;
  createdAt: string;
}

export interface Assignment {
  id: string;
  applicationId: string;
  applicantName: string | null;
  opportunityTitle: string | null;
  startsOn: string;
  endsOn: string | null;
  status: string;
  closingNote: string | null;
}

/**
 * Desde el 12-09-2026 el API respeta el `limit` que este servicio YA le mandaba
 * via `conTope` —hasta hoy lo IGNORABA, asi que la pantalla creia estar acotando
 * y no lo estaba— y ademas dice CUANTOS hay.
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y no es cero.
 */
export async function listOpportunities(): Promise<{
  oportunidades: Opportunity[];
  total: number | null;
}> {
  const { datos, total } = await apiClient.getConTotal<Opportunity[]>(
    `/internships/opportunities?${conTope("")}`,
  );
  return { oportunidades: datos, total };
}

export function createOpportunity(input: {
  kind: string;
  title: string;
  description?: string;
  vacancies?: number;
}): Promise<Opportunity> {
  return apiClient.post<Opportunity>("/internships/opportunities", input);
}

/** Publicar exige plazo: el API lo explica si falta. */
export function publishOpportunity(
  id: string,
  applicationsCloseOn: string,
): Promise<Opportunity> {
  return apiClient.post<Opportunity>(
    `/internships/opportunities/${id}/actions/publish`,
    { applicationsCloseOn },
  );
}

export function listApplications(opportunityId: string): Promise<Application[]> {
  return apiClient.get<Application[]>(
    `/internships/opportunities/${opportunityId}/applications`,
  );
}

/**
 * Postula la universidad del contexto a su estudiante, por su nombre (#314 g2,
 * decisión del dueño D-20.1). La organización postulante la pone el servidor
 * (ADR-026); el cuerpo no puede elegir a una persona de la plataforma (#364).
 * Sólo lo ofrece la pantalla a un gestor institucional de una universidad
 * (`canApplyToInternships`).
 */
export function apply(
  opportunityId: string,
  input: { applicantName: string; motivation?: string },
): Promise<Application[]> {
  return apiClient.post<Application[]>(
    `/internships/opportunities/${opportunityId}/applications`,
    input,
  );
}

/** La universidad retira su postulación; el nombre y la motivación se borran (0118). */
export function withdrawApplication(id: string): Promise<Application> {
  return apiClient.post<Application>(`/internships/applications/${id}/actions/withdraw`, {});
}

export function selectApplication(id: string): Promise<Application> {
  return apiClient.post<Application>(`/internships/applications/${id}/actions/select`, {});
}

export function discardApplication(id: string, reason: string): Promise<Application> {
  return apiClient.post<Application>(`/internships/applications/${id}/actions/discard`, {
    reason,
  });
}

export function createAssignment(
  applicationId: string,
  startsOn: string,
): Promise<Assignment> {
  return apiClient.post<Assignment>(`/internships/applications/${applicationId}/assignment`, {
    startsOn,
  });
}

export function listAssignments(): Promise<Assignment[]> {
  return apiClient.get<Assignment[]>("/internships/assignments");
}
