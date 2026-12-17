/**
 * Opciones ECharts para un embudo de proceso.
 * Con más de 4 etapas (p. ej. vinculación operativa) usa barras horizontales
 * ordenadas de arriba hacia abajo: no se pisan ni forman reloj de arena.
 * Con 4 o menos conserva funnel con etiquetas a la derecha.
 */
import type { EChartsOption } from 'echarts';

export type EtapaEmbudo = { etapa: string; valor: number };

const UMBRAL_BARRAS = 4;

export function opcionEmbudo(etapas: EtapaEmbudo[]): EChartsOption {
  if (etapas.length > UMBRAL_BARRAS) {
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 8, right: 48, top: 8, bottom: 8, containLabel: true },
      xAxis: { type: 'value', min: 0, minInterval: 1 },
      yAxis: {
        type: 'category',
        data: etapas.map((e) => e.etapa),
        inverse: true,
        axisLabel: { interval: 0 },
      },
      series: [
        {
          type: 'bar',
          data: etapas.map((e) => e.valor),
          label: { show: true, position: 'right', formatter: '{c}' },
        },
      ],
    };
  }

  return {
    tooltip: { trigger: 'item' },
    series: [
      {
        type: 'funnel',
        sort: 'none',
        left: '6%',
        right: '38%',
        label: {
          show: true,
          position: 'right',
          formatter: '{b}: {c}',
        },
        labelLayout: { moveOverlap: 'shiftY' },
        labelLine: { show: true, length: 12 },
        data: etapas.map((e) => ({ name: e.etapa, value: e.valor })),
      },
    ],
  };
}
