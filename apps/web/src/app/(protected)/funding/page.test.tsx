/**
 * #427 — corregir una fuente desde `/funding`.
 *
 * El nombre que queda en la lista es el que devolvió el PATCH. Quien no
 * mantiene el catálogo no ve el control. Un 403 no se lee como «no hay fuentes».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';

const sesion = vi.hoisted(() => ({
  activeContext: {
    organizationId: 'org-1',
    organizationName: 'Secretaría Técnica',
    organizationKind: 'operador',
    role: 'gestor_regional',
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/funding',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { platformAdmin: false, ...sesion }, loading: false }),
}));

const svc = vi.hoisted(() => ({
  listCalls: vi.fn(),
  listSources: vi.fn(),
  listInstruments: vi.fn(),
  createSource: vi.fn(),
  updateSource: vi.fn(),
  createInstrument: vi.fn(),
  createCall: vi.fn(),
  updateCall: vi.fn(),
  updateInstrument: vi.fn(),
}));
vi.mock('@/services/funding', async (original) => ({
  ...((await original()) as Record<string, unknown>),
  ...svc,
}));

import FundingPage from './page';

const FUENTE = {
  id: 'f-1',
  name: 'SERCOTEC',
  kind: 'estado',
  officialUrl: 'https://www.sercotec.cl',
  verifiedOn: '2026-09-04',
  instrumentCount: 1,
};

beforeEach(() => {
  for (const f of Object.values(svc)) f.mockReset();
  sesion.activeContext.role = 'gestor_regional';
  sesion.activeContext.organizationKind = 'operador';
  svc.listCalls.mockResolvedValue({ convocatorias: [], total: 0 });
  svc.listSources.mockResolvedValue([FUENTE]);
  svc.listInstruments.mockResolvedValue([]);
});

describe('corregir una fuente (#427)', () => {
  it('guardar llama al PATCH y la lista muestra el nombre que devolvió el servidor', async () => {
    svc.updateSource.mockResolvedValue({ ...FUENTE, name: 'SERCOTEC Biobío' });
    render(<FundingPage />);

    const fila = await screen.findByTestId('fuente-f-1');
    fireEvent.click(within(fila).getByRole('button', { name: 'Corregir la fuente SERCOTEC' }));
    fireEvent.change(within(fila).getByLabelText('Nombre de la fuente'), {
      target: { value: 'SERCOTEC Biobío' },
    });
    fireEvent.change(within(fila).getByLabelText('Comprobado el'), {
      target: { value: '2026-10-22' },
    });
    fireEvent.click(within(fila).getByRole('button', { name: 'Guardar fuente' }));

    await waitFor(() =>
      expect(svc.updateSource).toHaveBeenCalledWith('f-1', {
        name: 'SERCOTEC Biobío',
        kind: 'estado',
        officialUrl: 'https://www.sercotec.cl',
        verifiedOn: '2026-10-22',
      }),
    );
    expect(await screen.findByText('SERCOTEC Biobío')).toBeDefined();
    expect(svc.listSources).toHaveBeenCalledTimes(1);
  });

  it('sin funding.manage no está el control', async () => {
    sesion.activeContext.role = 'representante_empresarial';
    sesion.activeContext.organizationKind = 'empresa';
    render(<FundingPage />);
    await screen.findByRole('heading', { name: 'Convocatorias' });
    expect(screen.queryByRole('button', { name: /Corregir la fuente/ })).toBeNull();
  });

  it('un 403 no se pinta como que no hay fuentes', async () => {
    svc.updateSource.mockRejectedValue(new Error('No tienes permiso para mantener el catálogo.'));
    render(<FundingPage />);
    const fila = await screen.findByTestId('fuente-f-1');
    fireEvent.click(within(fila).getByRole('button', { name: 'Corregir la fuente SERCOTEC' }));
    fireEvent.change(within(fila).getByLabelText('Nombre de la fuente'), {
      target: { value: 'Otra' },
    });
    fireEvent.change(within(fila).getByLabelText('Comprobado el'), {
      target: { value: '2026-10-22' },
    });
    fireEvent.click(within(fila).getByRole('button', { name: 'Guardar fuente' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'No tienes permiso para mantener el catálogo.',
    );
    expect(screen.getByText('SERCOTEC')).toBeDefined();
    expect(screen.queryByText(/no hay fuentes/i)).toBeNull();
  });
});
