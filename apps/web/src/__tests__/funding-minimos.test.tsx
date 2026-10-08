/**
 * #277 — el catálogo de financiamiento anuncia el mínimo del nombre que el API
 * impone (`exigirNombre` en funding.service.ts), igual que #274 hizo con los
 * títulos de conocimiento y formación.
 *
 * Hasta el 29-09-2026 los tres altas del catálogo —fuente, instrumento,
 * convocatoria— encendían «Añadir» desde el primer carácter; «AB» viajaba y
 * volvía en 400. Aquí se fija, por cada alta: botón apagado por debajo, nota que
 * dice el mínimo atada al campo y al botón, y el envío forzado que avisa sin
 * llamar al API.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { MIN_NOMBRE_FINANCIAMIENTO } from '@vt/contracts';

expect.extend(toHaveNoViolations);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/funding',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      platformAdmin: false,
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'Secretaría Técnica',
        organizationKind: 'operador',
        role: 'gestor_regional',
      },
    },
    loading: false,
  }),
}));

const svc = vi.hoisted(() => ({
  listCalls: vi.fn(),
  listSources: vi.fn(),
  listInstruments: vi.fn(),
  createSource: vi.fn(),
  createInstrument: vi.fn(),
  createCall: vi.fn(),
  updateCall: vi.fn(),
}));
vi.mock('@/services/funding', async (original) => ({
  ...((await original()) as Record<string, unknown>),
  ...svc,
}));

import FundingPage from '@/app/(protected)/funding/page';

beforeEach(() => {
  for (const f of Object.values(svc)) f.mockReset();
  svc.listCalls.mockResolvedValue({ convocatorias: [], total: 0 });
  svc.listSources.mockResolvedValue([
    { id: 'f-1', name: 'CORFO', kind: 'publica', instrumentCount: 1 },
  ]);
  svc.listInstruments.mockResolvedValue([
    { id: 'i-1', name: 'Capital Semilla', sourceId: 'f-1', sourceName: 'CORFO' },
  ]);
});

const corto = 'x'.repeat(MIN_NOMBRE_FINANCIAMIENTO - 1);
const justo = 'x'.repeat(MIN_NOMBRE_FINANCIAMIENTO);

const ALTAS = [
  {
    abrir: 'Añadir fuente',
    campo: /^Nombre de la fuente/,
    motivo: 'fuente-nombre-motivo',
    crear: svc.createSource,
    que: 'La fuente',
    preparar: () => {},
  },
  {
    abrir: 'Añadir instrumento',
    campo: /^Nombre del instrumento/,
    motivo: 'instrumento-nombre-motivo',
    crear: svc.createInstrument,
    que: 'El instrumento',
    preparar: () =>
      fireEvent.change(screen.getByLabelText(/^Fuente/), { target: { value: 'f-1' } }),
  },
  {
    abrir: 'Añadir convocatoria',
    campo: /^Nombre de la apertura/,
    motivo: 'convocatoria-nombre-motivo',
    crear: svc.createCall,
    que: 'La convocatoria',
    preparar: () =>
      fireEvent.change(screen.getByLabelText(/^Instrumento/), { target: { value: 'i-1' } }),
  },
] as const;

async function abrirAlta(boton: string) {
  const { container } = render(<FundingPage />);
  const abrir = await screen.findByRole('button', { name: boton });
  await waitFor(() => expect((abrir as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(abrir);
  return container;
}

describe('#277 — el mínimo del nombre en el catálogo es el del API', () => {
  for (const alta of ALTAS) {
    it(`${alta.abrir}: apagado por debajo, nota atada al campo y al botón; en el mínimo, sí`, async () => {
      await abrirAlta(alta.abrir);
      alta.preparar();
      const campo = screen.getByLabelText(alta.campo);
      const enviar = screen.getByRole('button', { name: alta.abrir }) as HTMLButtonElement;

      fireEvent.change(campo, { target: { value: corto } });
      expect(enviar.disabled).toBe(true);
      expect(campo.getAttribute('aria-describedby')).toBe(alta.motivo);
      expect(enviar.getAttribute('aria-describedby')).toBe(alta.motivo);
      expect(document.getElementById(alta.motivo)!.textContent).toContain(
        `al menos ${MIN_NOMBRE_FINANCIAMIENTO} caracteres`,
      );

      // Los espacios no cuentan: el API recorta antes de medir.
      fireEvent.change(campo, { target: { value: `  ${corto}  ` } });
      expect(enviar.disabled).toBe(true);

      fireEvent.change(campo, { target: { value: justo } });
      expect(enviar.disabled).toBe(false);
      expect(campo.getAttribute('aria-describedby')).toBeNull();
      expect(document.getElementById(alta.motivo)).toBeNull();
    });

    it(`${alta.abrir}: el envío forzado por debajo dice qué hacer y no viaja`, async () => {
      await abrirAlta(alta.abrir);
      alta.preparar();
      const campo = screen.getByLabelText(alta.campo);
      fireEvent.change(campo, { target: { value: corto } });
      fireEvent.submit(campo.closest('form')!);
      const aviso = await screen.findByRole('alert');
      // Reparo de QA (29-09): la alerta está arriba y el alta abajo; sin llevar
      // el foco a ella, el aviso quedaba fuera de la vista.
      await waitFor(() => expect(document.activeElement).toBe(aviso));
      expect(aviso.textContent).toContain(alta.que);
      expect(aviso.textContent).toContain(`al menos ${MIN_NOMBRE_FINANCIAMIENTO} caracteres`);
      expect(alta.crear).not.toHaveBeenCalled();
    });
  }

  it('pasa axe con el alta de fuente por debajo del mínimo', async () => {
    const pagina = await abrirAlta('Añadir fuente');
    const campo = screen.getByLabelText(/^Nombre de la fuente/);
    fireEvent.change(campo, { target: { value: corto } });
    // La PÁGINA entera. Hasta #279 se medía sólo el formulario: con el catálogo
    // vacío, el h3 de EmptyState colgaba directo del h1 de PageHeader.
    expect(await axe(pagina)).toHaveNoViolations();
  });
});
