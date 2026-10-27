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
  /** `IndicatorDefinition.status` del contrato: no hay otros tres. */
  status: EstadoDeDefinicion;
  signedAt: string | null;
}

/** Los tres estados de `indicator_definition` (openapi.yaml, `IndicatorDefinition`). */
export type EstadoDeDefinicion = "propuesta" | "firmada" | "retirada";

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
  /** Una fila por medición, no por organización: puede repetir organización. */
  rows: {
    organizationId: string;
    organizationName: string;
    /** Opcionales: el API los manda desde el 27-10-2026; uno anterior, no. */
    periodStart?: string;
    periodEnd?: string;
    value: number;
    sampleSize: number | null;
  }[];
  /** Mediciones ocultas por no llegar al umbral, no organizaciones. */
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

/*
 * ──────────────────────────────────────────────── LA FIRMA (#314 G4c, I-31)
 *
 * `POST /indicators/definitions/:code/actions/sign`, `x-vt-policy:
 * platform.admin`. Sólo se firma una `propuesta` con sus seis piezas; una
 * firma no se pisa ni se rehace (0114). Respuestas que la pantalla traduce:
 *
 *   · 400 VT_VALIDATION_FAILED con un `details[].field` por pieza ausente;
 *   · 409 VT_CONFLICT: ya firmada, retirada, o dejó de ser propuesta mientras
 *     se firmaba. El código es el mismo en los tres: el caso lo dice el estado
 *     que el servidor tiene AHORA, que la pantalla vuelve a leer;
 *   · 404 VT_NOT_FOUND, sin eco del código;
 *   · 403 VT_AUTH_FORBIDDEN, sin capacidad de plataforma.
 */

/**
 * Las seis piezas, en el orden y con los nombres del API
 * (`PIEZAS_DE_LA_FIRMA` en `indicator.service.ts`). `campo` es lo que viaja
 * en `details[].field`. Numerador y ventana los pedía ya la 0015; las otras
 * cuatro, el acta del 15-10-2026 (I-31).
 */
export const PIEZAS_DE_LA_FIRMA = [
  { campo: "formulaNumerator", nombre: "el numerador", rotulo: "Numerador" },
  { campo: "formulaDenominator", nombre: "el denominador", rotulo: "Denominador" },
  { campo: "exclusions", nombre: "las exclusiones", rotulo: "Exclusiones" },
  { campo: "windowLabel", nombre: "la ventana", rotulo: "Ventana" },
  { campo: "freshnessHours", nombre: "la frescura", rotulo: "Frescura" },
  { campo: "sourceRef", nombre: "la fuente", rotulo: "Fuente" },
] as const;

export type PiezaDeLaFirma = (typeof PIEZAS_DE_LA_FIRMA)[number];
export type CampoDeLaFirma = PiezaDeLaFirma["campo"];

/** Escrita: un número finito, o un texto que no sea sólo espacios (mismo criterio que el API). */
export function piezaEscrita(def: IndicatorDefinition, campo: CampoDeLaFirma): boolean {
  const v: unknown = def[campo];
  return typeof v === "number" ? Number.isFinite(v) : String(v ?? "").trim().length > 0;
}

/** Las piezas que le faltan, en el orden del API. Vacío = se puede firmar. */
export function piezasQueFaltan(def: IndicatorDefinition): PiezaDeLaFirma[] {
  return PIEZAS_DE_LA_FIRMA.filter((p) => !piezaEscrita(def, p.campo));
}

/**
 * Las piezas que nombra un 400 (`details[].field`). Un campo que la pantalla
 * no conoce no se inventa ni se enseña crudo: se descarta, y quien llama dice
 * lo que dijo el servidor.
 */
export function piezasDelRechazo(details: unknown): PiezaDeLaFirma[] {
  if (!Array.isArray(details)) return [];
  const campos = new Set(
    details
      .map((d) => (d && typeof d === "object" ? (d as { field?: unknown }).field : undefined))
      .filter((f): f is string => typeof f === "string"),
  );
  return PIEZAS_DE_LA_FIRMA.filter((p) => campos.has(p.campo));
}

/** «a», «a y b», «a, b y c». */
export function enumerarPiezas(piezas: readonly PiezaDeLaFirma[]): string {
  const nombres = piezas.map((p) => p.nombre);
  const ultima = nombres.at(-1) ?? "";
  const antes = nombres.slice(0, -1);
  return antes.length ? `${antes.join(", ")} y ${ultima}` : ultima;
}

/** Firma una definición. Devuelve la definición tal como quedó en el servidor. */
export function firmarDefinicion(code: string): Promise<IndicatorDefinition> {
  return apiClient.post<IndicatorDefinition>(
    `/indicators/definitions/${encodeURIComponent(code)}/actions/sign`,
  );
}
