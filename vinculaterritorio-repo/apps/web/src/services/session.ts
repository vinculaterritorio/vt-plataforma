/**
 * Session service — S-001/S-002/S-003
 * Cookie-based BFF authentication; organizationId never travels from client
 */

import { apiClient } from './api';

export interface ContextOption {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  role: string;
  ecosystemId?: string | null;
  ecosystemName?: string | null;
  lastUsed?: boolean;
}

export interface ActingOrganization {
  organizationId: string;
  organizationName: string;
  kind: string;
}

export interface Session {
  identityId: string;
  displayName: string;
  /**
   * null cuando la sesión está autenticada pero todavía no eligió contexto (WF-02).
   * Acceder no otorga contexto: elegirlo es S-003 y se revalida en el servidor.
   */
  activeContext: ContextOption | null;
  /** Conteo de contextos activos elegibles para esta identidad. */
  availableContexts?: number;
  /** Estado del contexto calculado en servidor para UX y observabilidad. */
  contextState?: 'ACTIVE' | 'REQUIRED' | 'NO_MEMBERSHIPS';
  /** Capacidad de plataforma (C-16). La emite el servidor; no es un rol. */
  platformAdmin?: boolean;
  /** Act-as: org en sesión sin membresía inventada. */
  actingOrganization?: ActingOrganization | null;
  /** Caducidad por inactividad; se empuja con cada petición. ISO-8601. */
  expiresAt?: string;
  /** Caducidad absoluta; ésta no se empuja. ISO-8601. */
  absoluteExpiresAt?: string;
  /**
   * B-04: Si existe, este contexto fue el último activo en la sesión anterior.
   * El frontend lo auto-activa sin que el usuario tenga que seleccionar.
   * Si fue revocado, fallback al selector.
   */
  lastOrganizationId?: string;
}

/**
 * Mecanismos de acceso disponibles en el entorno (S-001).
 * La pantalla de acceso los usa para no ofrecer un botón muerto.
 */
export interface MecanismoDeAcceso {
  id: string;
  etiqueta: string;
  ruta: string;
}

export async function getAuthStatus(): Promise<{
  disponible: boolean;
  mecanismos: MecanismoDeAcceso[];
}> {
  return apiClient.get('/auth/providers');
}

/**
 * Cierra la sesión del BFF y devuelve la URL de regreso al acceso (S-001).
 */
export async function logout(): Promise<{ logoutUrl: string }> {
  return apiClient.post<{ logoutUrl: string }>('/auth/logout');
}

/**
 * Get current session and identity (S-001)
 */
export async function getSession(): Promise<Session> {
  return apiClient.get<Session>('/session');
}

/**
 * Get available contexts/memberships (S-003)
 */
export async function getContexts(): Promise<ContextOption[]> {
  return apiClient.get<ContextOption[]>('/contexts');
}

/**
 * Activate a context (revalides server-side; audits ContextSwitched) — S-003
 * organizationId never travels as authority; membershipId is revalidated on server
 */
export async function activateContext(
  membershipId: string
): Promise<Session> {
  return apiClient.post<Session>('/contexts/actions/activate', {
    membershipId,
  });
}

/** Tenant de trabajo: membresía activa, o act-as de plataforma sin fingir rol. */
export function workingOrganization(session: Session | null | undefined): ContextOption | null {
  if (!session) return null;
  if (session.activeContext) return session.activeContext;
  if (session.actingOrganization) {
    return {
      membershipId: '',
      organizationId: session.actingOrganization.organizationId,
      organizationName: session.actingOrganization.organizationName,
      role: '',
    };
  }
  return null;
}
