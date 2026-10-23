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
import { axe, toHaveNoViolations } from 'jest-axe';
import { ContextSwitcher } from './ContextSwitcher';
import type { ContextOption } from '@/services/session';

expect.extend(toHaveNoViolations);

const sesion = { platformAdmin: false, activeContext: null };

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: sesion,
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

const listOrganizations = vi.fn(async () => [
  { organizationId: 'o-9', organizationName: 'Agrícola Las Vegas Ltda.', kind: 'empresa' },
]);
vi.mock('@/services/platform', () => ({ listOrganizations: () => listOrganizations() }));

const VACIO = /No tienes organizaciones asignadas/;

beforeAll(() => {
  // jsdom no implementa el modal nativo; el componente sólo lo abre.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  // Desde #321 el selector CIERRA el modal al desmontarse, antes de devolver
  // el foco: mientras siga abierto, lo de fuera es inerte.
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
});

beforeEach(() => {
  sesion.platformAdmin = false;
  listOrganizations.mockClear();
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

  /*
   * L-196 (decisión del dueño, 07-10-2026): ningún rol de organización da
   * membresías; sólo la administración de la plataforma. Este texto mandaba a
   * pedírsela a «un gestor institucional» en «el mantenedor de su
   * organización», que ya no puede darla (#337, H10 del CONTRA).
   */
  it('a quien no tiene ninguna le dice quién da las membresías: la administración de la plataforma', async () => {
    render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      resolver([]);
    });
    const vacio = screen.getByText(VACIO);
    expect(vacio.textContent).toContain('la administración de la plataforma');
    expect(vacio.textContent, 'sigue mandando a pedírsela a un gestor').not.toMatch(/gestor/i);
    expect(vacio.textContent).not.toContain('mantenedor');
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

/*
 * `act-as` está cerrado en el API a propósito (VT-US-0017, decisión del
 * 05-09-2026) y responde siempre 403. El selector ofrecía un botón por
 * organización que no podía salir bien. Medido el 01-10-2026 en el stack local.
 */
describe('ContextSwitcher · administración de plataforma', () => {
  it('no ofrece «Actuar como administración» y dice cómo operar en una organización', async () => {
    sesion.platformAdmin = true;
    render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      resolver([]);
    });
    expect(screen.queryByText(/Actuar como administración/)).toBeNull();
    expect(
      screen.queryByRole('button', { name: /administración de plataforma/, hidden: true }),
    ).toBeNull();
    const enlace = screen.getByRole('link', { name: 'directorio de personas', hidden: true });
    expect(enlace.getAttribute('href')).toBe('/admin/users');
    // Ya no se pide la lista de organizaciones para pintar botones muertos.
    expect(listOrganizations).not.toHaveBeenCalled();
  });

  it('a quien no administra la plataforma no se le habla de administración', async () => {
    render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      resolver([]);
    });
    expect(screen.queryByRole('link', { name: 'directorio de personas', hidden: true })).toBeNull();
  });
});

describe('ContextSwitcher · el tipo junto al rol (#469)', () => {
  it('dos gestor_regional se distinguen por el tipo: operador y organización territorial', async () => {
    render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      resolver([
        {
          membershipId: 'm-st',
          organizationId: 'o-st',
          organizationName: 'Secretaría Técnica Ñuble',
          organizationKind: 'operador',
          role: 'gestor_regional',
        },
        {
          membershipId: 'm-ct',
          organizationId: 'o-ct',
          organizationName: 'Corporación Territorial de Chillán',
          organizationKind: 'territorial',
          role: 'gestor_regional',
        },
      ]);
    });
    expect(
      screen.getByRole('button', {
        name: 'Secretaría Técnica Ñuble, Gestor regional · Operador',
        hidden: true,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Corporación Territorial de Chillán, Gestor regional · Organización territorial',
        hidden: true,
      }),
    ).toBeTruthy();
    expect(screen.getByText('Gestor regional · Organización territorial')).toBeTruthy();
  });

  it('axe sin violaciones con el tipo junto al rol en cada opción (#469)', async () => {
    const { container } = render(<ContextSwitcher onClose={() => {}} />);
    await act(async () => {
      resolver([
        {
          membershipId: 'm-st',
          organizationId: 'o-st',
          organizationName: 'Secretaría Técnica Ñuble',
          organizationKind: 'operador',
          role: 'gestor_regional',
        } as ContextOption,
        {
          membershipId: 'm-ct',
          organizationId: 'o-ct',
          organizationName: 'Corporación Territorial de Chillán',
          organizationKind: 'territorial',
          role: 'gestor_regional',
        } as ContextOption,
      ]);
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});
