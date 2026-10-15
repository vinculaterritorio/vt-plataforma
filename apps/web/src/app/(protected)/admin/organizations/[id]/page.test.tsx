/**
 * #355, pieza (c) · La ficha de administración monta la sección de observación
 * del gobierno regional, fuera del formulario de la ficha, con el tipo que
 * dice la ficha y la organización de la RUTA.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import AdminOrganizationDetailPage from './page';
import { obtenerOrganizacion } from '@/services/organizations';
import { getRegionalObservation } from '@/services/platform';

expect.extend(toHaveNoViolations);

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'org-gore' }) }));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { platformAdmin: true, activeContext: null } }),
}));
vi.mock('@/services/organizations', () => ({ obtenerOrganizacion: vi.fn() }));
vi.mock('@/services/platform', () => ({
  updateOrganizationAdmin: vi.fn(),
  getRegionalObservation: vi.fn(),
  grantRegionalObservation: vi.fn(),
  revokeRegionalObservation: vi.fn(),
}));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => []),
  getComunas: vi.fn(async () => []),
}));

const FICHA = {
  organizationId: 'org-gore',
  organizationName: 'Gobierno Regional de Ñuble',
  legalName: 'Gobierno Regional de Ñuble',
  kind: 'estado',
  abbreviation: null,
  region: 'Ñuble',
  comuna: null,
  comunaCut: null,
  email: null,
  website: null,
  description: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
};

beforeEach(() => {
  vi.mocked(obtenerOrganizacion).mockReset().mockResolvedValue(FICHA as never);
  vi.mocked(getRegionalObservation).mockReset().mockResolvedValue({ current: null, declaredRegion: 'Ñuble' });
});

describe('#355 (c) · ficha de administración de una organización', () => {
  it('monta la sección, fuera del formulario, y lee el estado de la organización de la ruta', async () => {
    render(<AdminOrganizationDetailPage />);
    const seccion = await screen.findByRole('region', {
      name: 'Observa las necesidades convertidas de su región',
    });
    expect(seccion.closest('form')).toBeNull();
    // El botón sólo existe tras leer el estado: después de él, la llamada ya ocurrió
    // (los efectos pasivos pueden correr después de que la sección se pinte).
    const boton = await screen.findByRole('button', { name: 'Marcar como gobierno regional' });
    expect(getRegionalObservation).toHaveBeenCalledWith('org-gore');
    expect((boton as HTMLButtonElement).disabled).toBe(false);
    // Es un botón propio: no envía el formulario de la ficha.
    expect(boton.getAttribute('type')).toBe('button');
  });

  it('con una organización que no es del Estado, el botón llega deshabilitado', async () => {
    vi.mocked(obtenerOrganizacion).mockResolvedValue({ ...FICHA, kind: 'empresa' } as never);
    render(<AdminOrganizationDetailPage />);
    const boton = await screen.findByRole('button', { name: 'Marcar como gobierno regional' });
    expect((boton as HTMLButtonElement).disabled).toBe(true);
  });

  it('axe: la sección no añade violaciones', async () => {
    const { container } = render(<AdminOrganizationDetailPage />);
    await screen.findByRole('button', { name: 'Marcar como gobierno regional' });
    const seccion = screen.getByRole('region', { name: 'Observa las necesidades convertidas de su región' });
    expect(await axe(seccion)).toHaveNoViolations();
    expect(container).toBeTruthy();
  });
});
