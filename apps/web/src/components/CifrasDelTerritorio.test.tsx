/**
 * Tablero de cifras del territorio (ECharts + analytics).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { CifrasDelTerritorio } from './CifrasDelTerritorio';
import { obtenerAnaliticaTerritorio, type TableroTerritorio } from '@/services/analytics';

expect.extend(toHaveNoViolations);

vi.mock('@/services/analytics', () => ({ obtenerAnaliticaTerritorio: vi.fn() }));
const territorioMocks = vi.hoisted(() => ({
  getComunas: vi.fn(),
  getSectoresDelCanal: vi.fn(),
}));
vi.mock('@/services/territorio', () => territorioMocks);
vi.mock('./charts/EChart', () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));

let claveDeContexto = 'm-1';
vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => claveDeContexto }));

const pedir = vi.mocked(obtenerAnaliticaTerritorio);

const datos = (over: Partial<TableroTerritorio> = {}): TableroTerritorio => ({
  kind: 'analitica_territorio',
  aviso: 'Cifras agregadas del territorio para la toma de decisiones.',
  ventana: { tipo: 'meses', desde: '2026-01', hasta: '2026-12', meses: 12, zona: 'America/Santiago' },
  kpis: [
    { id: 'necesidades', nombre: 'Necesidades registradas', valor: 12, variacionPct: 10, unidad: 'necesidades' },
    { id: 'desafios', nombre: 'Desafíos creados', valor: 5, variacionPct: null, unidad: 'desafíos' },
  ],
  serie: [
    { periodo: '2026-09', necesidades: 4, desafios: 2 },
    { periodo: '2026-10', necesidades: 8, desafios: 3 },
  ],
  embudo: [
    { etapa: 'Necesidades', valor: 12 },
    { etapa: 'Convertidas a desafío', valor: 5 },
  ],
  tiempos: [
    {
      etapa: 'Necesidad → desafío',
      p50: 7,
      p75: 12,
      p90: 20,
      histograma: [
        { etiqueta: '0–5', cantidad: 2, desde: 0, hasta: 5 },
        { etiqueta: '5–10', cantidad: 3, desde: 5, hasta: 10 },
      ],
    },
  ],
  cuellosDeBotella: [{ etapa: 'Necesidad → desafío', p90: 20, superaHistorico: true }],
  calor: [{ comuna: 'Chillán', sector: 'agro', necesidades: 4, desafios: 1, capacidades: 2, brecha: 55 }],
  rankingBrecha: [{ comuna: 'Chillán', sector: 'agro', indice: 55 }],
  calidad: [{ indicador: 'Necesidades con comuna del catálogo', porcentaje: 80, incompletos: 2 }],
  alertas: [{ tipo: 'calidad', mensaje: 'Hay registros incompletos' }],
  priorizacion: [],
  ...over,
});

const error = (status: number, message: string, code?: string) =>
  Object.assign(new Error(message), { status, ...(code ? { code } : {}) });

beforeEach(() => {
  vi.clearAllMocks();
  claveDeContexto = 'm-1';
  pedir.mockResolvedValue(datos());
  territorioMocks.getComunas.mockResolvedValue([{ cut: '16101', nombre: 'Chillán', region: '16' }]);
  territorioMocks.getSectoresDelCanal.mockResolvedValue([{ code: 'agro', name: 'Agroindustria' }]);
});

describe('CifrasDelTerritorio', () => {
  it('muestra KPIs y secciones del tablero', async () => {
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText('Indicadores ejecutivos')).not.toBeNull();
    expect(screen.getByText('Necesidades registradas')).not.toBeNull();
    expect(screen.getByText('Embudo de vinculación')).not.toBeNull();
    expect(screen.getByLabelText('Serie temporal de necesidades y desafíos por mes')).not.toBeNull();
  });

  it('sin jerga P-03 / warehouse', async () => {
    render(<CifrasDelTerritorio />);
    await screen.findByText(/Cifras agregadas del territorio/);
    expect(screen.queryByText(/PROPUESTA/)).toBeNull();
    expect(screen.queryByText(/warehouse/i)).toBeNull();
  });

  it('403 con mensaje del servidor', async () => {
    pedir.mockRejectedValue(error(403, 'Sólo el gobierno regional observa.'));
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText('Vista del gobierno regional')).not.toBeNull();
    expect(screen.getByText(/gobierno regional observa/)).not.toBeNull();
  });

  it('401 pide iniciar sesión', async () => {
    pedir.mockRejectedValue(error(401, 'sin sesión'));
    render(<CifrasDelTerritorio />);
    expect(await screen.findByText('Inicia sesión')).not.toBeNull();
  });

  it('sin violaciones axe', async () => {
    const { container } = render(<CifrasDelTerritorio />);
    await waitFor(() => expect(screen.getByText('Indicadores ejecutivos')).not.toBeNull());
    expect(await axe(container)).toHaveNoViolations();
  });
});
