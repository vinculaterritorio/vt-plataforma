/**
 * Proyectos — M05 (RF-001 a RF-010). Habla con /projects y con las rutas de
 * hitos, entregables y riesgos.
 *
 * Las acciones sobre un hijo NO cuelgan de /projects/:id: el API los localiza
 * por su propio identificador y RLS ya los acota al tenant. Un prefijo con el
 * proyecto sería decorativo, y una URL decorativa puede mentir —llevar el
 * proyecto A con el hito del B y que nadie lo compare—.
 */

import { apiClient } from "./api";
import { conTope } from "./listado";

export interface Project {
  id: string;
  title: string;
  summary: string | null;
  status: string;
  challengeId: string | null;
  startedOn: string | null;
  deadline: string | null;
  closedAt: string | null;
  closureNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  /**
   * Fechas de CALENDARIO en `YYYY-MM-DD`, no instantes. El API las manda asi a
   * proposito: un `date` convertido a instante se mueve un dia segun el huso de
   * quien mira (medido: la base decia 2026-12-01 y un navegador en
   * America/Lima leia 30-11-2026). No las pases por `new Date`.
   */
  plannedOn: string;
  metOn: string | null;
  createdAt: string;
}

export interface Deliverable {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: string;
  deliveredAt: string | null;
  evidenceFileId: string | null;
  createdAt: string;
}

export interface Risk {
  id: string;
  projectId: string;
  description: string;
  likelihood: string;
  impact: string;
  mitigation: string | null;
  status: string;
  createdAt: string;
}

/**
 * El tope ya se pedia; faltaba que el API lo respetara y dijera CUANTOS hay.
 * Medido el 12-09-2026 contra la base de desarrollo: devolvia 53 proyectos en
 * una sola peticion, sin tope y sin decir cuantos eran.
 *
 * `total` viene CON el filtro puesto. `null` es «no lo se», y no es cero.
 */
/**
 * El tope ya se pedia; faltaba que el API lo respetara y dijera CUANTOS hay.
 * Medido el 12-09-2026 contra la base de desarrollo: devolvia 53 proyectos en una
 * sola peticion, sin tope y sin decir cuantos eran.
 *
 * `total` viene CON el filtro puesto: contarlo sin el diria «2 de 40» cuando el
 * filtro solo casa 3, y quien lo lea concluiria que hay 38 escondidas que no
 * existen. `null` es «no lo se», y no es cero.
 */
export async function listProjects(
  filtros: { status?: string; q?: string } = {},
): Promise<{ proyectos: Project[]; total: number | null }> {
  const qs = new URLSearchParams();
  // Un filtro vacío no se manda: el API responde 400 a un estado que no existe,
  // y "" no existe. Mejor no preguntarlo que provocar el error.
  if (filtros.status) qs.set("status", filtros.status);
  if (filtros.q) qs.set("q", filtros.q);
  const cola = qs.toString();
  const { datos, total } = await apiClient.getConTotal<Project[]>(
    `/projects?${conTope(cola)}`,
  );
  return { proyectos: datos, total };
}

export function getProject(id: string): Promise<Project> {
  return apiClient.get<Project>(`/projects/${id}`);
}

export function createProject(input: {
  title: string;
  summary?: string;
  challengeId?: string;
}): Promise<Project> {
  return apiClient.post<Project>("/projects", input);
}

export function changeProjectStatus(id: string, status: string): Promise<Project> {
  return apiClient.patch<Project>(`/projects/${id}/status`, { status });
}

/** El cierre pide nota: el API rechaza menos de 10 caracteres. */
export function closeProject(id: string, closureNote: string): Promise<Project> {
  return apiClient.post<Project>(`/projects/${id}/actions/close`, { closureNote });
}

export function listMilestones(projectId: string): Promise<Milestone[]> {
  return apiClient.get<Milestone[]>(`/projects/${projectId}/milestones`);
}

export function createMilestone(
  projectId: string,
  input: { title: string; plannedOn: string },
): Promise<Milestone> {
  return apiClient.post<Milestone>(`/projects/${projectId}/milestones`, input);
}

/** Cumplir sella la fecha real; la comprometida no se toca. */
export function meetMilestone(milestoneId: string, metOn?: string): Promise<Milestone> {
  return apiClient.post<Milestone>(`/milestones/${milestoneId}/actions/meet`, { metOn });
}

export function listDeliverables(projectId: string): Promise<Deliverable[]> {
  return apiClient.get<Deliverable[]>(`/projects/${projectId}/deliverables`);
}

export function createDeliverable(
  projectId: string,
  input: { title: string; description?: string },
): Promise<Deliverable> {
  return apiClient.post<Deliverable>(`/projects/${projectId}/deliverables`, input);
}

export function deliverDeliverable(
  deliverableId: string,
  evidenceFileId?: string,
): Promise<Deliverable> {
  return apiClient.post<Deliverable>(`/deliverables/${deliverableId}/actions/deliver`, {
    evidenceFileId,
  });
}

export function listRisks(projectId: string): Promise<Risk[]> {
  return apiClient.get<Risk[]>(`/projects/${projectId}/risks`);
}

export function registerRisk(
  projectId: string,
  input: { description: string; likelihood: string; impact: string; mitigation?: string },
): Promise<Risk> {
  return apiClient.post<Risk>(`/projects/${projectId}/risks`, input);
}

export function changeRiskStatus(riskId: string, status: string): Promise<Risk> {
  return apiClient.patch<Risk>(`/risks/${riskId}/status`, { status });
}

export interface ProjectMember {
  membershipId: string;
  fullName: string;
  organizationName: string;
  membershipRole: string;
  role: string;
  addedAt: string;
}

export interface ProjectOrganization {
  organizationId: string;
  organizationName: string;
  role: string;
  addedAt: string;
}

export function listMembers(projectId: string): Promise<ProjectMember[]> {
  return apiClient.get<ProjectMember[]>(`/projects/${projectId}/members`);
}

/**
 * El API acepta una membresía de la organización dueña o de una co-ejecutora ya
 * sumada. No es una comprobación que la pantalla pueda anticipar: el conjunto
 * permitido depende de qué organizaciones tenga el proyecto, así que el error
 * del servidor se muestra tal cual y explica qué falta.
 */
export function addMember(
  projectId: string,
  membershipId: string,
  role: string,
): Promise<{ ok: boolean }> {
  return apiClient.post<{ ok: boolean }>(`/projects/${projectId}/members`, {
    membershipId,
    role,
  });
}

export function listOrganizations(projectId: string): Promise<ProjectOrganization[]> {
  return apiClient.get<ProjectOrganization[]>(`/projects/${projectId}/organizations`);
}

export function addOrganization(
  projectId: string,
  organizationId: string,
  role: string,
): Promise<{ ok: boolean }> {
  return apiClient.post<{ ok: boolean }>(`/projects/${projectId}/organizations`, {
    organizationId,
    role,
  });
}

export interface MemberCandidate {
  membershipId: string;
  fullName: string;
  organizationName: string;
  membershipRole: string;
}

/**
 * Quién puede entrar al equipo: la organización dueña más las ya sumadas al
 * proyecto. Sustituye a `listMemberships()`, que sólo devuelve la organización
 * ACTIVA —y con eso la rama de co-ejecutoras no era alcanzable desde ninguna
 * pantalla— y además exige `membership.manage`, que un representante
 * empresarial no tiene.
 */
export function listCandidateMembers(projectId: string): Promise<MemberCandidate[]> {
  return apiClient.get<MemberCandidate[]>(`/projects/${projectId}/candidate-members`);
}
