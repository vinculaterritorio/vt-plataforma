/**
 * Cliente de analítica operativa (`/analytics/*`).
 */
import { apiClient } from './api';

export type VentanaAnalitica = '3m' | '6m' | '12m' | 'todo';

export interface FiltrosAnalitica {
  ventana?: VentanaAnalitica;
  comuna?: string;
  sector?: string;
}

function qs(f: FiltrosAnalitica = {}): string {
  const p = new URLSearchParams();
  if (f.ventana) p.set('ventana', f.ventana);
  if (f.comuna) p.set('comuna', f.comuna);
  if (f.sector) p.set('sector', f.sector);
  const s = p.toString();
  return s ? `?${s}` : '';
}

export interface KpiAnalitico {
  id: string;
  nombre: string;
  valor: number;
  variacionPct: number | null;
  unidad: string;
}

export interface TableroTerritorio {
  kind: string;
  aviso: string;
  ventana: { tipo: string; desde: string; hasta: string; meses: number; zona?: string };
  kpis: KpiAnalitico[];
  serie: { periodo: string; necesidades: number; desafios: number }[];
  embudo: { etapa: string; valor: number }[];
  tiempos: {
    etapa: string;
    p50: number | null;
    p75: number | null;
    p90: number | null;
    histograma: { etiqueta: string; cantidad: number; desde: number; hasta: number }[];
  }[];
  cuellosDeBotella: { etapa: string; p90: number; superaHistorico: boolean }[];
  calor: {
    comuna: string;
    sector: string;
    necesidades: number;
    desafios: number;
    capacidades: number;
    brecha: number;
  }[];
  rankingBrecha: { comuna: string; sector?: string; indice: number }[];
  calidad: {
    indicador: string;
    porcentaje: number | null;
    incompletos: number;
    sinRegistros?: boolean;
  }[];
  alertas: { tipo: string; mensaje: string }[];
  priorizacion?: {
    desafioId: string;
    titulo?: string;
    comuna: string;
    estado: string;
    puntaje: number;
    factores: { nombre: string; aporte: number; detalle: string }[];
  }[];
}

export interface TableroPracticas {
  kind: string;
  aviso: string;
  ventana: { tipo: string; desde: string; hasta: string; meses: number; zona?: string };
  embudo: { etapa: string; valor: number }[];
  tasaTermino: number | null;
  notas: {
    p50: number | null;
    p90: number | null;
    n: number;
    histograma: { etiqueta: string; cantidad: number }[];
  };
  horas: {
    p50: number | null;
    p90: number | null;
    n: number;
    histograma: { etiqueta: string; cantidad: number }[];
  };
  detalleEstados?: { etapa: string; valor: number }[];
}

export interface TableroRol extends TableroTerritorio {
  rol: string;
  practicas?: {
    embudo: { etapa: string; valor: number }[];
    tasaTermino?: number | null;
    notas: {
      p50: number | null;
      p90: number | null;
      n: number;
      histograma: { etiqueta: string; cantidad: number }[];
    };
    horas?: {
      p50: number | null;
      p90: number | null;
      n: number;
      histograma: { etiqueta: string; cantidad: number }[];
    };
  };
  capacidadesVsDemanda?: {
    capacidades: number;
    necesidadesCompatibles: number;
    invitacionesRecibidas: number;
    invitacionesAceptadas: number;
    tiempoRespuestaP50: number | null;
  };
}

export function obtenerAnaliticaTerritorio(f?: FiltrosAnalitica): Promise<TableroTerritorio> {
  return apiClient.get<TableroTerritorio>(`/analytics/territorio${qs(f)}`);
}

export function obtenerAnaliticaRol(f?: FiltrosAnalitica): Promise<TableroRol> {
  return apiClient.get<TableroRol>(`/analytics/rol${qs(f)}`);
}

export function obtenerAnaliticaPracticas(f?: FiltrosAnalitica): Promise<TableroPracticas> {
  return apiClient.get<TableroPracticas>(`/analytics/practicas${qs(f)}`);
}
