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
import { conTope } from "./listado";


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

/**
 * El tope ya se pedia; lo que faltaba era que el API lo respetara y dijera
 * CUANTOS hay. Hasta el 12-09-2026 devolvia todos —medido: 22 MB y ordenacion
 * en disco con 50.000 filas— y este `limit` se ignoraba.
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y NO es cero.
 */
export async function listAgreements(): Promise<{
  convenios: Agreement[];
  total: number | null;
}> {
  const { datos, total } = await apiClient.getConTotal<Agreement[]>(
    `/agreements?${conTope("")}`,
  );
  return { convenios: datos, total };
}

/** RF-007. `days` tiene valor por defecto en el servidor. */
export function listExpiring(days?: number): Promise<Agreement[]> {
  return apiClient.get<Agreement[]>(
    `/agreements/expiring${days === undefined ? "" : `?days=${days}`}`,
  );
}

/**
 * RF-001. `summary` y `signedOn` viajan desde que existen: el API los aceptaba
 * y el formulario mandaba solo titulo y tipo, asi que un convenio registrado
 * desde la pantalla no podia decir NUNCA cuando se firmo —y volver a ponerlo
 * despues no se podia, porque no hay edicion—.
 */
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

/**
 * Desligar una parte SI existe, y borrar el convenio no: es el mismo argumento
 * que el de los proyectos. Relacionar una parte por error y no poder deshacerlo
 * dejaria una relacion falsa para siempre, y ahi no hay nada firmado que
 * proteger.
 *
 * Quedarse sin ninguna parte esta permitido a proposito: el convenio ya se
 * registra y se pone vigente sin ninguna, y la organizacion que lo gobierna
 * consta siempre aparte. El motivo largo esta en `desligarParte`, en el API.
 */
export function removeParty(id: string, organizationId: string): Promise<AgreementParty[]> {
  return apiClient.delete<AgreementParty[]>(
    `/agreements/${id}/organizations/${organizationId}`,
  );
}

export interface AgreementProject {
  projectId: string;
  title: string;
  status: string;
  linkedAt: string;
}

/** RF-005. Ver lo que ampara el convenio, no solo relacionarlo a ciegas. */
export function listProjects(id: string): Promise<AgreementProject[]> {
  return apiClient.get<AgreementProject[]>(`/agreements/${id}/projects`);
}

export function linkProject(id: string, projectId: string): Promise<{ ok: boolean }> {
  return apiClient.post<{ ok: boolean }>(`/agreements/${id}/projects`, { projectId });
}

/**
 * Desligar SI existe, y borrar el convenio no: relacionar un proyecto por error
 * y no poder deshacerlo dejaria una relacion falsa para siempre, y ahi no hay
 * nada firmado que proteger.
 */
export function unlinkProject(id: string, projectId: string): Promise<{ ok: boolean }> {
  return apiClient.delete<{ ok: boolean }>(`/agreements/${id}/projects/${projectId}`);
}

/**
 * RF-004. No hay reemplazo ni borrado: `file_asset` es append-only y el orden de
 * carga ES el historial de versiones (0017). La lista llega de la mas antigua a
 * la mas nueva, asi que la ultima de la lista es la vigente.
 */
export interface AgreementDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export function listDocuments(id: string): Promise<AgreementDocument[]> {
  return apiClient.get<AgreementDocument[]>(`/agreements/${id}/documents`);
}

export function attachDocument(id: string, file: File): Promise<AgreementDocument> {
  const form = new FormData();
  form.append("file", file);
  return apiClient.postForm<AgreementDocument>(`/agreements/${id}/documents`, form);
}

/**
 * La descarga pasa por `fetch` y no por un enlace directo: el endpoint exige la
 * cookie de sesion y responde con `Content-Disposition`, asi que un `<a href>` a
 * pelo abriria la ruta sin credenciales en algunos navegadores.
 */
export async function downloadDocument(id: string, doc: AgreementDocument): Promise<void> {
  const res = await fetch(`/api/v1/agreements/${id}/documents/${doc.id}/content`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error("No se pudo descargar el documento. Revisa tu conexion e intentalo de nuevo.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = doc.fileName;
  a.click();
  URL.revokeObjectURL(url);
}
