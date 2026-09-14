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
 *    a secas: el resultado va en la misma llamada, y sólo UNA vez: una
 *    participación ya finalizada no se reescribe y el API responde 409.
 *  - Al ecosistema no sale una brecha que habla de OTRA organización: sólo las
 *    de sector, las de territorio y las de la propia empresa.
 */

import { apiClient } from "./api";
import { conTope } from "./listado";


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

/**
 * Desde el 12-09-2026 el API respeta el `limit` que este servicio YA le mandaba
 * via `conTope` —hasta hoy lo IGNORABA, asi que la pantalla creia estar acotando
 * y no lo estaba— y ademas dice CUANTOS hay.
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo se», y no es cero.
 */
export async function listGaps(): Promise<{
  brechas: TrainingGap[];
  total: number | null;
}> {
  const { datos, total } = await apiClient.getConTotal<TrainingGap[]>(
    `/training/gaps?${conTope("")}`,
  );
  return { brechas: datos, total };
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

/**
 * RF-002. La pantalla llevaba desde el principio diciendo «hay que marcarla como
 * del ecosistema» y no había forma de hacerlo: ni esta función ni el endpoint.
 */
export function shareGap(id: string): Promise<TrainingGap> {
  return apiClient.post<TrainingGap>(`/training/gaps/${id}/actions/share`, {});
}

/**
 * RF-002 y RF-003, la vuelta atrás. Una decisión que sólo se puede tomar en un
 * sentido no es una decisión: compartir existía y retirar no.
 *
 * `groupingsUndone` es cuántas agrupaciones se deshicieron. Otras
 * organizaciones habían metido esa brecha en sus grupos, y esos grupos se
 * armaron porque estaba publicada. Hay que enseñar ese número a quien retira, o
 * el botón borra en silencio lo que otras construyeron; de QUIÉN eran no se
 * dice, porque eso sí es suyo.
 */
export function withdrawGap(id: string): Promise<TrainingGap & { groupingsUndone: number }> {
  return apiClient.post<TrainingGap & { groupingsUndone: number }>(
    `/training/gaps/${id}/actions/withdraw`,
    {},
  );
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

/** El grupo era de sólo escritura: un número de miembros y ninguna forma de ver cuáles. */
export function listClusterMembers(clusterId: string): Promise<TrainingGap[]> {
  return apiClient.get<TrainingGap[]>(`/training/clusters/${clusterId}/members`);
}

/** Agrupar mal es un error corriente; sin esto no tenía vuelta atrás. */
export function removeFromCluster(clusterId: string, gapId: string): Promise<unknown> {
  return apiClient.delete<unknown>(`/training/clusters/${clusterId}/members/${gapId}`);
}

/**
 * Las ofertas, y CUÁNTAS hay en total.
 *
 * Era la única de la familia que pedía la lista sin tope y sin total: el API
 * cortaba en 200 en silencio y la pantalla la enseñaba como completa. Ahora pide
 * el tope explícito, igual que `listGaps`, y devuelve el total para que
 * `ListaCortada` pueda decir «se muestran 200 de 213».
 *
 * `total` es `null` cuando la cabecera no llega: es «no lo sé», y no es cero.
 */
export async function listOffers(q?: string): Promise<{
  ofertas: TrainingOffer[];
  total: number | null;
}> {
  const cola = conTope(q ? `q=${encodeURIComponent(q)}` : "");
  const { datos, total } = await apiClient.getConTotal<TrainingOffer[]>(
    `/training/offers?${cola}`,
  );
  return { ofertas: datos, total };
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

/**
 * RF-005 «relacionar oferta con brecha». Existía en la base y en el API desde
 * 0021 y no existía aquí: ni esta función ni ningún control que la llamara, así
 * que el requisito estaba cumplido a medias y nadie podía usarlo.
 */
export function linkOfferToGap(offerId: string, gapId: string): Promise<unknown> {
  return apiClient.post<unknown>(`/training/offers/${offerId}/gaps`, { gapId });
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
