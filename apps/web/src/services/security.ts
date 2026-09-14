/**
 * Postura de seguridad de la plataforma — `GET /api/v1/admin/security`.
 *
 * Es de LECTURA y de una sola pieza: el endpoint devuelve lo que el despliegue
 * es, no lo que alguien querría que fuese. Aquí no hay `POST` ni `PATCH` a
 * propósito — el proveedor de identidad y la duración de la sesión se configuran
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

export function getPosturaDeSeguridad(): Promise<PosturaDeSeguridad> {
  return apiClient.get<PosturaDeSeguridad>('/admin/security');
}
