/**
 * Catálogo de indicadores y mediciones — M10.
 *
 * Distinto de `services/indicators.ts`, que consume `/indicators/snapshot`: eso
 * es una foto calculada al vuelo del esbozo anterior. Esto es el catálogo con
 * su estado de firma y las mediciones registradas.
 *
 * `status` viene en cada definición y NO es opcional en la pantalla. El catálogo
 * entero está en `propuesta`: `data/metricas.md` dice que las trece fórmulas
 * esperan la firma del dueño de analítica (P-03). Una cifra presentada sin decir
 * que su fórmula no está acordada es una cifra que alguien va a citar.
 */

import { apiClient } from "./api";

export interface IndicatorDefinition {
  code: string;
  name: string;
  description: string | null;
  formulaNumerator: string | null;
  formulaDenominator: string | null;
  exclusions: string | null;
  windowLabel: string | null;
  freshnessHours: number | null;
  unit: string;
  scopeLevel: string;
  sourceRef: string | null;
  status: string;
  signedAt: string | null;
}

export interface IndicatorMeasurement {
  id: string;
  code: string | null;
  scopeLevel: string;
  periodStart: string;
  periodEnd: string;
  value: number | null;
  denominator: number | null;
  sampleSize: number | null;
  source: string;
  definitionStatus: string | null;
}

/**
 * `ok:false` NO es un error: es una propiedad de los datos. El API responde 200
 * con el motivo, y la pantalla lo muestra como explicación.
 */
export interface Aggregate {
  ok: boolean;
  reason?: string;
  value?: number;
  denominator?: number | null;
  sampleSize?: number | null;
  parts?: number;
  unit?: string;
}

export interface Comparison {
  code: string;
  periodStart: string;
  periodEnd: string;
  rows: {
    organizationId: string;
    organizationName: string;
    value: number;
    sampleSize: number | null;
  }[];
  hiddenBySmallN: number;
  ranked: boolean;
  threshold: number;
}

/** Lo que hay que decir para registrar una medición (M10, RF-002/RF-003). */
export interface MedicionNueva {
  code: string;
  periodStart: string;
  periodEnd: string;
  value: number;
  denominator?: number | null;
  sampleSize?: number | null;
  /**
   * De dónde sale la cifra. OBLIGATORIA y el servidor la exige: «una cifra sin
   * fuente no se puede auditar ni rehacer». No es un campo de adorno.
   */
  source: string;
}

export interface MedicionRegistrada {
  code: string;
  periodStart: string;
  periodEnd: string;
  value: number;
}

/**
 * Registra una medición — `POST /indicators/measurements`.
 *
 * La ruta existía desde M10 y NINGUNA pantalla la alcanzaba: el catálogo enseñaba
 * los indicadores y no había manera de alimentarlos. Un tablero que sólo se puede
 * rellenar con `curl` es un tablero que se queda vacío.
 */
export function registrarMedicion(m: MedicionNueva): Promise<MedicionRegistrada> {
  return apiClient.post<MedicionRegistrada>("/indicators/measurements", m);
}

export function listDefinitions(): Promise<IndicatorDefinition[]> {
  return apiClient.get<IndicatorDefinition[]>("/indicators/definitions");
}

export function getSeries(
  code: string,
  from?: string,
  to?: string,
): Promise<IndicatorMeasurement[]> {
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const cola = qs.toString();
  return apiClient.get<IndicatorMeasurement[]>(
    `/indicators/definitions/${code}/series${cola ? `?${cola}` : ""}`,
  );
}

export function getAggregate(code: string, from?: string, to?: string): Promise<Aggregate> {
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const cola = qs.toString();
  return apiClient.get<Aggregate>(
    `/indicators/definitions/${code}/aggregate${cola ? `?${cola}` : ""}`,
  );
}

/** Falla con 400 mientras el umbral small-N no esté fijado (P-16). */
export function getComparison(code: string, from: string, to: string): Promise<Comparison> {
  return apiClient.get<Comparison>(
    `/indicators/definitions/${code}/comparison?from=${from}&to=${to}`,
  );
}
