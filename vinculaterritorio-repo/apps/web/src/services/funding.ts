/**
 * Financiamiento — M13.
 *
 * `binding` viene SIEMPRE en `false` desde el API, y la pantalla tiene que
 * usarlo. Los dos P0 del módulo —RF-006 y RF-012— dicen que una pre-evaluación
 * no es una decisión, y una interfaz que la pinte junto a un resultado oficial,
 * con el mismo aspecto, lo rompe aunque el servidor lo respete.
 */

import { apiClient } from "./api";

/**
 * Un día de calendario se pinta SIN pasar por zona horaria.
 *
 * El API entrega `date` como «AAAA-MM-DD» (ver `comoDia` en
 * funding.controller.ts). `new Date("2026-09-01")` lo interpreta como medianoche
 * UTC, así que en cualquier navegador al oeste de UTC `toLocaleDateString`
 * devolvía el 31 de agosto. Un día de diferencia en la fecha de cierre de una
 * convocatoria es la diferencia entre llegar y no llegar.
 *
 * Por eso se parte la cadena y se construye la fecha con componentes LOCALES: el
 * 1 de septiembre es el 1 de septiembre en Chillán y en Vancouver.
 */
export function formatDay(valor: string | null | undefined): string {
  if (!valor) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  if (!m) return new Date(valor).toLocaleDateString("es-CL");
  const [, a, mes, d] = m;
  return new Date(Number(a), Number(mes) - 1, Number(d)).toLocaleDateString("es-CL");
}

/** Los tipos de fuente que acepta el CHECK de 0018. */
export const FUNDING_SOURCE_KINDS = [
  "estado",
  "regional",
  "internacional",
  "privado",
  "universidad",
] as const;

/**
 * RF-001. Quién puede mantener el catálogo. El API lo impone —403 desde
 * `exigirQuienMantieneElCatalogo`— y esto sólo decide si se pinta el formulario:
 * esconder un botón no es un control, y por eso el control no está aquí.
 */
export const ROL_QUE_MANTIENE_EL_CATALOGO = "gestor_regional";

export interface FundingSource {
  id: string;
  name: string;
  kind: string;
  officialUrl: string;
  verifiedOn: string;
  instrumentCount?: number;
}

export interface FundingInstrument {
  id: string;
  sourceId: string;
  sourceName: string | null;
  sourceKind: string | null;
  name: string;
  description: string | null;
  officialUrl: string;
  verifiedOn: string;
}

/** RF-013. Quién es qué en una postulación. */
export interface FundingParty {
  organizationId: string;
  organizationName: string | null;
  role: string;
  addedAt: string;
}

export interface FundingCall {
  id: string;
  instrumentId: string;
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
  callCloseOn: string | null;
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
  /** RF-002/RF-003 de la convocatoria a la que se postuló. */
  callCloseOn: string | null;
  callOfficialUrl: string | null;
  callVerifiedOn: string | null;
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

// ============================================================================
// RF-001 — mantener el catálogo. Sólo `gestor_regional`; el API responde 403 a
// cualquier otro rol y estas funciones no lo disimulan.
// ============================================================================

export function listSources(): Promise<FundingSource[]> {
  return apiClient.get<FundingSource[]>("/funding/sources");
}

export function createSource(input: {
  name: string;
  kind: string;
  officialUrl: string;
  verifiedOn: string;
}): Promise<FundingSource> {
  return apiClient.post<FundingSource>("/funding/sources", input);
}

export function updateSource(
  id: string,
  input: Partial<{ name: string; kind: string; officialUrl: string; verifiedOn: string }>,
): Promise<FundingSource> {
  return apiClient.patch<FundingSource>(`/funding/sources/${id}`, input);
}

export function listInstruments(sourceId?: string): Promise<FundingInstrument[]> {
  return apiClient.get<FundingInstrument[]>(
    `/funding/instruments${sourceId ? `?sourceId=${sourceId}` : ""}`,
  );
}

export function createInstrument(
  sourceId: string,
  input: { name: string; description?: string; officialUrl: string; verifiedOn: string },
): Promise<FundingInstrument> {
  return apiClient.post<FundingInstrument>(`/funding/sources/${sourceId}/instruments`, input);
}

export function createCall(
  instrumentId: string,
  input: {
    name: string;
    opensOn?: string | null;
    closesOn?: string | null;
    amountMax?: number | null;
    officialUrl: string;
    verifiedOn: string;
  },
): Promise<FundingCall> {
  return apiClient.post<FundingCall>(`/funding/instruments/${instrumentId}/calls`, input);
}

/**
 * Una convocatoria se corrige, no se duplica: la fecha de cierre cambia y
 * `verifiedOn` dice cuándo se volvió a mirar la página oficial.
 */
export function updateCall(
  id: string,
  input: Partial<{
    name: string;
    opensOn: string | null;
    closesOn: string | null;
    amountMax: number | null;
    officialUrl: string;
    verifiedOn: string;
  }>,
): Promise<FundingCall> {
  return apiClient.patch<FundingCall>(`/funding/calls/${id}`, input);
}

/*
 * RF-013 (partes) y RF-009 (checklist) NO tienen envoltorio aquí, y no es un
 * olvido. El API los expone y los tiene probados —`GET/POST
 * /funding/applications/:id/parties`, `GET/POST/PATCH .../items`—, pero ninguna
 * pantalla los usa todavía. Exportar una función de servicio que no llama nadie
 * es exactamente el defecto que este ciclo cerró: `submitApplication` y
 * `recordResult` llevaban meses aquí sin interfaz, y el módulo parecía completo
 * desde el índice del archivo. Entran el día que entre la pantalla.
 */
