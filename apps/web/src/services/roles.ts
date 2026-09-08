/**
 * Etiquetas UI de roles de membresía — data/roles.md §1 y §4.3
 * El valor persistido/enviado es SIEMPRE el id snake_case del catálogo;
 * este mapa es solo presentación. Único mapa permitido (T-02).
 */

export const ROLE_LABELS: Record<string, string> = {
  gestor_institucional: 'Gestor institucional',
  gestor_regional: 'Gestor regional',
  representante_empresarial: 'Representante empresarial',
};

/**
 * Etiqueta UI del rol. Si el id no está en el catálogo,
 * devuelve el id crudo (no se inventa una etiqueta).
 */
export function getRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

/**
 * Act-as de plataforma (sin membership.role). No eleva una membresía real:
 * si hay rol de catálogo, manda ese rol (C1 Brief L35).
 */
export function isPlatformActing(
  platformAdmin?: boolean,
  role?: string,
): boolean {
  return Boolean(platformAdmin) && !role;
}

/** C1 Brief L35: la industria registra. Act-as no finge representante (CB-H1). */
export function canRegisterNeed(
  role: string | undefined,
  _platformAdmin?: boolean,
): boolean {
  return role === 'representante_empresarial';
}

/** C1 Brief L36: la universidad estructura (WF-06/07). Act-as no finge gestor. */
export function canStructureNeed(
  role: string | undefined,
  _platformAdmin?: boolean,
): boolean {
  return role === 'gestor_institucional';
}

export function canEditNeedDraft(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  return canRegisterNeed(role, platformAdmin) || canStructureNeed(role, platformAdmin);
}

/**
 * Policy unit.manage — VT-M01-RF-002. Misma regla que administrar membresías, y
 * por el mismo motivo: la estructura interna de una institución la ordena quien
 * la gestiona. Es cortesía de interfaz; el control está en el guard del API.
 */
export function canManageUnits(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  return canManageMemberships(role, platformAdmin);
}

/** Policy membership.manage (G-R-2) o capacidad de plataforma (C-16). */
export function canManageMemberships(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  return (
    Boolean(platformAdmin) ||
    role === "gestor_institucional" ||
    role === "gestor_regional"
  );
}
