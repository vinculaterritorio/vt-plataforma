/**
 * Capacidad de plataforma (C-16). organizationId no viaja como autoridad.
 */

import { apiClient } from "./api";
import type { Session } from "./session";

export interface PlatformStatus {
  claimed: boolean;
  youAreAdmin: boolean;
  count: number;
}

export interface PlatformOrganization {
  organizationId: string;
  organizationName: string;
  kind: string;
}

export interface PlatformPerson {
  personId: string;
  vtIdentityId: string;
  fullName: string;
  deactivated: boolean;
}

export function getPlatformStatus(): Promise<PlatformStatus> {
  return apiClient.get<PlatformStatus>("/admin/platform");
}

export function claimPlatform(): Promise<Session> {
  return apiClient.post<Session>("/admin/platform/actions/claim");
}

export function listOrganizations(): Promise<PlatformOrganization[]> {
  return apiClient.get<PlatformOrganization[]>("/admin/organizations");
}

export function createOrganization(input: {
  legalName: string;
  kind: "universidad" | "empresa" | "estado" | "operador";
}): Promise<PlatformOrganization> {
  return apiClient.post<PlatformOrganization>("/admin/organizations", input);
}

export function actAsOrganization(organizationId: string): Promise<Session> {
  return apiClient.post<Session>(
    `/admin/organizations/${organizationId}/actions/act-as`,
  );
}

export function listPersonDirectory(): Promise<PlatformPerson[]> {
  return apiClient.get<PlatformPerson[]>("/admin/persons/directory");
}

export function deactivatePerson(personId: string): Promise<PlatformPerson> {
  return apiClient.post<PlatformPerson>(
    `/admin/persons/${personId}/actions/deactivate`,
  );
}

export function reactivatePerson(personId: string): Promise<PlatformPerson> {
  return apiClient.post<PlatformPerson>(
    `/admin/persons/${personId}/actions/reactivate`,
  );
}
