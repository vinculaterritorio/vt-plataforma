import { describe, expect, it } from 'vitest';
import { opcionEmbudo } from './opcionEmbudo';

describe('opcionEmbudo', () => {
  it('con más de 4 etapas usa barras horizontales ordenadas de arriba a abajo', () => {
    const opt = opcionEmbudo([
      { etapa: 'Necesidades', valor: 16 },
      { etapa: 'Estructuradas', valor: 0 },
      { etapa: 'Convertidas a desafío', valor: 4 },
      { etapa: 'Desafíos enviados', valor: 3 },
      { etapa: 'Admitidos', valor: 1 },
      { etapa: 'Invitaciones', valor: 0 },
      { etapa: 'Proyectos', valor: 2 },
      { etapa: 'Convenios', valor: 0 },
    ]);
    const series = opt.series as { type?: string; data?: number[] }[];
    const yAxis = opt.yAxis as { inverse?: boolean; data?: string[] };
    expect(series[0]?.type).toBe('bar');
    expect(yAxis.inverse).toBe(true);
    expect(yAxis.data?.[0]).toBe('Necesidades');
    expect(series[0]?.data?.[0]).toBe(16);
  });

  it('con 4 o menos etapas conserva funnel con etiquetas a la derecha', () => {
    const opt = opcionEmbudo([
      { etapa: 'Ofertas', valor: 1 },
      { etapa: 'Postulaciones', valor: 3 },
      { etapa: 'Asignaciones', valor: 1 },
      { etapa: 'Cerradas', valor: 0 },
    ]);
    const series = opt.series as {
      type?: string;
      sort?: string;
      label?: { position?: string };
    }[];
    expect(series[0]?.type).toBe('funnel');
    expect(series[0]?.sort).toBe('none');
    expect(series[0]?.label?.position).toBe('right');
  });
});
