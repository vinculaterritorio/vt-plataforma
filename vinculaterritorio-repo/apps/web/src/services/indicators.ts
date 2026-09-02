import { apiClient } from "./api";

export interface Indicator {
  id: string;
  numerador: number;
  denominador: number | null;
  denominadorExplicito?: string;
  ventana: { tipo: string; desde: string; hasta: string };
  frescura: { corte: string; modo: string };
  propuesta: boolean;
  exclusiones: string;
  fuente: string;
  ambito: { organizationId: string };
  grano: string;
  nCelda: number;
  estado: string;
  predicado: string;
}

export interface IndicatorSnapshot {
  kind: string;
  propuesta: boolean;
  aviso: string;
  ventana: { tipo: string; desde: string; hasta: string };
  indicators: Indicator[];
}

export function getIndicatorSnapshot(): Promise<IndicatorSnapshot> {
  return apiClient.get<IndicatorSnapshot>("/indicators/snapshot");
}

const TITLES: Record<string, string> = {
  "M-03": "Necesidades registradas",
  "M-04": "Desafíos creados",
  "M-05": "Conversión necesidad → desafío (cohorte)",
  "M-06": "Días (mediana) hasta convertir",
  "M-08": "Disposiciones de IA (conteo, no tasa)",
};

export function indicatorTitle(id: string): string {
  return TITLES[id] ?? id;
}
