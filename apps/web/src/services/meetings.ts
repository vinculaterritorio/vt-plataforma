/**
 * Reuniones, acuerdos y actas — M09.
 *
 * `fullName` llega en `null` cuando la persona es de otra organización. **No es
 * un dato que falte**: el sistema no revela nombres que quien pregunta no
 * supiera ya. La pantalla dice de qué institución venía, que es lo que un acta
 * necesita, y no pinta un hueco donde alguien querría «arreglarlo».
 *
 * Y `externalLabel` es lo contrario: un nombre que quien minuta escribió porque
 * ya lo sabía. Los dos campos coexisten y sólo uno viene lleno.
 */

import { apiClient } from "./api";
import { TOPE_DEL_LISTADO } from './listado';

export interface Meeting {
  id: string;
  title: string;
  heldAt: string;
  modality: string;
  place: string | null;
  subjectType: string | null;
  subjectId: string | null;
  visibility: string;
  createdAt: string;
}

export interface MeetingParticipant {
  id: string;
  role: string;
  attended: boolean;
  /** `null` fuera de la organización propia. Ver la cabecera. */
  fullName: string | null;
  externalLabel: string | null;
  organizationName: string | null;
}

export interface MeetingAgreement {
  id: string;
  meetingId: string;
  description: string;
  assigneeMembershipId: string | null;
  dueOn: string | null;
  status: string;
  completedAt: string | null;
  completionNote: string | null;
}

export interface MeetingMinutes {
  id: string;
  version: number;
  content: string;
  createdAt: string;
}

/**
 * Desde el 12-09-2026 el API acota este listado —100 por defecto, 200 de tope—
 * y dice CUANTAS hay. Antes devolvia todas las reuniones alcanzables, sin tope
 * y sin decirlo.
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y no es cero.
 */
export async function listMeetings(
  subjectType?: string,
  subjectId?: string,
): Promise<{ reuniones: Meeting[]; total: number | null }> {
  const qs = new URLSearchParams();
  if (subjectType && subjectId) {
    qs.set("subjectType", subjectType);
    qs.set("subjectId", subjectId);
  }
  qs.set("limit", String(TOPE_DEL_LISTADO));
  const { datos, total } = await apiClient.getConTotal<Meeting[]>(
    `/meetings?${qs.toString()}`,
  );
  return { reuniones: datos, total };
}

export function createMeeting(input: {
  title: string;
  heldAt: string;
  modality?: string;
  place?: string;
  subjectType?: string;
  subjectId?: string;
}): Promise<Meeting> {
  return apiClient.post<Meeting>("/meetings", input);
}

export function listParticipants(meetingId: string): Promise<MeetingParticipant[]> {
  return apiClient.get<MeetingParticipant[]>(`/meetings/${meetingId}/participants`);
}

export function addParticipant(
  meetingId: string,
  input: { membershipId?: string; externalLabel?: string; role?: string },
): Promise<MeetingParticipant[]> {
  return apiClient.post<MeetingParticipant[]>(`/meetings/${meetingId}/participants`, input);
}

export function listAgreements(meetingId: string): Promise<MeetingAgreement[]> {
  return apiClient.get<MeetingAgreement[]>(`/meetings/${meetingId}/agreements`);
}

export function createAgreement(
  meetingId: string,
  input: { description: string; dueOn?: string },
): Promise<MeetingAgreement> {
  return apiClient.post<MeetingAgreement>(`/meetings/${meetingId}/agreements`, input);
}

export function closeAgreement(
  agreementId: string,
  status: string,
  note?: string,
): Promise<MeetingAgreement> {
  return apiClient.post<MeetingAgreement>(
    `/meeting-agreements/${agreementId}/actions/close`,
    { status, note },
  );
}

export function listMinutes(meetingId: string): Promise<MeetingMinutes[]> {
  return apiClient.get<MeetingMinutes[]>(`/meetings/${meetingId}/minutes`);
}

/** Emite una versión nueva. No existe «editar acta»: la base tampoco lo permite. */
export function issueMinutes(meetingId: string, content: string): Promise<MeetingMinutes> {
  return apiClient.post<MeetingMinutes>(`/meetings/${meetingId}/minutes`, { content });
}
