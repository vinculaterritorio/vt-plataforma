/**
 * La bandeja de quien revisa la admisibilidad — migración 0081, decisión
 * del dueño, ratificada el 07-10-2026: enviar a revisión comparte el desafío con la
 * Secretaría Técnica.
 *
 * Lo que se mide: un pendiente que llegó de OTRA organización lo dice. Sin eso,
 * el desafío de una empresa aparece en la bandeja de la Secretaría Técnica como
 * si fuera suyo, y lo primero que hay que saber de algo por revisar es de quién
 * es.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { WorkQueue } from './WorkQueue';
import { getWorkQueue, type Bandeja, type Pendiente } from '@/services/bandeja';

expect.extend(toHaveNoViolations);

vi.mock('@/services/bandeja', async () => {
  const real = await vi.importActual<typeof import('@/services/bandeja')>('@/services/bandeja');
  return { ...real, getWorkQueue: vi.fn() };
});

const pendiente = (over: Partial<Pendiente> = {}): Pendiente => ({
  tipo: 'challenge',
  id: 'ch-1',
  titulo: 'Frío en poscosecha',
  estado: 'submitted',
  siguienteAccion:
    'Revisar la admisibilidad de este desafío, que presentó Agrícola Las Vegas Ltda.: declararlo admisible, pedir antecedentes o declararlo inadmisible.',
  plazo: null,
  urgencia: 'sin_plazo',
  ...over,
});

const bandeja = (items: Pendiente[]): Bandeja => ({
  items,
  resumen: { total: items.length, atrasados: 0, porVencer: 0 },
});

beforeEach(() => {
  vi.mocked(getWorkQueue).mockReset();
});

describe('bandeja · desafíos por revisar de otra organización (0081)', () => {
  it('el pendiente ajeno dice quién lo presenta y enlaza a su ficha', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([pendiente({ organizacion: 'Agrícola Las Vegas Ltda.' })]),
    );
    render(<WorkQueue />);
    const item = (await screen.findByRole('link', { name: 'Frío en poscosecha' })).closest('li')!;
    expect(within(item).getByText('Agrícola Las Vegas Ltda.').parentElement?.textContent).toBe(
      'Presentado por Agrícola Las Vegas Ltda.',
    );
    expect(within(item).getByRole('link').getAttribute('href')).toBe('/challenges/ch-1');
    expect(within(item).getByText(/Revisar la admisibilidad de este desafío/)).toBeDefined();
  });

  it('el otro lado: un pendiente propio no dice «Presentado por»', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([
        pendiente({ id: 'ch-2', titulo: 'Riego tecnificado', organizacion: null }),
        pendiente({ id: 'p-1', tipo: 'project', titulo: 'Proyecto de riego' }),
      ]),
    );
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Riego tecnificado' });
    expect(container.textContent).not.toContain('Presentado por');
  });

  it('pasa axe con un pendiente ajeno', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue(
      bandeja([pendiente({ organizacion: 'Agrícola Las Vegas Ltda.' })]),
    );
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Frío en poscosecha' });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('pluraliza correctamente el resumen y no usa «(s)» (#345)', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue({
      items: [
        pendiente({ id: 'ch-1' }),
        pendiente({ id: 'ch-2', titulo: 'Segundo desafío' }),
      ],
      resumen: { total: 2, atrasados: 1, porVencer: 0 },
    });
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Segundo desafío' });
    expect(container.textContent).toContain('2 pendientes · 1 atrasado · 0 por vencer');
    expect(container.textContent).not.toContain('pendiente(s)');
    expect(container.textContent).not.toContain('atrasado(s)');
  });

  it('singulariza correctamente cuando hay 1 pendiente y 0 atrasados', async () => {
    vi.mocked(getWorkQueue).mockResolvedValue({
      items: [pendiente({ id: 'ch-1' })],
      resumen: { total: 1, atrasados: 0, porVencer: 0 },
    });
    const { container } = render(<WorkQueue />);
    await screen.findByRole('link', { name: 'Frío en poscosecha' });
    expect(container.textContent).toContain('1 pendiente · 0 atrasados · 0 por vencer');
  });
});
