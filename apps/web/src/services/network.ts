/**
 * La red de vínculos del contexto — lo que alimenta el grafo y la coropleta.
 *
 * `GET /api/v1/network` ya viene acotado por RLS: es la red del ecosistema de
 * quien mira, no la del país. El front sólo la pinta.
 */
import { apiClient } from "./api";

export interface NodoRed {
  id: string;
  nombre: string;
  /** 'universidad' | 'empresa' | 'estado' | 'operador' — el catálogo de kind. */
  kind: string;
  region: string | null;
}

export interface AristaRed {
  desde: string;
  hasta: string;
  tipo: "convenio" | "proyecto";
}

export interface Red {
  nodes: NodoRed[];
  edges: AristaRed[];
  byRegion: { region: string | null; total: number }[];
  /** Total real de vínculos bajo RLS, antes del tope de /network. Opcional por
   *  compatibilidad; ausente se trata como «no recortada». */
  totalVinculos?: number;
  /** true si `edges` viene recortado al tope y no son todos. */
  truncado?: boolean;
}

export function getNetwork(): Promise<Red> {
  return apiClient.get<Red>("/network");
}
