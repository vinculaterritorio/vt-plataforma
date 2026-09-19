/**
 * Membresías de la org del contexto — R-2. organizationId no viaja del cliente.
 */

import { apiClient } from "./api";

export interface AdminMembership {
  membershipId: string;
  personId: string;
  fullName: string;
  role: string;
  status: string;
  validFrom: string;
}

export interface PersonOption {
  vtIdentityId: string;
  fullName: string;
}

/**
 * Una sustitución ya hecha: quién salió, quién entró y por qué.
 *
 * `GET /admin/memberships/substitutions` existía desde M01 y ninguna pantalla lo
 * alcanzaba, con el efecto más incómodo posible: la pantalla SABE sustituir --usa
 * `replaceMembership`-- y no sabe enseñar lo que sustituyó. El movimiento que más
 * conviene poder auditar era el único sin rastro visible.
 */
export interface Sustitucion {
  id: string;
  role: string;
  reason: string | null;
  performedAt: string;
  outgoingMembershipId: string;
  successorMembershipId: string;
  performedBy: string;
}

export function listSubstitutions(): Promise<Sustitucion[]> {
  return apiClient.get<Sustitucion[]>("/admin/memberships/substitutions");
}

export function listMemberships(): Promise<AdminMembership[]> {
  return apiClient.get<AdminMembership[]>("/admin/memberships");
}

/**
 * Cuántas personas caben en una búsqueda. El API tiene el mismo número por
 * defecto; se manda explícito para que el tope que se ENSEÑA y el que se APLICA
 * sean el mismo dato y no dos que puedan separarse.
 */
export const TOPE_DE_PERSONAS = 10;

/**
 * Busca personas y dice CUÁNTAS hay, no sólo las que caben.
 *
 * Hasta el 12-09-2026 esto devolvía diez y callaba. Medido: «Gest» casaba 21 y
 * la pantalla enseñaba 10. Quien busca a alguien, no lo ve y concluye que no
 * está dado de alta, da de alta un DUPLICADO — y como esto es la pantalla de
 * otorgar membresías, el duplicado viene con permisos.
 *
 * `total` es `null` cuando la cabecera no llegó: es «no lo sé», y NO es cero.
 */
export async function searchPersons(
  q: string,
): Promise<{ personas: PersonOption[]; total: number | null }> {
  const { datos, total } = await apiClient.getConTotal<PersonOption[]>(
    `/admin/persons?q=${encodeURIComponent(q)}&limit=${TOPE_DE_PERSONAS}`,
  );
  return { personas: datos, total };
}

export function createMembership(
  vtIdentityId: string,
  role: string,
): Promise<AdminMembership> {
  return apiClient.post<AdminMembership>("/admin/memberships", {
    vtIdentityId,
    role,
  });
}

export function revokeMembership(id: string): Promise<AdminMembership> {
  return apiClient.post<AdminMembership>(
    `/admin/memberships/${id}/actions/revoke`,
  );
}

export function reactivateMembership(id: string): Promise<AdminMembership> {
  return apiClient.post<AdminMembership>(
    `/admin/memberships/${id}/actions/reactivate`,
  );
}

export interface Substitution {
  substitutionId: string;
  role: string;
  reason: string;
  performedAt: string;
  outgoingMembershipId: string;
  successorMembershipId: string;
  grantsTransferred: number;
}

/**
 * VT-M01-RF-009. Va aparte de `revokeMembership` porque son dos actos
 * distintos: revocar deja el puesto vacío y sustituir no lo deja nunca. El
 * servidor lo hace en UNA transacción —designar sucesor y revocar al saliente—,
 * así que aquí no hay dos llamadas que puedan quedarse a medias.
 */
export function replaceMembership(
  id: string,
  input: { successorIdentityId: string; reason: string },
): Promise<Substitution> {
  return apiClient.post<Substitution>(
    `/admin/memberships/${id}/actions/replace`,
    input,
  );
}

export function changeMembershipRole(
  id: string,
  role: string,
): Promise<AdminMembership> {
  return apiClient.patch<AdminMembership>(`/admin/memberships/${id}/role`, {
    role,
  });
}

/**
 * Una invitación por correo a alguien que puede no tener cuenta — VT-M01-RF-007.
 *
 * Existe porque una membresía sólo se le puede dar a una identidad QUE YA EXISTE,
 * y una identidad sólo existe cuando esa persona ya entró. El orden que eso impone
 * es el contrario al que hace falta: la persona entra, no ve nada, avisa, la añaden,
 * y recarga. Aquí se pre-autoriza por correo y la membresía se materializa sola en
 * su primer ingreso.
 */
export interface InvitacionPendiente {
  id: string;
  organizationId: string;
  email: string;
  role: string;
  invitadaPor: string;
  creadaEn: string;
}

export function listInvitations(): Promise<InvitacionPendiente[]> {
  return apiClient.get<InvitacionPendiente[]>("/admin/memberships/invitations");
}

export function inviteByEmail(
  email: string,
  role: string,
): Promise<InvitacionPendiente> {
  return apiClient.post<InvitacionPendiente>("/admin/memberships/invitations", {
    email,
    role,
  });
}

/** Retirar una invitación que todavía nadie usó. */
export function withdrawInvitation(id: string): Promise<{ retirada: boolean }> {
  return apiClient.delete<{ retirada: boolean }>(
    `/admin/memberships/invitations/${encodeURIComponent(id)}`,
  );
}
