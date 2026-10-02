/**
 * Financiamiento — M13.
 *
 * `binding` viene SIEMPRE en `false` desde el API, y la pantalla tiene que
 * usarlo. Los dos P0 del módulo —RF-006 y RF-012— dicen que una pre-evaluación
 * no es una decisión, y una interfaz que la pinte junto a un resultado oficial,
 * con el mismo aspecto, lo rompe aunque el servidor lo respete.
 */

import { apiClient } from "./api";
import { conTope } from "./listado";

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

/*
 * La frescura del dato (#316). `diasDesdeVerificacion` y
 * `pendienteDeVerificacion` los calcula el servidor (`modules/funding/frescura.ts`)
 * y los sirve en fuentes, instrumentos y convocatorias; el contrato los marca
 * obligatorios y estos tipos no los declaraban. Días desde `verifiedOn`, o
 * `null` si nunca se verificó; pendiente = pasó el plazo de reverificación.
 */
export interface FundingSource {
  id: string;
  name: string;
  kind: string;
  officialUrl: string;
  verifiedOn: string;
  diasDesdeVerificacion: number | null;
  pendienteDeVerificacion: boolean;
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
  diasDesdeVerificacion: number | null;
  pendienteDeVerificacion: boolean;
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
  diasDesdeVerificacion: number | null;
  pendienteDeVerificacion: boolean;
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

/**
 * Desde el 12-09-2026 el API respeta el `limit` que este servicio YA le mandaba
 * via `conTope` —hasta hoy lo IGNORABA, asi que la pantalla creia estar acotando
 * y no lo estaba— y ademas dice CUANTOS hay.
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y no es cero.
 */
export async function listCalls(
  q?: string,
  open = true,
): Promise<{ convocatorias: FundingCall[]; total: number | null }> {
  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  if (open) qs.set("open", "true");
  const cola = qs.toString();
  const { datos, total } = await apiClient.getConTotal<FundingCall[]>(
    `/funding/calls?${conTope(cola)}`,
  );
  return { convocatorias: datos, total };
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

/**
 * RF-005 a RF-007. Lo que una pre-evaluación puede CONCLUIR.
 *
 * Las tres, y sólo las tres, son las del CHECK de 0018. No existe «aprobado» ni
 * «rechazado»: no es que estén desaconsejados, es que la base no los deja
 * escribir. Esta constante existe para que el formulario no tenga que repetir
 * la lista a mano y para que quien la lea vea de una vez que el vocabulario de
 * una estimación es DISJUNTO del de un resultado oficial (`RESULTADOS_OFICIALES`
 * en ProjectFunding.tsx).
 */
export const PRESCREEN_OUTCOMES = ["probable", "improbable", "requiere_revision"] as const;

/** RF-012. De dónde salió la estimación. La IA sugiere; no decide. */
export const PRESCREEN_ORIGINS = ["manual", "ia"] as const;

/** RF-007. «Dudoso» es el que hace honesta la lista. */
export const CRITERION_STATUSES = ["cumplido", "faltante", "dudoso"] as const;

/*
 * RF-005. El fundamento mínimo de una preevaluación ya no se repite aquí: vive
 * en `@vt/contracts` (`MIN_FUNDAMENTO_PREEVALUACION`, #280), que es lo mismo
 * que lee funding.service.ts.
 */

export interface PrescreenCriterionInput {
  label: string;
  status: string;
  note?: string;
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
    criteria?: PrescreenCriterionInput[];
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

// ============================================================================
// RF-009 — la checklist de una postulación.
//
// Hasta hoy este bloque era un comentario que decía que estas funciones
// «entran el día que entre la pantalla», y esa condición ya se cumple: las
// llama `FundingChecklist`. Exportar un envoltorio que no llama nadie es el
// defecto que dejó `submitApplication` meses aquí con el módulo pareciendo
// completo desde el índice del archivo.
//
// RF-009 «Gestionar checklist y DOCUMENTOS». La mitad de documentos existía en
// el esquema desde 0018 —`funding_application_item.file_id`— y no la escribía ni
// la leía nadie. Desde 0033 el CHECK de `file_asset` admite el sujeto y estas
// dos funciones son el camino: `POST` y `GET` sobre
// `/funding/applications/:id/items/:itemId/document`.
// ============================================================================

/** El documento vigente de un ítem. Uno por ítem: `file_id` es una columna. */
export interface FundingChecklistDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface FundingChecklistItem {
  id: string;
  label: string;
  required: boolean;
  done: boolean;
  /**
   * `null` cuando el ítem no tiene documento, y el API lo manda explícito. Que
   * el ítem tenga documento NO quiere decir que esté cumplido: `done` y
   * `document` son independientes porque adjuntar no es cumplir —el archivo
   * puede ser el borrador, o el del año pasado, y quien marca es la persona que
   * lo miró—.
   */
  document: FundingChecklistDocument | null;
}

export function listApplicationItems(
  applicationId: string,
): Promise<FundingChecklistItem[]> {
  return apiClient.get<FundingChecklistItem[]>(`/funding/applications/${applicationId}/items`);
}

export function addApplicationItem(
  applicationId: string,
  input: { label: string; required: boolean },
): Promise<FundingChecklistItem> {
  return apiClient.post<FundingChecklistItem>(
    `/funding/applications/${applicationId}/items`,
    input,
  );
}

/**
 * El PATCH devuelve `{ id, label, done }` y NO `required`: el controlador no lo
 * incluye. Por eso el tipo de vuelta es más pobre que `FundingChecklistItem` y
 * la pantalla vuelve a listar en vez de fusionar esta respuesta en su estado.
 * Fusionarla dejaría `required` en `undefined` y el recuento de obligatorios
 * —que es para lo que sirve la checklist— pasaría a contar de menos.
 */
export function setApplicationItemDone(
  applicationId: string,
  itemId: string,
  done: boolean,
): Promise<{ id: string; label: string; done: boolean }> {
  return apiClient.patch<{ id: string; label: string; done: boolean }>(
    `/funding/applications/${applicationId}/items/${itemId}`,
    { done },
  );
}

/**
 * Adjunta el documento que pide un ítem. `postForm` y no `post`: el API acepta
 * multipart en el campo `file`, que es lo que manda un navegador con un
 * `<input type="file">`; el JSON con base64 existe para la línea de comandos.
 *
 * Volver a adjuntar SUSTITUYE el documento vigente del ítem y no borra el
 * anterior: `file_asset` es append-only (0007). Lo que se pierde es el camino
 * de vuelta desde la pantalla, no los bytes.
 */
export function attachItemDocument(
  applicationId: string,
  itemId: string,
  file: File,
): Promise<FundingChecklistDocument> {
  const form = new FormData();
  form.append("file", file);
  return apiClient.postForm<FundingChecklistDocument>(
    `/funding/applications/${applicationId}/items/${itemId}/document`,
    form,
  );
}

/**
 * La descarga pasa por `fetch` y no por un `<a href>` a pelo: la ruta exige la
 * cookie de sesión y responde con `Content-Disposition`, y un enlace directo la
 * abriría sin credenciales en algunos navegadores —que es un 401 disfrazado de
 * «el documento no está»—.
 */
export async function downloadItemDocument(
  applicationId: string,
  itemId: string,
  doc: FundingChecklistDocument,
): Promise<void> {
  const res = await fetch(
    `/api/v1/funding/applications/${applicationId}/items/${itemId}/document`,
    { credentials: "include" },
  );
  if (!res.ok) {
    throw new Error("No se pudo descargar el documento. Revisa tu conexión e inténtalo de nuevo.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = doc.fileName;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// RF-013 — quién es qué en una postulación.
// ============================================================================

/**
 * Los cuatro papeles del CHECK de 0018, en el orden en que se leen: quién
 * recibe el dinero, quién ayuda a prepararlo, quién lo ejecuta y quién lo pone.
 *
 * Están aquí y NO en `services/labels.ts` a propósito. M05 ya tiene
 * `PROJECT_ORG_ROLES` con `beneficiaria`/`financiadora` —femenino, y con
 * `coejecutora` y `colaboradora` que aquí no existen—, y M13 tiene
 * `beneficiario`/`financiador` más `asesor` y `operador`. Son dos vocabularios
 * parecidos de dos tablas distintas: juntarlos en un mapa común haría que
 * añadir un papel a uno cambiara el texto del otro, que es exactamente lo que
 * `applicationStatusM07Label` tuvo que evitar duplicando el nombre.
 */
export const PARTY_ROLES = ["beneficiario", "asesor", "operador", "financiador"] as const;

const PARTY_ROLE_LABEL: Record<string, string> = {
  beneficiario: "Beneficiario",
  asesor: "Asesor",
  operador: "Operador",
  financiador: "Financiador",
};

export function partyRoleLabel(papel: string): string {
  return PARTY_ROLE_LABEL[papel] ?? papel;
}

export function listParties(applicationId: string): Promise<FundingParty[]> {
  return apiClient.get<FundingParty[]>(`/funding/applications/${applicationId}/parties`);
}

export function addParty(
  applicationId: string,
  organizationId: string,
  role: string,
): Promise<{ ok: boolean }> {
  return apiClient.post<{ ok: boolean }>(
    `/funding/applications/${applicationId}/parties`,
    { organizationId, role },
  );
}

/**
 * La clave es (postulación, organización, PAPEL): la misma organización puede
 * ser asesora y financiadora a la vez, así que borrar exige decir cuál de las
 * dos se quita. Una ruta por organización sola borraría las dos de golpe.
 */
export function removeParty(
  applicationId: string,
  organizationId: string,
  role: string,
): Promise<void> {
  return apiClient.delete<void>(
    `/funding/applications/${applicationId}/parties/${organizationId}/${role}`,
  );
}
