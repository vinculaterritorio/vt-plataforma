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
 * D7 / #481: la UI ofrece «Cerrar» sólo a quien publicó; el API también lo exige.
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
  hostArea?: string | null;
  unitId?: string | null;
  frameworkId?: string | null;
  hoursRequired?: number | null;
  durationWeeks?: number | null;
  status: string;
}

/** #478 · marco univ↔empresa. */
export interface InternshipFramework {
  id: string;
  universityOrganizationId: string;
  companyOrganizationId: string;
  universityName: string | null;
  companyName: string | null;
  agreementId: string | null;
  status: string;
  notes: string | null;
}

/** B1 · carrera de una universidad. */
export interface AcademicProgram {
  id: string;
  organizationId: string;
  organizationName: string | null;
  name: string;
  level: string;
  campus: string | null;
  taxonomyId: string | null;
  status: string;
}

/** B1 · cupo en rango (D17). */
export interface InternshipSupply {
  id: string;
  programId: string;
  programName: string | null;
  organizationId: string;
  period: string;
  kinds: string[];
  studentsMin: number;
  studentsMax: number;
  durationWeeks?: number | null;
  hoursRequired?: number | null;
  visibility: string;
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
  programId?: string;
} = {}): Promise<{
  oportunidades: Opportunity[];
  total: number | null;
}> {
  const qs = new URLSearchParams();
  if (filtro.subjectType) qs.set("subjectType", filtro.subjectType);
  if (filtro.subjectId) qs.set("subjectId", filtro.subjectId);
  if (filtro.programId) qs.set("programId", filtro.programId);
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
  hostArea?: string;
  unitId?: string;
  frameworkId?: string;
  hoursRequired?: number;
  durationWeeks?: number;
}): Promise<Opportunity> {
  return apiClient.post<Opportunity>("/internships/opportunities", input);
}

export function listPrograms(filtro?: {
  organizationId?: string;
  taxonomyId?: string;
}): Promise<AcademicProgram[]> {
  const qs = new URLSearchParams();
  if (filtro?.organizationId) qs.set("organizationId", filtro.organizationId);
  if (filtro?.taxonomyId) qs.set("taxonomyId", filtro.taxonomyId);
  const q = qs.toString();
  return apiClient.get<AcademicProgram[]>(`/internships/programs${q ? `?${q}` : ""}`);
}

export function createProgram(input: {
  name: string;
  level: string;
  campus?: string;
  taxonomyId?: string;
  unitId?: string;
}): Promise<AcademicProgram> {
  return apiClient.post<AcademicProgram>("/internships/programs", input);
}

export function archiveProgram(id: string): Promise<AcademicProgram> {
  return apiClient.post<AcademicProgram>(`/internships/programs/${id}/actions/archive`, {});
}

export function listSupply(filtro?: {
  period?: string;
  programId?: string;
  kind?: string;
}): Promise<InternshipSupply[]> {
  const qs = new URLSearchParams();
  if (filtro?.period) qs.set("period", filtro.period);
  if (filtro?.programId) qs.set("programId", filtro.programId);
  if (filtro?.kind) qs.set("kind", filtro.kind);
  const q = qs.toString();
  return apiClient.get<InternshipSupply[]>(`/internships/supply${q ? `?${q}` : ""}`);
}

export function createSupply(input: {
  programId: string;
  period: string;
  kinds: string[];
  studentsMin: number;
  studentsMax: number;
  visibility?: string;
  durationWeeks?: number;
  hoursRequired?: number;
}): Promise<InternshipSupply> {
  return apiClient.post<InternshipSupply>("/internships/supply", input);
}

export function listFrameworks(): Promise<InternshipFramework[]> {
  return apiClient.get<InternshipFramework[]>("/internships/frameworks");
}

export function createFramework(input: {
  universityOrganizationId?: string;
  companyOrganizationId?: string;
  agreementId?: string;
  notes?: string;
}): Promise<InternshipFramework> {
  return apiClient.post<InternshipFramework>("/internships/frameworks", input);
}

export function terminateFramework(id: string): Promise<InternshipFramework> {
  return apiClient.post<InternshipFramework>(
    `/internships/frameworks/${id}/actions/terminate`,
    {},
  );
}

export function publishSupply(id: string): Promise<InternshipSupply> {
  return apiClient.post<InternshipSupply>(`/internships/supply/${id}/actions/publish`, {});
}

export function setOpportunityPrograms(
  opportunityId: string,
  programIds: string[],
): Promise<{ opportunityId: string; programId: string }[]> {
  return apiClient.put(`/internships/opportunities/${opportunityId}/programs`, {
    programIds,
  });
}

export function setOpportunityAreas(
  opportunityId: string,
  taxonomyIds: string[],
): Promise<{ opportunityId: string; taxonomyId: string }[]> {
  return apiClient.put(`/internships/opportunities/${opportunityId}/areas`, {
    taxonomyIds,
  });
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

/** B2 · D14: la universidad postula con la inscripción (nunca applicantPersonId). */
export function apply(
  opportunityId: string,
  input: { enrollmentId: string; motivation?: string },
): Promise<Application[]> {
  return apiClient.post<Application[]>(
    `/internships/opportunities/${opportunityId}/applications`,
    input,
  );
}

/** #480 Modo A: la persona de la sesión solicita (flag allow_student_apply). */
export function applyAsStudent(
  opportunityId: string,
  input: { motivation?: string } = {},
): Promise<Application[]> {
  return apiClient.post<Application[]>(
    `/internships/opportunities/${opportunityId}/applications`,
    { ...input, channel: "student" },
  );
}

/** #479 Modo C: empresa registra alumno ya tomado. */
export function registerTakenStudent(
  opportunityId: string,
  input: {
    fullName: string;
    startsOn: string;
    endsOn?: string;
    universityOrganizationId?: string;
    motivation?: string;
  },
): Promise<Assignment> {
  return apiClient.post<Assignment>(
    `/internships/opportunities/${opportunityId}/actions/register-taken-student`,
    input,
  );
}

/** B2 · estudiante inscrita en una carrera de la universidad. */
export interface StudentEnrollment {
  id: string;
  personId: string;
  fullName: string | null;
  programId: string;
  programName: string | null;
  period: string;
  status: string;
  consentRecordedAt: string | null;
  cohortYear?: number | null;
  programYear?: number | null;
  expectedGraduationYear?: number | null;
}

export function listStudents(filtro?: {
  programId?: string;
  period?: string;
  status?: string;
  cohortYear?: string;
  programYear?: string;
}): Promise<StudentEnrollment[]> {
  const qs = new URLSearchParams();
  if (filtro?.programId) qs.set("programId", filtro.programId);
  if (filtro?.period) qs.set("period", filtro.period);
  if (filtro?.status) qs.set("status", filtro.status);
  if (filtro?.cohortYear) qs.set("cohortYear", filtro.cohortYear);
  if (filtro?.programYear) qs.set("programYear", filtro.programYear);
  const q = qs.toString();
  return apiClient.get<StudentEnrollment[]>(`/internships/students${q ? `?${q}` : ""}`);
}

export function createStudent(input: {
  fullName: string;
  programId: string;
  period: string;
  consentConfirmed: boolean;
  cohortYear?: number;
  programYear?: number;
  expectedGraduationYear?: number;
}): Promise<StudentEnrollment> {
  return apiClient.post<StudentEnrollment>("/internships/students", input);
}

export function recordStudentConsent(id: string): Promise<StudentEnrollment> {
  return apiClient.post<StudentEnrollment>(
    `/internships/students/${id}/actions/record-consent`,
    {},
  );
}

export function withdrawStudent(id: string): Promise<{ id: string; status: string }> {
  return apiClient.post(`/internships/students/${id}/actions/withdraw`, {});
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

/** B3 · plantilla de informe versionada (D21). */
export interface ReportTemplate {
  id: string;
  organizationId: string;
  organizationName: string | null;
  programId: string | null;
  code: string;
  version: number;
  title: string;
  audience: "empresa" | "universidad";
  reportKind: "parcial" | "final";
  sections: { code: string; title: string }[];
  includesAttendance: boolean;
  status: "borrador" | "vigente" | "retirada";
  publishedAt: string | null;
  createdAt: string;
}

export interface RubricCriterion {
  id: string;
  templateId: string;
  code: string;
  label: string;
  descriptor: string | null;
  weight: number;
  position: number;
}

export interface InternshipReport {
  id: string;
  assignmentId: string;
  templateId: string;
  authorOrganizationId: string;
  periodLabel: string;
  content: Record<string, unknown>;
  attendedHours: number | null;
  finalGrade: number | null;
  status: "borrador" | "firmado" | "recibido";
  aiAssisted: boolean;
  humanReviewed: boolean;
  signedAt: string | null;
  receivedAt: string | null;
  createdAt: string;
}

export function listTemplates(filtro?: {
  status?: string;
  audience?: string;
}): Promise<ReportTemplate[]> {
  const qs = new URLSearchParams();
  if (filtro?.status) qs.set("status", filtro.status);
  if (filtro?.audience) qs.set("audience", filtro.audience);
  const q = qs.toString();
  return apiClient.get<ReportTemplate[]>(`/internships/templates${q ? `?${q}` : ""}`);
}

export function createTemplate(input: {
  code: string;
  title: string;
  audience: "empresa" | "universidad";
  reportKind: "parcial" | "final";
  sections: { code: string; title: string }[];
  includesAttendance?: boolean;
  criteria?: { code: string; label: string; weight: number; descriptor?: string }[];
}): Promise<ReportTemplate> {
  return apiClient.post<ReportTemplate>("/internships/templates", input);
}

/** Solo borrador propio: vigente o retirada no se editan (se pide nueva versión). */
export function updateTemplate(
  id: string,
  input: {
    title?: string;
    sections?: { code: string; title: string }[];
    includesAttendance?: boolean;
    programId?: string | null;
    criteria?: { code: string; label: string; weight: number; descriptor?: string }[];
  },
): Promise<ReportTemplate> {
  return apiClient.patch<ReportTemplate>(`/internships/templates/${id}`, input);
}

export function publishTemplate(id: string): Promise<ReportTemplate> {
  return apiClient.post<ReportTemplate>(`/internships/templates/${id}/actions/publish`, {});
}

export function newTemplateVersion(id: string): Promise<ReportTemplate> {
  return apiClient.post<ReportTemplate>(
    `/internships/templates/${id}/actions/new-version`,
    {},
  );
}

export function listTemplateCriteria(templateId: string): Promise<RubricCriterion[]> {
  return apiClient.get<RubricCriterion[]>(`/internships/templates/${templateId}/criteria`);
}

export function listReports(assignmentId: string): Promise<InternshipReport[]> {
  return apiClient.get<InternshipReport[]>(
    `/internships/assignments/${assignmentId}/reports`,
  );
}

export function createReport(
  assignmentId: string,
  input: {
    templateId: string;
    periodLabel?: string;
    content?: Record<string, unknown>;
    attendedHours?: number | null;
    finalGrade?: number | null;
    scores?: { criterionId: string; score: number; comment?: string }[];
  },
): Promise<InternshipReport> {
  return apiClient.post<InternshipReport>(
    `/internships/assignments/${assignmentId}/reports`,
    input,
  );
}

export function updateReport(
  reportId: string,
  input: {
    content?: Record<string, unknown>;
    attendedHours?: number | null;
    finalGrade?: number | null;
    scores?: { criterionId: string; score: number; comment?: string }[];
  },
): Promise<InternshipReport> {
  return apiClient.patch<InternshipReport>(`/internships/reports/${reportId}`, input);
}

export function signReport(reportId: string): Promise<InternshipReport> {
  return apiClient.post<InternshipReport>(
    `/internships/reports/${reportId}/actions/sign`,
    {},
  );
}

export function receiveReport(reportId: string): Promise<InternshipReport> {
  return apiClient.post<InternshipReport>(
    `/internships/reports/${reportId}/actions/receive`,
    {},
  );
}

/** Puntaje de rúbrica de un informe (1,0–7,0 por criterio). */
export interface ReportScore {
  reportId: string;
  criterionId: string;
  criterionLabel: string | null;
  criterionWeight: number | null;
  score: number;
  comment: string | null;
}

export function listReportScores(reportId: string): Promise<ReportScore[]> {
  return apiClient.get<ReportScore[]>(`/internships/reports/${reportId}/scores`);
}

/**
 * Borrador por sección con IA (D23).
 * Sin `aceptar: true` → propuesta (`report: null`); no persiste.
 * Con `aceptar: true` → crea/actualiza el informe con `aiAssisted`.
 */
export interface DraftReportAiResult {
  report: InternshipReport | null;
  sections: { code: string; title: string; draft: string }[];
  provider?: string;
  model?: string;
  aviso?: string;
  propuesta?: boolean;
}

export function draftReportWithAi(
  assignmentId: string,
  input: { templateId: string; periodLabel?: string; aceptar?: boolean },
): Promise<DraftReportAiResult> {
  return apiClient.post<DraftReportAiResult>(
    `/internships/assignments/${assignmentId}/reports/actions/draft-with-ai`,
    input,
  );
}

/** B5 · D24-b: proyecto colaborativo (project + project_organization). */
export function proposeCollaborativeProject(input: {
  title: string;
  summary?: string;
  challengeId?: string;
  partnerOrganizationId: string;
  partnerRole?: string;
}): Promise<{
  id: string;
  title: string;
  challengeId: string | null;
  partnerOrganizationId: string;
  partnerRole: string;
  aviso: string;
}> {
  return apiClient.post("/internships/actions/propose-collaborative-project", input);
}
