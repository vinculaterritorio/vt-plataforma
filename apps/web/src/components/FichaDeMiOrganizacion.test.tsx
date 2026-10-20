/**
 * #391 (I-32, migración 0115): la comuna de una organización es de autoridad,
 * como la región. La ficha propia ya no la ofrece: la enseña, dice por qué no se
 * cambia ahí y enlaza al mantenedor de la plataforma. Y lo que guarda no lleva
 * `comunaCut`: el servidor rechaza la petición entera si llega.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { FichaDeMiOrganizacion } from './FichaDeMiOrganizacion';
import { actualizarMiOrganizacion, type OrganizationFicha } from '@/services/organizations';

expect.extend(toHaveNoViolations);

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/services/organizations', async (o) => ({
  ...((await o()) as object),
  actualizarMiOrganizacion: vi.fn(async () => ({ organizationId: 'org-1', organizationName: 'UnACh', kind: 'universidad' })),
}));

const ficha: OrganizationFicha = {
  id: 'org-1',
  legalName: 'Universidad Adventista de Chile',
  kind: 'universidad',
  abbreviation: 'UnACh',
  region: 'Ñuble',
  comuna: 'Chillán',
  comunaCut: '16101',
  email: null,
  website: null,
  description: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
  vi.mocked(actualizarMiOrganizacion).mockClear();
});

describe('#391 · FichaDeMiOrganizacion — la comuna no se edita aquí', () => {
  it('no ofrece ningún control para la comuna, y dice cuál es y quién la cambia', () => {
    render(<FichaDeMiOrganizacion ficha={ficha} alGuardar={() => {}} />);
    expect(screen.queryByLabelText(/comuna/i)).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('Chillán')).toBeDefined();
    expect(screen.getByText(/la cambia la\s+administración de la plataforma/)).toBeDefined();
    const enlace = screen.getByRole('link', { name: 'mantenedor de organizaciones' });
    expect(enlace.getAttribute('href')).toBe('/admin/organizations/org-1');
  });

  it('sin comuna declarada lo dice, en vez de dejar un hueco', () => {
    render(<FichaDeMiOrganizacion ficha={{ ...ficha, comuna: null, comunaCut: null }} alGuardar={() => {}} />);
    expect(screen.getByText(/Sin comuna declarada/)).toBeDefined();
  });

  it('guardar no manda comunaCut', async () => {
    render(<FichaDeMiOrganizacion ficha={ficha} alGuardar={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar ficha' }));
    expect(actualizarMiOrganizacion).toHaveBeenCalledTimes(1);
    const cambios = vi.mocked(actualizarMiOrganizacion).mock.calls[0]![0];
    expect(Object.keys(cambios).sort()).toEqual(['abbreviation', 'description', 'email', 'website']);
  });

  it('se recorre con el teclado hasta el enlace y el botón, y axe no ve violaciones', async () => {
    const { container } = render(<FichaDeMiOrganizacion ficha={ficha} alGuardar={() => {}} />);
    const usuario = userEvent.setup();
    for (let i = 0; i < 4; i++) await usuario.tab();
    await usuario.tab();
    expect(document.activeElement?.textContent).toBe('mantenedor de organizaciones');
    await usuario.tab();
    expect(document.activeElement?.textContent).toBe('Guardar ficha');
    expect(await axe(container)).toHaveNoViolations();
  });
});
