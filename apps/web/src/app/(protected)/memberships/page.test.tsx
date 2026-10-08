/**
 * `/memberships` — confirmación, foco, título y fila propia (#255).
 *
 * Lo que QA midió en #252 y estas pruebas fijan:
 *
 *  · «Revocar» revocaba al primer clic, sin confirmación.
 *  · Tras reactivar la última fila el foco caía en «Sustituir a …», OTRA
 *    acción: un segundo Enter abría la sustitución. Y el aviso quedaba a
 *    -1026 px (1440 px de ancho) o -4048 px (390 px).
 *  · El título «Membresías activas» encabezaba también las revocadas.
 *  · «Revocar» salía en la fila propia, aunque la pantalla decía que no.
 *  · Un 500 pintaba «Error interno del servidor.» sin qué hacer.
 *
 * jsdom no implementa `<dialog>`: el apaño pone `open` y lleva el foco al
 * primer botón, como `showModal()`. No devuelve el foco al cerrar, y por eso
 * mide si lo devuelve la página.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import MembershipsPage from './page';
import { escapeEnDialogo } from '@/__tests__/escape-en-dialogo';
import {
  listInvitations,
  listMemberships,
  listSubstitutions,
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
  changeMembershipRole: vi.fn(),
  createMembership: vi.fn(),
  searchPersons: vi.fn(),
  listSubstitutions: vi.fn().mockResolvedValue([]),
  listInvitations: vi.fn().mockResolvedValue([]),
  inviteByEmail: vi.fn(),
  withdrawInvitation: vi.fn(),
}));
vi.mock('@/services/audit', () => ({
  listarExportaciones: vi.fn().mockResolvedValue([]),
}));

/* La MISMA sesión en cada render, como el `useState` del SessionContext real. */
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
        // #333: el tipo de la organización, como lo manda el servidor. `undefined`
        // en la prueba que simula un API anterior, que no lo manda.
        organizationKind: 'universidad' as string | undefined,
        // Regional y no institucional: así no se pinta el bloque de
        // exportación, que no es de esta issue y alarga el recorrido.
        role: 'gestor_regional',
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

const CARLA = fila('m-carla', 'Carla Muñoz', 'active', 'gestor_regional');
const JUAN = fila('m-juan', 'Juan Pérez', 'active');
const ANA = fila('m-ana', 'Ana Soto', 'revoked');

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
  SESION.session.activeContext.organizationKind = 'universidad';
  SESION.session.activeContext.role = 'gestor_regional';
});

const avisos = () => screen.getByTestId('avisos-membresias');
const confirmacion = () =>
  [...document.querySelectorAll('dialog')].find((d) =>
    d.textContent?.includes('¿Revocar la membresía'),
  ) as HTMLDialogElement;

async function montar() {
  const user = userEvent.setup();
  const r = render(<MembershipsPage />);
  await screen.findByText('Juan Pérez');
  return { user, ...r };
}

describe('/memberships · revocar pide confirmación', () => {
  it('el primer clic NO revoca: abre la confirmación', async () => {
    const { user } = await montar();
    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    expect(revocar).not.toHaveBeenCalled();
    expect(confirmacion().open).toBe(true);
    expect(confirmacion().textContent).toMatch(/no puede deshacerlo por su cuenta/);
    // Aquí sí hay «Sustituir», así que se sugiere.
    expect(confirmacion().textContent).toMatch(/usa «Sustituir»/);
  });

  it('confirmar revoca, cierra el modal y lleva el foco al aviso, que es status', async () => {
    revocar.mockResolvedValue({ ...JUAN, status: 'revoked' });
    const { user } = await montar();
    listar.mockResolvedValue([CARLA, { ...JUAN, status: 'revoked' }, ANA]);

    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Revocar membresía' }));

    await screen.findByRole('button', { name: 'Reactivar membresía de Juan Pérez' });
    await waitFor(() => expect(document.activeElement).toBe(avisos()));
    expect(revocar).toHaveBeenCalledWith('m-juan');
    expect(confirmacion().open).toBe(false);
    expect(within(avisos()).getByRole('status').textContent).toMatch(/Juan Pérez revocada/);
    expect(within(avisos()).queryByRole('alert')).toBeNull();
  });

  it('un 500 cierra el modal y el error, con qué hacer, recibe el foco', async () => {
    revocar.mockRejectedValue(quinientos());
    const { user } = await montar();

    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Revocar membresía' }));

    await waitFor(() => expect(confirmacion().open).toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(avisos()));
    const alerta = within(avisos()).getByRole('alert');
    expect(alerta.textContent).toMatch(/No se pudo revocar la membresía/);
    expect(alerta.textContent).toMatch(/Recarga la página/);
    expect(alerta.textContent).not.toMatch(/Error interno del servidor/);
  });

  it('cancelar devuelve el foco al «Revocar» que la abrió', async () => {
    const { user } = await montar();
    const disparador = screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' });
    await user.click(disparador);
    await user.click(within(confirmacion()).getByRole('button', { name: 'Cancelar' }));

    expect(confirmacion().open).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(disparador));
    expect(revocar).not.toHaveBeenCalled();
  });
});

describe('/memberships · reactivar', () => {
  it('tras reactivar la última fila, el foco va al aviso y NO a «Sustituir»', async () => {
    reactivar.mockResolvedValue({ ...ANA, status: 'active' });
    const { user } = await montar();
    listar.mockResolvedValue([CARLA, JUAN, { ...ANA, status: 'active' }]);

    await user.click(screen.getByRole('button', { name: 'Reactivar membresía de Ana Soto' }));

    await screen.findByRole('button', { name: 'Sustituir a Ana Soto' });
    await waitFor(() => expect(document.activeElement).toBe(avisos()));
    expect(document.activeElement).not.toBe(
      screen.getByRole('button', { name: 'Sustituir a Ana Soto' }),
    );
    expect(within(avisos()).getByRole('status').textContent).toMatch(/Ana Soto reactivada/);
  });
});

describe('/memberships · lo que la pantalla promete', () => {
  it('el título dice lo que lista: activas Y revocadas', async () => {
    await montar();
    expect(screen.queryByText('Membresías activas')).toBeNull();
    const titulo = screen.getByRole('heading', { level: 2, name: /Membresías de Universidad del Biobío/ });
    expect(screen.getByRole('table').getAttribute('aria-labelledby')).toBe(titulo.id);
    expect(screen.getByText(/Activas y revocadas/)).toBeDefined();
  });

  it('la fila propia no ofrece «Revocar» ni cambiar el rol', async () => {
    await montar();
    expect(
      screen.queryByRole('button', { name: 'Revocar membresía de Carla Muñoz' }),
    ).toBeNull();
    expect((document.getElementById('role-m-carla') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByText('Tu membresía en este contexto')).toBeDefined();
  });
});

describe('/memberships · teclado y axe', () => {
  it('recorrido por teclado de la tabla: orden visual, sin paradas en la fila propia salvo «Sustituir»', async () => {
    const { user } = await montar();
    screen.getByRole('button', { name: 'Abrir diálogo para otorgar membresía' }).focus();

    const paradas: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      paradas.push(el.getAttribute('aria-label') ?? el.textContent ?? el.tagName);
    }
    expect(paradas).toEqual([
      'Sustituir a Carla Muñoz',
      'Cambiar rol de Juan Pérez',
      'Sustituir a Juan Pérez',
      'Revocar membresía de Juan Pérez',
      'Cambiar rol de Ana Soto',
      'Reactivar membresía de Ana Soto',
    ]);

    // Enter en «Revocar» abre la confirmación; Escape la cierra y el foco vuelve.
    screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }).focus();
    await user.keyboard('{Enter}');
    expect(confirmacion().open).toBe(true);
    // jsdom no emite el `cancel` que sigue al Escape; ver escape-en-dialogo.ts.
    escapeEnDialogo(confirmacion());
    await waitFor(() => expect(confirmacion().open).toBe(false));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }),
      ),
    );
  });

  it('axe sin violaciones, con una fila revocada', async () => {
    const { container } = await montar();
    expect(screen.getByRole('button', { name: 'Reactivar membresía de Ana Soto' })).toBeDefined();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('axe sin violaciones con el error a la vista', async () => {
    revocar.mockRejectedValue(quinientos());
    const { user, container } = await montar();
    await user.click(screen.getByRole('button', { name: 'Revocar membresía de Juan Pérez' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Revocar membresía' }));
    await within(avisos()).findByRole('alert');
    expect(await axe(container)).toHaveNoViolations();
  });
});

/*
 * #333 (decisión interina I-4): los selectores de rol de esta pantalla ofrecían
 * los tres del catálogo en cualquier organización. El contexto de estas pruebas
 * es una universidad, donde el rol es gestor institucional; Juan y Ana tienen
 * `representante_empresarial`, o sea que son membresías anteriores a la regla.
 */
describe('/memberships · el rol que se ofrece es el del tipo de la organización (#333)', () => {
  const opcionesDe = (select: HTMLElement) =>
    [...(select as HTMLSelectElement).options].map((o) => o.textContent);

  it('invitar por correo: sólo el rol que corresponde', async () => {
    await montar();
    expect(opcionesDe(document.getElementById('rol-invitado')!)).toEqual(['Gestor institucional']);
  });

  it('cambiar el rol de una membresía anterior a la regla: se ve cuál tiene, dicho, y se ofrece el que corresponde', async () => {
    await montar();
    expect(opcionesDe(screen.getByLabelText('Cambiar rol de Juan Pérez'))).toEqual([
      'Representante empresarial (no corresponde a este tipo de organización)',
      'Gestor institucional',
    ]);
    // Y el valor mostrado es el que tiene: no se «corrige» sola en la pantalla.
    expect((screen.getByLabelText('Cambiar rol de Juan Pérez') as HTMLSelectElement).value).toBe(
      'representante_empresarial',
    );
  });

  it('si el API no manda el tipo (uno anterior a #333), no se ofrece ningún rol que dar', async () => {
    SESION.session.activeContext.organizationKind = undefined;
    await montar();
    expect(opcionesDe(document.getElementById('rol-invitado')!)).toEqual([]);
    // El selector vacío dice por qué, con el mensaje neutro (QA, 07-10-2026).
    expect(document.getElementById('rol-invitado-sin-tipo')?.textContent).toMatch(
      /No se pudo comprobar el tipo de organización\. Recarga la página\./,
    );
    // Las filas siguen mostrando el rol que tienen, SIN rotularlo: sin tipo no se
    // puede saber si corresponde, y decir que no era afirmar algo falso.
    expect(opcionesDe(screen.getByLabelText('Cambiar rol de Juan Pérez'))).toEqual([
      'Representante empresarial',
    ]);
    expect(document.body.textContent).not.toMatch(/no corresponde a este tipo de organización/);
  });
});

describe('/memberships · sólo lectura sin platformAdmin (L-196)', () => {
  beforeEach(() => {
    SESION.session.platformAdmin = false;
    SESION.session.activeContext.role = 'gestor_regional';
    SESION.session.activeContext.organizationKind = 'universidad';
  });

  it('no ofrece otorgar membresía, formulario de invitar ni acciones de fila, y muestra aviso de plataforma', async () => {
    listar.mockResolvedValue([CARLA, JUAN, ANA]);
    render(<MembershipsPage />);
    await screen.findByText('Juan Pérez');

    expect(screen.queryByRole('button', { name: /Otorgar membresía/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Invitar' })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Revocar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Reactivar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Sustituir/ })).toBeNull();
    expect(screen.queryByLabelText(/Cambiar rol/)).toBeNull();
    expect(screen.getByText(/Las membresías las administra la plataforma/)).toBeDefined();
  });

  it('no le pide al API lo que el API sólo sirve a quien administra, ni lo pinta como un fallo (#342)', async () => {
    /*
     * Las invitaciones pendientes y el historial de sustituciones exigen
     * `membership.manage`. A la gestora se le pedían igual: dos 403 por visita,
     * y la pantalla decía «No se pudieron consultar las invitaciones. Que no se
     * vean no significa que no haya ninguna», que es el texto de un fallo de
     * red. No falló nada: no le corresponde verlo.
     */
    const invitaciones = vi.mocked(listInvitations);
    const sustituciones = vi.mocked(listSubstitutions);
    invitaciones.mockClear().mockRejectedValue(Object.assign(new Error('No autorizado.'), { status: 403 }));
    sustituciones.mockClear().mockRejectedValue(Object.assign(new Error('No autorizado.'), { status: 403 }));
    try {
      listar.mockResolvedValue([CARLA, JUAN, ANA]);
      render(<MembershipsPage />);
      await screen.findByText('Juan Pérez');

      expect(invitaciones).not.toHaveBeenCalled();
      expect(sustituciones).not.toHaveBeenCalled();
      expect(screen.queryByText(/No se pudieron consultar las invitaciones/)).toBeNull();
      expect(screen.queryByText(/No se pudo consultar el historial de sustituciones/)).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Invitaciones por correo' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Sustituciones' })).toBeNull();
      // Lo que sí es suyo sigue: la lista y quién se llevó el catálogo.
      expect(screen.getByRole('heading', { name: 'Descargas del catálogo' })).toBeDefined();
    } finally {
      invitaciones.mockReset().mockResolvedValue([]);
      sustituciones.mockReset().mockResolvedValue([]);
    }
  });

  it('y quien administra SÍ los pide y los ve', async () => {
    SESION.session.platformAdmin = true;
    const invitaciones = vi.mocked(listInvitations);
    const sustituciones = vi.mocked(listSubstitutions);
    invitaciones.mockClear();
    sustituciones.mockClear();
    listar.mockResolvedValue([CARLA, JUAN, ANA]);
    render(<MembershipsPage />);
    await screen.findByText('Juan Pérez');
    expect(invitaciones).toHaveBeenCalled();
    expect(sustituciones).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Invitaciones por correo' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Sustituciones' })).toBeDefined();
  });

  it('acceso denegado si no es platformAdmin y su rol no permite ver membresías', async () => {
    SESION.session.activeContext.role = 'representante_empresarial';
    render(<MembershipsPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Membresías' })).toBeDefined();
    expect(screen.getByText(/no permite ver las membresías/)).toBeDefined();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
