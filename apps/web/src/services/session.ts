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
   * Tipo de la organización (`organization.kind`): universidad, empresa,
   * estado, operador o territorial. Lo resuelve el SERVIDOR y viene en el contexto activo y en cada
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
  /**
   * Sólo en `GET /contexts` (#337): `true` en la opción que es la última
   * membresía que la persona activó, tal como la recuerda el SERVIDOR. Como
   * mucho una; ninguna si no activó nunca un contexto o si esa membresía ya no
   * está vigente —no aparece en la lista y no se marca otra en su lugar—.
   *
   * Es lo único con lo que la aplicación decide qué contexto abrir sola. No se
   * deduce de la organización: con dos membresías en la misma, «la de esa
   * organización» no existe.
   */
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
   * B-04: la organización de la última membresía que la persona activó. Dice
   * DÓNDE estaba trabajando; no dice a qué contexto volver —puede tener dos
   * membresías ahí— y la aplicación ya no decide nada con este campo (#337).
   */
  lastOrganizationId?: string | null;
  /**
   * #337: la última MEMBRESÍA que la persona activó, siga o no vigente. La
   * recuerda el servidor por la identidad de la sesión. Es memoria, no permiso.
   * `null` si nunca activó un contexto o si el servidor no puede decir cuál fue.
   *
   * OPCIONAL A PROPÓSITO, como `organizationKind`: un API anterior a #337 no lo
   * manda, y ausente es «no se sabe». Con «no se sabe» no se abre ningún
   * contexto por la persona: se le pide elegir. No se vuelve a buscar por
   * organización.
   */
  lastMembershipId?: string | null;
  /**
   * #337: `true` sólo si esa última membresía sigue HOY entre las activas de
   * la persona. Con `false` y `lastMembershipId` puesto, el último contexto
   * existió y ya no está disponible: la pantalla lo dice y no abre otro.
   */
  lastMembershipAvailable?: boolean;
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
