/**
 * Financiamiento — M13.
 *
 * `binding` viene SIEMPRE en `false` desde el API, y la pantalla tiene que
 * usarlo. Los dos P0 del módulo —RF-006 y RF-012— dicen que una pre-evaluación
 * no es una decisión, y una interfaz que la pinte junto a un resultado oficial,
 * con el mismo aspecto, lo rompe aunque el servidor lo respete.
 */

import { apiClient } from "./api";

export interface FundingCall {
  id: string;
  name: string;
  instrumentName: string | null;
  sourceName: string | null;
  sourceKind: string | null;
  opensOn: string | null;
  closesOn: string | null;
  amountMax: number | null;
  currency: string;
  /** RF-003: sin esto sería un rumor. */
  officialUrl: string;
  verifiedOn: string;
}

export interface FundingPrescreen {
  id: string;
  callId: string;
  callName: string | null;
  subjectType: string;
  subjectId: string;
  origin: string;
  outcome: string;
  rationale: string;
  createdAt: string;
  /** Siempre `false`. Ver la cabecera. */
  binding: boolean;
}

export interface PrescreenCriterion {
  label: string;
  status: string;
  note: string | null;
}

export interface FundingApplication {
  id: string;
  callId: string;
  callName: string | null;
  instrumentName: string | null;
  projectId: string | null;
  title: string;
  status: string;
  submittedOn: string | null;
  submissionRef: string | null;
  officialResult: string | null;
  resultSourceUrl: string | null;
  resultVerifiedOn: string | null;
}

export function listCalls(q?: string, open = true): Promise<FundingCall[]> {
  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  if (open) qs.set("open", "true");
  const cola = qs.toString();
  return apiClient.get<FundingCall[]>(`/funding/calls${cola ? `?${cola}` : ""}`);
}

export function listPrescreens(
  subjectType?: string,
  subjectId?: string,
): Promise<FundingPrescreen[]> {
  const qs = new URLSearchParams();
  if (subjectType && subjectId) {
    qs.set("subjectType", subjectType);
    qs.set("subjectId", subjectId);
  }
  const cola = qs.toString();
  return apiClient.get<FundingPrescreen[]>(`/funding/prescreens${cola ? `?${cola}` : ""}`);
}

export function listCriteria(prescreenId: string): Promise<PrescreenCriterion[]> {
  return apiClient.get<PrescreenCriterion[]>(`/funding/prescreens/${prescreenId}/criteria`);
}

/** El API sólo acepta `probable`, `improbable` o `requiere_revision`. */
export function createPrescreen(
  callId: string,
  input: {
    subjectType: string;
    subjectId: string;
    origin: string;
    outcome: string;
    rationale: string;
  },
): Promise<FundingPrescreen> {
  return apiClient.post<FundingPrescreen>(`/funding/calls/${callId}/prescreens`, input);
}

export function listApplications(projectId?: string): Promise<FundingApplication[]> {
  return apiClient.get<FundingApplication[]>(
    `/funding/applications${projectId ? `?projectId=${projectId}` : ""}`,
  );
}

export function createApplication(
  callId: string,
  input: { title: string; projectId?: string },
): Promise<FundingApplication> {
  return apiClient.post<FundingApplication>(`/funding/calls/${callId}/applications`, input);
}

export function submitApplication(
  id: string,
  submittedOn: string,
  reference?: string,
): Promise<FundingApplication> {
  return apiClient.post<FundingApplication>(`/funding/applications/${id}/actions/submit`, {
    submittedOn,
    reference,
  });
}

/** Exige fuente verificable y fecha: el API rechaza cualquier otra cosa. */
export function recordResult(
  id: string,
  result: string,
  sourceUrl: string,
  verifiedOn: string,
): Promise<FundingApplication> {
  return apiClient.post<FundingApplication>(
    `/funding/applications/${id}/actions/record-result`,
    { result, sourceUrl, verifiedOn },
  );
}
