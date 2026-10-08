/**
 * Postura de seguridad de la plataforma — `GET /api/v1/admin/security`.
 *
 * La postura es de LECTURA: el endpoint devuelve lo que el despliegue
 * es, no lo que alguien querría que fuese. El proveedor de identidad y la duración de la sesión se configuran
 * por variables de entorno, y una pantalla que ofreciera cambiarlas estaría
 * prometiendo algo que el servidor no puede hacer.
 *
 * El contrato de abajo es el acordado con el API. Los nombres van en castellano
 * porque así los emite el servidor; no se traducen aquí para que un cambio de
 * campo rompa el tipado en vez de llegar en silencio como `undefined`.
 *
 * Ojo con lo que NO trae: ni un valor de configuración (sólo `faltan`, que son
 * NOMBRES de variables), ni un listado de personas con sesión abierta (sólo el
 * conteo). Las dos ausencias son deliberadas y la pantalla las dice en voz alta.
 */

import { apiClient } from './api';

export interface PosturaDeSeguridad {
  proveedorDeIdentidad: {
    modo: 'mock' | 'oidc' | 'sin_configurar';
    /** Sólo el host: «accounts.google.com». Nunca la URL con parámetros. */
    emisor: string;
    conexion: string;
    /** Alta automática de identidad en el primer ingreso. */
    altaAutomatica: boolean;
    /** Nombres de las variables de configuración que faltan. Nunca sus valores. */
    faltan: string[];
  };
  segundoFactor: {
    estado: 'no_aplicable' | 'no_gestionable' | 'no_verificable';
    titular: string;
    detalle: string;
    queHaceFalta: string;
  };
  sesion: {
    inactividadSegundos: number;
    absolutaSegundos: number;
    cookieHttpOnly: boolean;
    cookieSameSite: string;
    cookieSecure: boolean;
    /** Un conteo, no un listado: aquí no se identifica a nadie. */
    abiertasAhora: number;
  };
  accesoDeDesarrollo: { habilitado: boolean; variable: string };
}

/** Un incidente de seguridad, tal y como lo devuelve el API (VT-SEC-IR-001). */
export interface Incidente {
  id: string;
  detectedAt: string;
  severity: 'baja' | 'media' | 'alta' | 'critica';
  title: string;
  scope: string;
  impact: string;
  actions: string;
  affectedOrganizations: string[];
  status: 'abierto' | 'contenido' | 'cerrado';
  closedAt: string | null;
  closureNote: string | null;
  createdAt: string;
  /**
   * Qué se decidió sobre notificar a la Agencia (Ley 21.719, migración 0059).
   *
   * `pendiente` es INFORMACIÓN, no un hueco: significa que nadie lo ha mirado
   * todavía, y un incidente no se puede cerrar así.
   */
  notificationDecision: 'pendiente' | 'no_corresponde' | 'notificada';
  notifiedAgencyAt: string | null;
  notifiedSubjectsAt: string | null;
  /** Plazo legal. Llega vacío a propósito: la cifra está sin decidir (P-04). */
  notifyBefore: string | null;
  decisionReason: string | null;
}

export interface RegistrarIncidenteInput {
  detectedAt?: string;
  severity: Incidente['severity'];
  title: string;
  scope: string;
  impact: string;
  actions: string;
  affectedOrganizations: string[];
}

/** VT-SEC-IR-001: guarda el registro; no publica ni envía avisos. */
export function registrarIncidente(input: RegistrarIncidenteInput): Promise<Incidente> {
  return apiClient.post<Incidente>('/admin/incidents', input);
}

export function decidirNotificacion(id: string, input: {
  decision: Incidente['notificationDecision'];
  reason: string;
  notifiedAgencyAt?: string;
}): Promise<Incidente> {
  return apiClient.post<Incidente>(`/admin/incidents/${encodeURIComponent(id)}/actions/decide-notification`, input);
}

export function cambiarEstadoIncidente(id: string, input: {
  status: Incidente['status'];
  closureNote?: string;
}): Promise<Incidente> {
  return apiClient.post<Incidente>(`/admin/incidents/${encodeURIComponent(id)}/actions/set-status`, input);
}

/** Los incidentes registrados, del más reciente al más antiguo. */
export function listarIncidentes(): Promise<Incidente[]> {
  return apiClient.get<Incidente[]>('/admin/incidents');
}

export function getPosturaDeSeguridad(): Promise<PosturaDeSeguridad> {
  return apiClient.get<PosturaDeSeguridad>('/admin/security');
}
