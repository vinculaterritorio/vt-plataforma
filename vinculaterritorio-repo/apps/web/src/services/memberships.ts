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

export function listMemberships(): Promise<AdminMembership[]> {
  return apiClient.get<AdminMembership[]>("/admin/memberships");
}

export function searchPersons(q: string): Promise<PersonOption[]> {
  return apiClient.get<PersonOption[]>(
    `/admin/persons?q=${encodeURIComponent(q)}`,
  );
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

export function changeMembershipRole(
  id: string,
  role: string,
): Promise<AdminMembership> {
  return apiClient.patch<AdminMembership>(`/admin/memberships/${id}/role`, {
    role,
  });
}
