/**
 * #314 G4b (I-31, concilio del 15-10-2026) — corregir un instrumento de
 * financiamiento desde `/funding`.
 *
 * Hasta hoy `PATCH /funding/instruments/:id` no lo llamaba ninguna pantalla.
 * Aquí se fija: sólo quien mantiene el catálogo ve «Corregir»; el formulario va
 * en la fila, sin modal; dice quién ve el cambio; y envía la fecha en que se
 * volvió a mirar, que el API exige si cambian la dirección o el nombre.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);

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
  createInstrument: vi.fn(),
  createCall: vi.fn(),
  updateCall: vi.fn(),
  updateInstrument: vi.fn(),
}));
vi.mock('@/services/funding', async (original) => ({
  ...((await original()) as Record<string, unknown>),
  ...svc,
}));

import FundingPage from '@/app/(protected)/funding/page';

const INSTRUMENTO = {
  id: 'i-1',
  name: 'Capital Semilla',
  sourceId: 'f-1',
  sourceName: 'SERCOTEC',
  sourceKind: 'estado',
  description: 'Subsidio para iniciar un negocio.',
  officialUrl: 'https://www.sercotec.cl/capital-semilla',
  verifiedOn: '2026-09-04',
};

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

beforeEach(() => {
  for (const f of Object.values(svc)) f.mockReset();
  sesion.activeContext.role = 'gestor_regional';
  sesion.activeContext.organizationKind = 'operador';
  svc.listCalls.mockResolvedValue({ convocatorias: [], total: 0 });
  svc.listSources.mockResolvedValue([{ id: 'f-1', name: 'SERCOTEC', kind: 'estado', instrumentCount: 1 }]);
  svc.listInstruments.mockResolvedValue([INSTRUMENTO]);
  svc.updateInstrument.mockResolvedValue(INSTRUMENTO);
});

describe('#314 G4b · corregir un instrumento en /funding', () => {
  it('dice quién ve el cambio y que guardar no avisa a nadie', async () => {
    render(<FundingPage />);
    const fila = await screen.findByTestId('instrumento-i-1');
    expect(within(fila).getByText('Capital Semilla')).toBeTruthy();
    expect(
      screen.getByText(
        'Los cambios se ven en el catálogo de financiamiento de todo el ecosistema. Guardar no avisa a nadie.',
      ),
    ).toBeTruthy();
  });

  it('se abre en la fila, sin modal, con lo guardado y la fecha de hoy; envía la fecha', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: 'Corregir el instrumento Capital Semilla' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    const formulario = screen.getByRole('form', { name: 'Corregir el instrumento Capital Semilla' });
    expect((within(formulario).getByLabelText(/^Nombre del instrumento/) as HTMLInputElement).value).toBe('Capital Semilla');
    expect((within(formulario).getByLabelText(/^Página oficial del instrumento/) as HTMLInputElement).value).toBe(
      INSTRUMENTO.officialUrl,
    );
    expect((within(formulario).getByLabelText(/^Comprobado el/) as HTMLInputElement).value).toBe(hoy());

    const url = within(formulario).getByLabelText(/^Página oficial del instrumento/);
    await user.clear(url);
    await user.type(url, 'https://www.sercotec.cl/capital-semilla-2026');
    await user.click(within(formulario).getByRole('button', { name: 'Guardar instrumento' }));

    await waitFor(() => expect(svc.updateInstrument).toHaveBeenCalledTimes(1));
    expect(svc.updateInstrument).toHaveBeenCalledWith('i-1', {
      name: 'Capital Semilla',
      description: 'Subsidio para iniciar un negocio.',
      officialUrl: 'https://www.sercotec.cl/capital-semilla-2026',
      verifiedOn: hoy(),
    });
    expect(await screen.findByText(/Instrumento corregido/)).toBeTruthy();
  });

  it('si el API lo rechaza, el motivo se ve y el formulario sigue abierto', async () => {
    svc.updateInstrument.mockRejectedValueOnce(new Error('Cambiaste la dirección oficial: di la fecha.'));
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: 'Corregir el instrumento Capital Semilla' }));
    await user.click(screen.getByRole('button', { name: 'Guardar instrumento' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Cambiaste la dirección oficial');
    expect(screen.getByRole('form', { name: 'Corregir el instrumento Capital Semilla' })).toBeTruthy();
  });

  it('se opera con teclado: Tab llega a «Corregir», Enter abre y Tab recorre los campos en orden', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    const corregir = await screen.findByRole('button', { name: 'Corregir el instrumento Capital Semilla' });
    corregir.focus();
    await user.keyboard('{Enter}');
    const formulario = screen.getByRole('form', { name: 'Corregir el instrumento Capital Semilla' });
    within(formulario).getByLabelText(/^Nombre del instrumento/).focus();
    await user.tab();
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Descripción/));
    await user.tab();
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Página oficial del instrumento/));
    await user.tab();
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Comprobado el/));
  });

  it('sin violaciones de axe, cerrado y abierto', async () => {
    const user = userEvent.setup();
    const { container } = render(<FundingPage />);
    await screen.findByTestId('instrumento-i-1');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Corregir el instrumento Capital Semilla' }));
    expect(await axe(container)).toHaveNoViolations();
  });

  it('quien no mantiene el catálogo no ve «Corregir» ni la lista de instrumentos', async () => {
    sesion.activeContext.role = 'gestor_institucional';
    sesion.activeContext.organizationKind = 'universidad';
    render(<FundingPage />);
    await screen.findByText(/El catálogo lo mantiene la Secretaría Técnica regional\. Si falta/);
    expect(screen.queryByRole('button', { name: /Corregir el instrumento/ })).toBeNull();
    expect(screen.queryByTestId('instrumento-i-1')).toBeNull();
  });
});
