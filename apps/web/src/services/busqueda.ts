/**
 * Búsqueda global — VT-CORE-RF-002.
 *
 * Aquí no se decide nada: el API ya devuelve cada resultado con su etiqueta en
 * castellano y su enlace. Repetir esa tabla en el navegador la convertiría en dos
 * tablas que se separan el día que se añada un tipo.
 */

import { apiClient } from "./api";

export interface ResultadoDeBusqueda {
  tipo: string;
  /** El nombre del tipo en singular, tal cual lo manda el API. */
  etiqueta: string;
  id: string;
  titulo: string;
  /** Estado o visibilidad: la segunda línea, para distinguir dos parecidos. */
  contexto: string | null;
  enlace: string | null;
}

export interface Busqueda {
  items: ResultadoDeBusqueda[];
  /**
   * `null` cuando no había nada que buscar. Distingue «todavía no has escrito
   * bastante» de «no hay nada», que son dos mensajes distintos.
   */
  consulta: string | null;
  minimo: number;
  /** true si el API recortó por tope (por tipo o total): hay más de lo que
   *  cabe. Opcional por compatibilidad; ausente se trata como «no hay más». */
  hayMas?: boolean;
}

export function buscar(texto: string): Promise<Busqueda> {
  return apiClient.get<Busqueda>(`/search?q=${encodeURIComponent(texto)}`);
}
