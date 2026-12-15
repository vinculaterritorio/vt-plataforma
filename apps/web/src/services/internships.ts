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
 *
 * Oleada A: asignación, seguimiento, cierre y ancla a desafío/proyecto.
 * D7: la UI ofrece «Cerrar» sólo a quien publicó; el API no se toca.
 * D1/I-30: `apply` sigue cerrado; ninguna pantalla lo llama.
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
  opportunityId: string | null;
  applicantName: string | null;
  opportunityTitle: string | null;
  subjectType: string | null;
  subjectId: string | null;
  publisherOrganizationId: string | null;
  startsOn: string;
  endsOn: string | null;
  status: string;
  closingNote: string | null;
}

export interface Checkpoint {
  id: string;
  occurredOn: string;
  kind: string;
  summary: string;
  score: number | null;
}

/**
 * Desde el 12-09-2026 el API respeta el `limit` que este servicio YA le mandaba
 * via `conTope` —hasta hoy lo IGNORABA, asi que la pantalla creia estar acotando
 * y no lo estaba— y ademas dice CUANTOS hay.
 *
 * Oleada A: filtro opcional por ancla (`subjectType`+`subjectId`).
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y no es cero.
 */
export async function listOpportunities(filtro: {
  subjectType?: string;
  subjectId?: string;
} = {}): Promise<{
  oportunidades: Opportunity[];
  total: number | null;
}> {
  const qs = new URLSearchParams();
  if (filtro.subjectType) qs.set("subjectType", filtro.subjectType);
  if (filtro.subjectId) qs.set("subjectId", filtro.subjectId);
  const cola = qs.toString();
  const { datos, total } = await apiClient.getConTotal<Opportunity[]>(
    `/internships/opportunities?${conTope(cola)}`,
  );
  return { oportunidades: datos, total };
}

export function createOpportunity(input: {
  kind: string;
  title: string;
  description?: string;
  vacancies?: number;
  startsOn?: string;
  endsOn?: string;
  subjectType?: string;
  subjectId?: string;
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
 * Postula la persona de la SESIÓN, en la organización activa (#364): el API ya
 * no acepta que el cliente diga quién postula, y responde 400 si lo intenta.
 * Quién postula —la estudiante o su institución en su nombre— lo decide el
 * dueño (#314, grupo 2). Hoy ninguna pantalla llama a esto.
 */
export function apply(
  opportunityId: string,
  input: { motivation?: string } = {},
): Promise<Application[]> {
  return apiClient.post<Application[]>(
    `/internships/opportunities/${opportunityId}/applications`,
    input,
  );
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
  input: { startsOn: string; endsOn?: string; tutorMembershipId?: string },
): Promise<Assignment> {
  return apiClient.post<Assignment>(`/internships/applications/${applicationId}/assignment`, input);
}

export function listAssignments(): Promise<Assignment[]> {
  return apiClient.get<Assignment[]>("/internships/assignments");
}

export function listCheckpoints(assignmentId: string): Promise<Checkpoint[]> {
  return apiClient.get<Checkpoint[]>(`/internships/assignments/${assignmentId}/checkpoints`);
}

export function addCheckpoint(
  assignmentId: string,
  input: { occurredOn: string; kind: string; summary: string; score?: number },
): Promise<Checkpoint> {
  return apiClient.post<Checkpoint>(
    `/internships/assignments/${assignmentId}/checkpoints`,
    input,
  );
}

export function closeAssignment(
  assignmentId: string,
  input: { status: "completada" | "interrumpida"; note: string },
): Promise<Assignment> {
  return apiClient.post<Assignment>(
    `/internships/assignments/${assignmentId}/actions/close`,
    input,
  );
}
