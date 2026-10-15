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
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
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

const CONVOCATORIA = {
  id: 'c-1',
  name: 'Capital Semilla 2026',
  instrumentId: 'i-1',
  instrumentName: 'Capital Semilla',
  sourceName: 'SERCOTEC',
  sourceKind: 'estado',
  opensOn: '2026-09-01',
  closesOn: '2026-12-15',
  amountMax: null,
  currency: 'CLP',
  officialUrl: 'https://www.sercotec.cl/capital-semilla/2026',
  verifiedOn: '2026-09-04',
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
  const NOMBRE = 'Corregir el instrumento Capital Semilla';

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

  it('se abre en la fila, sin modal, con lo guardado y SIN precargar la fecha (CONTRA O1); el foco va al primer campo', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: NOMBRE }));

    expect(screen.queryByRole('dialog')).toBeNull();
    const formulario = screen.getByRole('form', { name: NOMBRE });
    const nombre = within(formulario).getByLabelText(/^Nombre del instrumento/) as HTMLInputElement;
    expect(nombre.value).toBe('Capital Semilla');
    expect((within(formulario).getByLabelText(/^Página oficial del instrumento/) as HTMLInputElement).value).toBe(
      INSTRUMENTO.officialUrl,
    );
    const fecha = within(formulario).getByLabelText(/^Comprobado el/) as HTMLInputElement;
    expect(fecha.value).toBe('');
    expect(fecha.required).toBe(false);
    expect(document.activeElement).toBe(nombre);
  });

  it('corregir sólo la descripción guarda sin fecha y devuelve el foco a «Corregir»', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: NOMBRE }));
    const formulario = screen.getByRole('form', { name: NOMBRE });
    const desc = within(formulario).getByLabelText(/^Descripción/);
    await user.clear(desc);
    await user.type(desc, 'Otra descripción');
    await user.click(within(formulario).getByRole('button', { name: 'Guardar instrumento' }));

    await waitFor(() => expect(svc.updateInstrument).toHaveBeenCalledTimes(1));
    expect(svc.updateInstrument).toHaveBeenCalledWith('i-1', {
      name: 'Capital Semilla',
      description: 'Otra descripción',
      officialUrl: INSTRUMENTO.officialUrl,
    });
    expect(await screen.findByText(/Instrumento corregido/)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: NOMBRE })));
  });

  it('cambiar la página oficial sin fecha no viaja: dice qué hacer y el foco va a la alerta', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: NOMBRE }));
    const formulario = screen.getByRole('form', { name: NOMBRE });
    const url = within(formulario).getByLabelText(/^Página oficial del instrumento/);
    await user.clear(url);
    await user.type(url, 'https://www.sercotec.cl/capital-semilla-2026');
    expect((within(formulario).getByLabelText(/^Comprobado el/) as HTMLInputElement).required).toBe(true);
    // El campo obligatorio ya frena el clic; un envío que llegue por otro
    // camino también se frena, con la alerta.
    await user.click(within(formulario).getByRole('button', { name: 'Guardar instrumento' }));
    expect(svc.updateInstrument).not.toHaveBeenCalled();
    fireEvent.submit(formulario);

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('Comprobado el');
    expect(svc.updateInstrument).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(alerta));

    fireEvent.change(within(formulario).getByLabelText(/^Comprobado el/), { target: { value: '2026-10-01' } });
    await user.click(within(formulario).getByRole('button', { name: 'Guardar instrumento' }));
    await waitFor(() =>
      expect(svc.updateInstrument).toHaveBeenCalledWith('i-1', {
        name: 'Capital Semilla',
        description: 'Subsidio para iniciar un negocio.',
        officialUrl: 'https://www.sercotec.cl/capital-semilla-2026',
        verifiedOn: '2026-10-01',
      }),
    );
  });

  it('si el API lo rechaza, el motivo se ve, el foco va a la alerta y el formulario sigue abierto', async () => {
    svc.updateInstrument.mockRejectedValueOnce(new Error('La fecha es anterior a la última comprobación.'));
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: NOMBRE }));
    await user.click(screen.getByRole('button', { name: 'Guardar instrumento' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('anterior a la última comprobación');
    await waitFor(() => expect(document.activeElement).toBe(alerta));
    expect(screen.getByRole('form', { name: NOMBRE })).toBeTruthy();
  });

  it('con teclado: Enter abre con el foco en el nombre, Tab recorre en orden y Cancelar devuelve el foco', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    const corregir = await screen.findByRole('button', { name: NOMBRE });
    corregir.focus();
    await user.keyboard('{Enter}');
    const formulario = screen.getByRole('form', { name: NOMBRE });
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Nombre del instrumento/));
    await user.tab();
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Descripción/));
    await user.tab();
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Página oficial del instrumento/));
    await user.tab();
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Comprobado el/));
    await user.tab();
    expect(document.activeElement).toBe(within(formulario).getByRole('button', { name: 'Guardar instrumento' }));
    await user.tab();
    const cancelar = within(formulario).getByRole('button', { name: 'Cancelar' });
    expect(document.activeElement).toBe(cancelar);
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('form', { name: NOMBRE })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: NOMBRE })));
  });

  it('sin violaciones de axe, cerrado y abierto', async () => {
    const user = userEvent.setup();
    const { container } = render(<FundingPage />);
    await screen.findByTestId('instrumento-i-1');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: NOMBRE }));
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

describe('#314 CONTRA O1/O4 · corregir una convocatoria', () => {
  const NOMBRE = 'Corregir la convocatoria Capital Semilla 2026';

  beforeEach(() => {
    svc.listCalls.mockResolvedValue({ convocatorias: [CONVOCATORIA], total: 1 });
    svc.updateCall.mockResolvedValue(CONVOCATORIA);
  });

  it('no precarga la fecha; abrir lleva el foco al primer campo y Cancelar lo devuelve', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: NOMBRE }));
    const formulario = screen.getByRole('form', { name: NOMBRE });
    expect((within(formulario).getByLabelText(/^Comprobado el/) as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(within(formulario).getByLabelText(/^Abre el/));
    await user.click(within(formulario).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: NOMBRE })));
  });

  it('cambiar el cierre sin fecha no viaja; con fecha, sí, y el foco vuelve a «Corregir»', async () => {
    const user = userEvent.setup();
    render(<FundingPage />);
    await user.click(await screen.findByRole('button', { name: NOMBRE }));
    const formulario = screen.getByRole('form', { name: NOMBRE });
    fireEvent.change(within(formulario).getByLabelText(/^Cierra el/), { target: { value: '2026-11-30' } });
    expect((within(formulario).getByLabelText(/^Comprobado el/) as HTMLInputElement).required).toBe(true);
    fireEvent.submit(formulario);
    expect((await screen.findByRole('alert')).textContent).toContain('Comprobado el');
    expect(svc.updateCall).not.toHaveBeenCalled();

    fireEvent.change(within(formulario).getByLabelText(/^Comprobado el/), { target: { value: '2026-10-01' } });
    await user.click(within(formulario).getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(svc.updateCall).toHaveBeenCalledWith('c-1', {
        opensOn: '2026-09-01',
        closesOn: '2026-11-30',
        officialUrl: CONVOCATORIA.officialUrl,
        verifiedOn: '2026-10-01',
      }),
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: NOMBRE })));
  });
});
