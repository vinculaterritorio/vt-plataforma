/**
 * El selector de contexto no confunde «todavía no lo sé» con «no tienes».
 *
 * Nace de #234: en la matriz de roles, con la máquina cargada, el diálogo le
 * dijo a María —tres membresías vigentes— «No tienes organizaciones asignadas»
 * durante más de cinco segundos, mientras `GET /contexts` seguía en vuelo. La
 * lista vacía de arranque se pintaba como si fuera la respuesta.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ContextSwitcher } from './ContextSwitcher';
import type { ContextOption } from '@/services/session';

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: { platformAdmin: false, activeContext: null },
    activateContext: vi.fn(),
    actAsOrganization: vi.fn(),
    loading: false,
  }),
}));

let resolver: (v: ContextOption[]) => void = () => {};
let rechazar: (e: Error) => void = () => {};

vi.mock('@/services/session', () => ({
  getContexts: vi.fn(
    () =>
      new Promise<ContextOption[]>((ok, ko) => {
        resolver = ok;
        rechazar = ko;
      }),
  ),
}));

vi.mock('@/services/platform', () => ({ listOrganizations: vi.fn(async () => []) }));

const VACIO = /No tienes organizaciones asignadas/;

beforeAll(() => {
  // jsdom no implementa el modal nativo; el componente sólo lo abre.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
});

beforeEach(() => {
  resolver = () => {};
  rechazar = () => {};
});

describe('ContextSwitcher · carga de contextos', () => {
  it('mientras la lista está en vuelo dice que carga, y NO que no tienes', () => {
    render(<ContextSwitcher onClose={() => {}} />);
    expect(screen.getByRole('status', { hidden: true }).textContent).toContain(
      'Cargando tus contextos…',
    );
    expect(screen.queryByText(VACIO)).toBeNull();
  });

  it('con los contextos llegados, los ofrece y ya no dice que carga', async () => {
    render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      resolver([
        {
          membershipId: 'm-1',
          organizationId: 'o-1',
          organizationName: 'Universidad Adventista de Chile',
          role: 'gestor_institucional',
        } as ContextOption,
      ]);
    });
    expect(
      screen.getByRole('button', {
        name: 'Universidad Adventista de Chile, Gestor institucional',
        hidden: true,
      }),
    ).toBeTruthy();
    expect(screen.queryByText('Cargando tus contextos…')).toBeNull();
    expect(screen.queryByText(VACIO)).toBeNull();
  });

  it('y sólo una respuesta vacía de verdad dice que no tienes', async () => {
    render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      resolver([]);
    });
    expect(screen.getByText(VACIO)).toBeTruthy();
    expect(screen.queryByText('Cargando tus contextos…')).toBeNull();
  });

  it('si la carga falla, dice el error y no «no tienes» ni «cargando»', async () => {
    render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      rechazar(new Error('No se pudieron cargar los contextos.'));
    });
    expect(screen.getByRole('alert', { hidden: true }).textContent).toContain(
      'No se pudieron cargar los contextos.',
    );
    expect(screen.queryByText(VACIO)).toBeNull();
    expect(screen.queryByText('Cargando tus contextos…')).toBeNull();
  });
});
