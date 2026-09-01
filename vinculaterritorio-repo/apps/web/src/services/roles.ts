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

/** C1 Brief L35: la industria registra la necesidad. */
export function canRegisterNeed(role: string | undefined): boolean {
  return role === 'representante_empresarial';
}

/** C1 Brief L36: la universidad estructura (WF-06/07). */
export function canStructureNeed(role: string | undefined): boolean {
  return role === 'gestor_institucional';
}

export function canEditNeedDraft(role: string | undefined): boolean {
  return canRegisterNeed(role) || canStructureNeed(role);
}
