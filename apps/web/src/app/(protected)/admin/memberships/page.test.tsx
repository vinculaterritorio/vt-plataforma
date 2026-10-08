/**
 * `/admin/memberships` — foco, avisos, confirmación y textos (#255).
 *
 * Cada prueba fija un hallazgo que QA midió en el navegador en #252:
 *
 *  · tras revocar o reactivar, el foco caía a `BODY` y el aviso quedaba fuera
 *    de la vista (-1026 px a 1440 px de ancho);
 *  · tras un 500 el modal seguía abierto, con el error pintado detrás;
 *  · el éxito se anunciaba como `alert`;
 *  · el modal decía «no se puede deshacer» y «sólo otro administrador puede
 *    reactivar», y las dos cosas son falsas;
 *  · «Revocar» salía en la fila propia; la cabecera decía «Joined»;
 *  · las filas revocadas se atenuaban con `opacity` y fallaban contraste.
 *
 * jsdom no implementa `<dialog>`: el apaño de abajo pone `open` y lleva el foco
 * al primer botón, que es lo que hace el navegador con `showModal()`. Lo que
 * jsdom NO emula es devolver el foco al cerrar, y por eso sirve: si la página
 * no lo devuelve ella, aquí se queda donde estaba, igual que QA lo vio caer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import AdminMembershipsPage from './page';
import { escapeEnDialogo } from '@/__tests__/escape-en-dialogo';
import {
  listMemberships,
  reactivateMembership,
  revokeMembership,
  type AdminMembership,
} from '@/services/memberships';

expect.extend(toHaveNoViolations);

vi.mock('@/services/memberships', async (real) => ({
  ...(await real<Record<string, unknown>>()),
  listMemberships: vi.fn(),
  revokeMembership: vi.fn(),
  reactivateMembership: vi.fn(),
  searchPersons: vi.fn(),
  createMembership: vi.fn(),
}));

/* La MISMA sesión en cada render, como el `useState` del SessionContext real:
   un objeto nuevo por render dispararía el efecto de carga en bucle. */
const { SESION } = vi.hoisted(() => ({
  SESION: {
    session: {
      identityId: 'id-carla',
      displayName: 'Carla Muñoz',
      platformAdmin: true,
      activeContext: {
        membershipId: 'm-carla',
        organizationId: 'org-1',
        organizationName: 'Universidad del Biobío',
        role: 'gestor_institucional',
      },
    },
    loading: false,
  },
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => SESION,
}));

const listar = vi.mocked(listMemberships);
const revocar = vi.mocked(revokeMembership);
const reactivar = vi.mocked(reactivateMembership);

const fila = (
  membershipId: string,
  fullName: string,
  status: string,
  role = 'representante_empresarial',
): AdminMembership => ({
  membershipId,
  personId: `p-${membershipId}`,
  fullName,
  role,
  status,
  validFrom: '2026-09-01T10:00:00Z',
});

const CARLA = fila('m-carla', 'Carla Muñoz', 'active', 'gestor_institucional');
const JUAN = fila('m-juan', 'Juan Pérez', 'active');
const ANA = fila('m-ana', 'Ana Soto', 'revoked');

/** Lo que `apiClient` lanza ante un 500. */
const quinientos = () =>
  Object.assign(new Error('Error interno del servidor.'), {
    status: 500,
    code: 'VT_INTERNAL',
  });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
    this.querySelector<HTMLElement>('button')?.focus();
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  listar.mockReset().mockResolvedValue([CARLA, JUAN, ANA]);
  revocar.mockReset();
  reactivar.mockReset();
  SESION.session.platformAdmin = true;
  SESION.session.activeContext.role = 'gestor_institucional';
});

const avisos = () => screen.getByTestId('avisos-membresias');
/** El de confirmar revocación; en la página también vive el de alta. */
const dialogo = () =>
  [...document.querySelectorAll('dialog')].find((d) =>
    d.textContent?.includes('¿Revocar la membresía'),
  ) as HTMLDialogElement;

async function montar() {
  const user = userEvent.setup();
  const r = render(<AdminMembershipsPage />);
  await screen.findByText('Juan Pérez');
  return { user, ...r };
}

describe('/admin/memberships · revocar', () => {
  it('tras revocar, el foco va al aviso DESPUÉS de recargar la lista, y el aviso es status', async () => {
    revocar.mockResolvedValue({ ...JUAN, status: 'revoked' });
    const { user } = await montar();
    listar.mockResolvedValue([CARLA, { ...JUAN, status: 'revoked' }, ANA]);

    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    expect(dialogo().open).toBe(true);
    await user.click(within(dialogo()).getByRole('button', { name: 'Revocar membresía' }));

    // La lista se recargó: Juan ya tiene «Reactivar».
    await screen.findByRole('button', { name: 'Reactivar membresía de Juan Pérez' });
    await waitFor(() => expect(document.activeElement).toBe(avisos()));
    expect(document.activeElement).not.toBe(document.body);
    expect(dialogo().open).toBe(false);

    const estado = within(avisos()).getByRole('status');
    expect(estado.textContent).toMatch(/Juan Pérez revocada correctamente/);
    expect(within(avisos()).queryByRole('alert')).toBeNull();
  });

  it('un 500 cierra el modal, el error queda a la vista con el foco, y dice qué hacer', async () => {
    revocar.mockRejectedValue(quinientos());
    const { user } = await montar();

    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    await user.click(within(dialogo()).getByRole('button', { name: 'Revocar membresía' }));

    await waitFor(() => expect(dialogo().open).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(avisos()));
    const alerta = within(avisos()).getByRole('alert');
    expect(alerta.textContent).toMatch(/No se pudo revocar la membresía/);
    expect(alerta.textContent).toMatch(/Recarga la página/);
    // Ni el genérico del servidor, ni el título duplicado «Error Error…».
    expect(alerta.textContent).not.toMatch(/Error interno del servidor/);
    expect(alerta.textContent).not.toMatch(/Error\s*Error/);
  });

  it('cancelar devuelve el foco al botón que abrió el modal', async () => {
    const { user } = await montar();
    const disparador = screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' });

    await user.click(disparador);
    expect(dialogo().open).toBe(true);
    await user.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));

    expect(dialogo().open).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(disparador));
    expect(revocar).not.toHaveBeenCalled();
  });

  it('el modal no se contradice: la persona no puede deshacerlo y se dice quién sí puede reactivar', async () => {
    const { user } = await montar();
    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    const texto = dialogo().textContent ?? '';

    expect(texto).not.toMatch(/no se puede deshacer/i);
    expect(texto).not.toMatch(/solo otro administrador/i);
    expect(texto).toMatch(/no puede deshacerlo por su cuenta/);
    expect(texto).toMatch(/también tú/);
    // Botón de peligro, no primario: revocar es destructivo para la persona.
    const confirmar = within(dialogo()).getByRole('button', { name: 'Revocar membresía' });
    expect(confirmar.className).toMatch(/danger/);
  });
});

describe('/admin/memberships · reactivar', () => {
  it('tras reactivar, el foco va al aviso (el botón pulsado desaparece)', async () => {
    reactivar.mockResolvedValue({ ...ANA, status: 'active' });
    const { user } = await montar();
    listar.mockResolvedValue([CARLA, JUAN, { ...ANA, status: 'active' }]);

    await user.click(screen.getByRole('button', { name: 'Reactivar membresía de Ana Soto' }));

    await screen.findByRole('button', { name: 'Revocar membresía de Ana Soto' });
    await waitFor(() => expect(document.activeElement).toBe(avisos()));
    expect(within(avisos()).getByRole('status').textContent).toMatch(/Ana Soto reactivada/);
  });
});

describe('/admin/memberships · lo que la tabla promete', () => {
  it('la fila propia no ofrece «Revocar»: el API lo rechaza con 409', async () => {
    await montar();
    expect(
      screen.queryByRole('button', { name: 'Revocar membresía de Carla Muñoz' }),
    ).toBeNull();
    expect(screen.getByText('Tu membresía en este contexto')).toBeDefined();
  });

  it('las cabeceras están en castellano', async () => {
    await montar();
    const cabeceras = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(cabeceras).toEqual(['Nombre', 'Rol', 'Estado', 'Desde', 'Acciones']);
  });

  it('una fila revocada no se atenúa con opacidad: bajaba el contraste (axe, 10 nodos)', () => {
    const css = readFileSync(
      resolve(import.meta.dirname, '../../../../components/memberships/MembershipsTable.module.css'),
      'utf8',
    );
    expect(css).not.toMatch(/opacity\s*:/);
  });
});

describe('/admin/memberships · teclado y axe', () => {
  it('el orden de tabulación sigue el visual y se salta la fila propia', async () => {
    const { user } = await montar();
    const agregar = screen.getByRole('button', { name: 'Agregar membresía' });
    agregar.focus();

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('region', { name: 'Membresías' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Reactivar membresía de Ana Soto' }),
    );

    // Enter abre la confirmación; Escape la cierra y el foco vuelve.
    await user.tab({ shift: true });
    await user.keyboard('{Enter}');
    expect(dialogo().open).toBe(true);
    // jsdom no emite el `cancel` que sigue al Escape; ver escape-en-dialogo.ts.
    escapeEnDialogo(dialogo());
    await waitFor(() => expect(dialogo().open).toBe(false));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }),
      ),
    );
  });

  it('axe sin violaciones, con una fila revocada en la tabla', async () => {
    const { container } = await montar();
    expect(screen.getByText('Revocada')).toBeDefined();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('axe sin violaciones con un aviso de error a la vista', async () => {
    revocar.mockRejectedValue(quinientos());
    const { user, container } = await montar();
    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    await user.click(within(dialogo()).getByRole('button', { name: 'Revocar membresía' }));
    await within(avisos()).findByRole('alert');
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('/admin/memberships · un fallo de carga no es «no hay membresías» (#310)', () => {
  const VACIO = /No hay membresías en esta organización/;
  const FALLO = /No se pudieron cargar las membresías de Universidad del Biobío/;

  it('si la primera carga FALLA no pinta el vacío: dice que no se pudo cargar', async () => {
    listar.mockRejectedValue(quinientos());
    const { container } = render(<AdminMembershipsPage />);

    expect(await screen.findByText(FALLO)).toBeDefined();
    expect(container.textContent ?? '', 'pinta el error y el vacío a la vez').not.toMatch(VACIO);
    // Qué pasó, con las palabras del API; nunca su código.
    expect(container.textContent ?? '').toContain('Error interno del servidor.');
    expect(container.textContent ?? '').not.toMatch(/VT_INTERNAL|\b500\b/);
  });

  it('si responde vacía sí lo dice, y no habla de fallo', async () => {
    listar.mockResolvedValue([]);
    const { container } = render(<AdminMembershipsPage />);
    expect(await screen.findByText(VACIO)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(FALLO);
  });

  it('«Reintentar» vuelve a preguntar y pinta la tabla', async () => {
    listar.mockRejectedValueOnce(quinientos());
    render(<AdminMembershipsPage />);
    await screen.findByText(FALLO);

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Juan Pérez')).toBeDefined();
    expect(screen.queryByText(FALLO)).toBeNull();
  });

  it('axe sin violaciones con el fallo de carga a la vista', async () => {
    listar.mockRejectedValue(quinientos());
    const { container } = render(<AdminMembershipsPage />);
    await screen.findByText(FALLO);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('#345 · la tabla desborda en un contenedor con scroll con tabIndex=0 y role=region', async () => {
    listar.mockResolvedValue([CARLA, JUAN]);
    render(<AdminMembershipsPage />);
    const region = await screen.findByRole('region', { name: 'Membresías' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(within(region).getByRole('table')).toBeDefined();
  });
});

describe('/admin/memberships · sólo lectura sin platformAdmin (L-196)', () => {
  beforeEach(() => {
    SESION.session.platformAdmin = false;
    SESION.session.activeContext.role = 'gestor_institucional';
  });

  it('no ofrece agregar membresía ni acciones de mutación, y explica que la plataforma administra', async () => {
    listar.mockResolvedValue([CARLA, JUAN, ANA]);
    render(<AdminMembershipsPage />);
    await screen.findByText('Juan Pérez');

    expect(screen.queryByRole('button', { name: 'Agregar membresía' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Revocar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Reactivar/ })).toBeNull();
    expect(screen.getByText(/las administra la plataforma/i)).toBeDefined();
  });

  it('acceso denegado si no es platformAdmin y su rol no permite ver membresías', async () => {
    SESION.session.activeContext.role = 'representante_empresarial';
    render(<AdminMembershipsPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Acceso denegado' })).toBeDefined();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('y ese aviso separa VER de ADMINISTRAR: no dice que un gestor administra (#342)', async () => {
    /*
     * Decía «Ver o administrar membresías es de Gestor institucional o Gestor
     * regional o administración de la plataforma»: leído de corrido, que un
     * gestor administra. Desde L-196 las gestoras sólo las ven.
     */
    SESION.session.activeContext.role = 'representante_empresarial';
    render(<AdminMembershipsPage />);
    await screen.findByRole('heading', { level: 1, name: 'Acceso denegado' });
    const texto = document.body.textContent ?? '';
    expect(texto).toMatch(/Ver las membresías es de Gestor institucional o Gestor regional/);
    expect(texto).toMatch(/administrarlas, sólo de la administración de la plataforma/);
    expect(texto).not.toMatch(/Ver o administrar membresías es de/);
  });
});
