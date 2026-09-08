/**
 * Directorio de organizaciones — lo que RF-003 necesita para ser usable.
 *
 * El otro listado, `/admin/organizations` en platform.ts, exige `platform.admin`
 * y trae la ficha completa. Éste sólo trae id y nombre, y lo puede llamar
 * cualquiera con contexto activo: sirve para elegir una contraparte, no para
 * inspeccionar el ecosistema.
 */

import { apiClient } from "./api";

export interface OrganizationOption {
  id: string;
  legalName: string;
}

export function listOrganizationDirectory(q?: string): Promise<OrganizationOption[]> {
  const cola = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiClient.get<OrganizationOption[]>(`/organizations${cola}`);
}
