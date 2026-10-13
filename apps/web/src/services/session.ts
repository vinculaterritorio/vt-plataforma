/**
 * Session service — S-001/S-002/S-003
 * Cookie-based BFF authentication; organizationId never travels from client
 */

import { apiClient, marcarCierreVoluntario } from './api';

export interface ContextOption {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  /**
   * Tipo de la organización (`organization.kind`): universidad, empresa, estado
   * u operador. Lo resuelve el SERVIDOR y viene en el contexto activo y en cada
   * opción de `/contexts` (#333). Aquí sólo sirve para no ofrecer lo que el
   * servidor va a negar; quien decide es él, con el tipo que lee por su cuenta.
   *
   * OPCIONAL A PROPÓSITO: un API anterior a #333 no lo manda. Y ausente no es
   * «cualquiera»: `canRegisterNeed` y los selectores de rol lo tratan como «no
   * se sabe», que es no ofrecer.
   */
  organizationKind?: string;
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
  /**
   * #337: Última membresía activa en la sesión anterior.
   * Si la persona tiene más de una membresía en la misma organización,
   * se auto-activa esta membresía específica en lugar de elegir arbitrariamente.
   */
  lastMembershipId?: string;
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

/**
 * Lo que `GET /auth/providers` contesta de verdad.
 *
 * `mode` y `jitProvisioning` los emite el controlador desde siempre y este tipo
 * no los declaraba, así que quien llamaba a `getAuthStatus` no podía verlos sin
 * un `as any`: la pantalla de acceso acabó pidiendo la ruta a mano con `fetch`
 * para leer `mode`. Se declaran opcionales porque un despliegue sin proveedor
 * configurado puede no mandarlos, y afirmar un modo que no vino sería inventarlo.
 */
export interface EstadoDeAcceso {
  disponible: boolean;
  mecanismos: MecanismoDeAcceso[];
  /** `google`, `mock`, … tal como lo nombra el servidor. */
  mode?: string;
  /** Alta automática de identidad en el primer ingreso. */
  jitProvisioning?: boolean;
}

export async function getAuthStatus(): Promise<EstadoDeAcceso> {
  return apiClient.get<EstadoDeAcceso>('/auth/providers');
}

/**
 * Cierra la sesión del BFF y devuelve la URL de regreso al acceso (S-001).
 *
 * Antes del POST se marca cierre voluntario: los 401 de peticiones concurrentes
 * no deben pintarse como «sesión caducó» ni arrastrar `redirect_to` a la ruta
 * de la que la persona acaba de salir.
 */
export async function logout(): Promise<{ logoutUrl: string }> {
  marcarCierreVoluntario();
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

/** Tenant de trabajo: retorna el contexto activo si existe. */
export function workingOrganization(session: Session | null | undefined): ContextOption | null {
  if (!session) return null;
  return session.activeContext;
}
