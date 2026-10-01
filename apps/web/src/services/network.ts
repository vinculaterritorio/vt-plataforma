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
  /** Dónde ESTÁ: la región de su domicilio. Es lo que sitúa su punto. */
  region: string | null;
  /**
   * Dónde OPERA: las regiones que declara cubrir (ADR-075). Opcional porque un
   * API anterior a la 0062 no la manda —y hoy mismo, uno sin desplegar—. Ausente
   * se trata como lista VACÍA: «no declara cobertura», nunca «cubre todo».
   */
  cubre?: string[];
}

export interface AristaRed {
  desde: string;
  hasta: string;
  tipo: "convenio" | "proyecto";
}

export interface Red {
  nodes: NodoRed[];
  edges: AristaRed[];
  /**
   * Organizaciones por región. `total: null` = la región tiene menos de
   * `umbralSmallN` organizaciones y el API no publica cuántas (P-16, #245).
   */
  byRegion: { region: string | null; total: number | null }[];
  /** El k con el que se suprimió `byRegion`. Ausente en un API anterior a #265. */
  umbralSmallN?: number;
  /** Total real de vínculos bajo RLS, antes del tope de /network. Opcional por
   *  compatibilidad; ausente se trata como «no recortada». */
  totalVinculos?: number;
  /** true si `edges` viene recortado al tope y no son todos. */
  truncado?: boolean;
  /**
   * Decisión 3 de ADR-075: ¿se ilumina también por cobertura al señalar una
   * región? La decide el servidor. Ausente = `false`, que es el default de la
   * política: sin respuesta explícita, el mapa habla de dónde ESTÁ la gente.
   */
  realzaCobertura?: boolean;
}

export function getNetwork(): Promise<Red> {
  return apiClient.get<Red>("/network");
}
