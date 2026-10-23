/**
 * La red de vínculos del contexto — lo que alimenta el grafo.
 *
 * `GET /api/v1/network` ya viene acotado por RLS: es la red del ecosistema de
 * quien mira, no la del país. El conteo de organizaciones por región, de toda
 * la plataforma, vive en `GET /api/v1/network/by-region` (#332): lo ve el
 * gobierno regional y la administración de la plataforma. Para el resto esa
 * ruta responde 403 `VT_AUTH_FORBIDDEN` y `getTerritorioDeLaRed` devuelve `null`.
 */
import { apiClient } from "./api";

export interface NodoRed {
  id: string;
  nombre: string;
  /** 'universidad' | 'empresa' | 'estado' | 'operador' | 'territorial' — el catálogo de kind. */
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

/**
 * Organizaciones por región de toda la plataforma. `total: null` = la región
 * tiene menos de `umbralSmallN` organizaciones y el API no publica cuántas
 * (P-16, #245).
 */
export interface TerritorioDeLaRed {
  byRegion: { region: string | null; total: number | null }[];
  umbralSmallN: number;
}

export function getNetwork(): Promise<Red> {
  return apiClient.get<Red>("/network");
}

/**
 * El agregado territorial. `null` SÓLO cuando la sesión no tiene el permiso
 * (403 `VT_AUTH_FORBIDDEN`): no es un fallo de la red propia, es la reserva de
 * #332. Otro 403 no es esa reserva: `VT_CONTEXT_INVALID` (sin contexto
 * activo) se relanza para que la pantalla lo diga, en vez de explicar que el
 * conteo es del gobierno regional a quien quizá sí lo puede ver. Un 500 o un
 * corte, igual: se relanzan.
 */
export async function getTerritorioDeLaRed(): Promise<TerritorioDeLaRed | null> {
  try {
    return await apiClient.get<TerritorioDeLaRed>("/network/by-region");
  } catch (e: unknown) {
    const { status, code } = e as { status?: number; code?: string };
    if (status === 403 && code === "VT_AUTH_FORBIDDEN") return null;
    throw e;
  }
}
