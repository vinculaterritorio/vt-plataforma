/**
 * Personas — lo que esta pantalla tiene que dejar hacer, medido.
 *
 * Tres cosas, y ninguna es «renderiza sin explotar»:
 *
 *  1. El correo se ve. Con dos personas de nombre parecido, es lo único que
 *     las distingue; sin él, quien administra decide a ciegas.
 *  2. Quien entró sin organización lo dice con todas las letras y ofrece la
 *     salida. Antes la pantalla la veía y no había nada que hacer con ella.
 *  3. Asignar manda organización Y rol, y no reemplaza lo que ya había.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import PlatformUsersPage from './page';
import {
  assignPersonToOrganization,
  listOrganizations,
  listPersonDirectory,
} from '@/services/platform';
import { esperaObligatorio, leyendaEn } from '@/__tests__/obligatorio';

// #333: el catálogo de organizaciones del diálogo sale de la lista de
// PLATAFORMA (`GET /admin/organizations`), que trae el tipo de cada una; de él
// depende qué rol se ofrece. Antes salía del directorio general, sin tipo.
vi.mock('@/services/platform', () => ({
  listPersonDirectory: vi.fn(),
  listOrganizations: vi.fn(),
  assignPersonToOrganization: vi.fn(),
  deactivatePerson: vi.fn(),
  reactivatePerson: vi.fn(),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { platformAdmin: true }, loading: false }),
}));

const directorio = vi.mocked(listPersonDirectory);
const asignar = vi.mocked(assignPersonToOrganization);
const orgs = vi.mocked(listOrganizations);

const SIN_ORG = {
  personId: 'p-1',
  vtIdentityId: 'i-1',
  fullName: 'María González',
  deactivated: false,
  email: 'maria@ejemplo.cl',
  memberships: [],
};

const CON_ORG = {
  personId: 'p-2',
  vtIdentityId: 'i-2',
  fullName: 'Juan Pérez',
  deactivated: false,
  email: 'juan@empresa.cl',
  memberships: [
    {
      membershipId: 'm-1',
      organizationId: 'org-1',
      organizationName: 'Universidad del Biobío',
      organizationKind: 'universidad',
      role: 'gestor_institucional',
    },
  ],
};

beforeEach(() => {
  /* `showModal` y `close` no existen en jsdom; mismo apaño que
     AddMembershipModal.test.tsx, que es el otro consumidor de Dialog. */
  /* El apaño de jsdom pone además el atributo `open`: sin él, el contenido
     del <dialog> no entra en el árbol de accesibilidad y las consultas por
     rol no encuentran nada dentro. */
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  directorio.mockReset().mockResolvedValue([SIN_ORG, CON_ORG]);
  orgs.mockReset().mockResolvedValue([
    { organizationId: 'org-1', organizationName: 'Universidad del Biobío', kind: 'universidad' },
    { organizationId: 'org-2', organizationName: 'Agrícola Las Vegas Ltda.', kind: 'empresa' },
    { organizationId: 'org-3', organizationName: 'Secretaría Técnica Ñuble', kind: 'operador' },
  ]);
  asignar.mockReset().mockResolvedValue({
    membershipId: 'm-9',
    resultado: 'creada',
    personId: 'p-1',
    organizationId: 'org-2',
    organizationName: 'Agrícola Las Vegas Ltda.',
    organizationKind: 'empresa',
    role: 'representante_empresarial',
  });
});

describe('Personas (administración de plataforma)', () => {
  it('enseña el correo de cada persona, que es lo que las distingue', async () => {
    render(<PlatformUsersPage />);
    expect(await screen.findByText('maria@ejemplo.cl')).toBeDefined();
    expect(screen.getByText('juan@empresa.cl')).toBeDefined();
  });

  it('quien no tiene organización lo dice, y quien la tiene enseña cuál y de qué tipo', async () => {
    render(<PlatformUsersPage />);
    const sinOrg = await screen.findByTestId('persona-p-1');
    expect(within(sinOrg).getByText('Sin organización')).toBeDefined();
    expect(within(sinOrg).getByText(/Pendiente de asignación/)).toBeDefined();

    const conOrg = screen.getByTestId('persona-p-2');
    expect(within(conOrg).getByText('Universidad del Biobío')).toBeDefined();
    expect(within(conOrg).getByText('Gestor institucional')).toBeDefined();
  });

  it('busca por correo, no sólo por nombre', async () => {
    render(<PlatformUsersPage />);
    await screen.findByTestId('persona-p-1');

    fireEvent.change(screen.getByLabelText(/Buscar por nombre, correo u organización/i), {
      target: { value: 'juan@empresa' },
    });

    expect(screen.queryByTestId('persona-p-1')).toBeNull();
    expect(screen.getByTestId('persona-p-2')).toBeDefined();
  });

  it('asignar manda organización Y rol, y no deja asignar sin elegir los dos', async () => {
    render(<PlatformUsersPage />);
    const fila = await screen.findByTestId('persona-p-1');

    fireEvent.click(within(fila).getByRole('button', { name: /Asignar organización/i }));

    // Sin elegir nada, el botón está apagado y dice por qué.
    const confirmar = screen.getByRole('button', { name: 'Asignar' });
    expect((confirmar as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Elige organización y rol/i)).toBeDefined();

    fireEvent.change(screen.getByLabelText('Organización'), {
      target: { value: 'org-2' },
    });
    // Sólo con la organización sigue apagado: el rol no se pone por defecto.
    expect((screen.getByRole('button', { name: 'Asignar' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.change(screen.getByLabelText(/Rol con el que entra/i), {
      target: { value: 'representante_empresarial' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Asignar' }));

    await waitFor(() =>
      expect(asignar).toHaveBeenCalledWith('p-1', 'org-2', 'representante_empresarial'),
    );
    // Y vuelve a pedir la lista: la pantalla refleja el estado nuevo.
    await waitFor(() => expect(directorio).toHaveBeenCalledTimes(2));
  });

  it('#230: cuatro membresías caben en una celda — una pastilla y «+3 más», no cuatro líneas en tres columnas', async () => {
    const CUATRO = {
      ...CON_ORG,
      personId: 'p-4',
      fullName: 'Ana Rojas',
      email: 'ana@ejemplo.cl',
      memberships: [1, 2, 3, 4].map((i) => ({
        membershipId: `m-4${i}`,
        organizationId: `org-4${i}`,
        organizationName: `Organización ${i}`,
        organizationKind: 'empresa',
        role: 'representante_empresarial',
      })),
    };
    directorio.mockResolvedValue([CUATRO]);
    render(<PlatformUsersPage />);
    const fila = await screen.findByTestId('persona-p-4');

    // Organización, tipo y rol ya no son tres columnas apiladas.
    const cabeceras = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(cabeceras).toContain('Organizaciones y rol');
    expect(cabeceras).not.toContain('Tipo');
    expect(cabeceras).not.toContain('Rol');

    const celda = fila.querySelector('td[data-label="Organizaciones y rol"]') as HTMLElement;
    const pastillas = within(celda).getByRole('list', { name: 'Membresías de Ana Rojas' });
    expect(within(pastillas).getAllByRole('listitem')).toHaveLength(1);
    // Ni un <div> por membresía: era lo que hacía crecer la fila.
    expect(celda.querySelectorAll(':scope > div > div')).toHaveLength(1);
    const mas = within(celda).getByRole('button', { name: /\+3 más/ });
    expect(mas.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(mas);
    expect(mas.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(mas.getAttribute('aria-controls')!)!;
    expect(within(panel).getAllByRole('listitem')).toHaveLength(4);
  });

  it('#223: asignar marca organización y rol como obligatorios, con la leyenda', async () => {
    render(<PlatformUsersPage />);
    const fila = await screen.findByTestId('persona-p-1');
    fireEvent.click(within(fila).getByRole('button', { name: /Asignar organización/i }));
    esperaObligatorio(screen.getByLabelText('Organización'));
    esperaObligatorio(screen.getByLabelText(/Rol con el que entra/i));
    expect(leyendaEn(screen.getByRole('dialog'))).not.toBeNull();
  });

  it('a quien ya tiene organización se le ofrece AÑADIR, no cambiar', async () => {
    render(<PlatformUsersPage />);
    const fila = await screen.findByTestId('persona-p-2');
    expect(within(fila).getByRole('button', { name: /Añadir organización/i })).toBeDefined();
    expect(within(fila).queryByRole('button', { name: /Cambiar organización/i })).toBeNull();
  });

  /*
   * #310 — el catálogo de organizaciones es un dato de apoyo del diálogo. Caía
   * a `[]` si fallaba, y el diálogo decidía con `orgs.length === 0`: acertaba
   * con el fallo («no se pudo cargar») pero sin forma de reintentar, y decía lo
   * mismo —FALSO— de un catálogo que respondió vacío. Las dos caras, como en
   * `fallo-no-es-vacio.componentes.test.tsx`.
   */
  describe('#310 · el catálogo de organizaciones del diálogo', () => {
    const abrir = async () => {
      render(<PlatformUsersPage />);
      const fila = await screen.findByTestId('persona-p-1');
      fireEvent.click(within(fila).getByRole('button', { name: /Asignar organización/i }));
      return screen.getByRole('dialog');
    };

    it('si FALLA lo dice, no ofrece elegir y deja reintentar sin recargar la pantalla', async () => {
      orgs.mockRejectedValue(new Error('El servidor no responde.'));
      const dialogo = await abrir();
      // La pantalla no se cae: la tabla está y el diálogo abre.
      expect(within(dialogo).getByText(/No se pudo cargar el catálogo de organizaciones/)).toBeDefined();
      expect(within(dialogo).queryByLabelText('Organización')).toBeNull();
      // Sin selectores no se pide «elige organización y rol».
      expect(within(dialogo).queryByText(/Elige organización y rol/i)).toBeNull();
      expect((within(dialogo).getByRole('button', { name: 'Asignar' }) as HTMLButtonElement).disabled).toBe(true);

      orgs.mockResolvedValue([
        { organizationId: 'org-2', organizationName: 'Agrícola Las Vegas Ltda.', kind: 'empresa' },
      ]);
      fireEvent.click(within(dialogo).getByRole('button', { name: 'Reintentar' }));
      expect(await within(dialogo).findByLabelText('Organización')).toBeDefined();
      expect(within(dialogo).queryByText(/No se pudo cargar/)).toBeNull();
    });

    it('si responde VACÍO no habla de fallo: dice que no hay organizaciones', async () => {
      orgs.mockResolvedValue([]);
      const dialogo = await abrir();
      expect(within(dialogo).getByText(/Todavía no hay ninguna organización registrada/)).toBeDefined();
      expect(within(dialogo).queryByText(/No se pudo cargar/)).toBeNull();
      expect(within(dialogo).queryByRole('button', { name: 'Reintentar' })).toBeNull();
      expect(within(dialogo).queryByLabelText('Organización')).toBeNull();
    });
  });

  it('cuando la operación no cambió nada, lo dice en vez de fingir que sí', async () => {
    asignar.mockResolvedValue({
      membershipId: 'm-1',
      resultado: 'ya_existia',
      personId: 'p-2',
      organizationId: 'org-1',
      organizationName: 'Universidad del Biobío',
      organizationKind: 'universidad',
      role: 'gestor_institucional',
    });
    render(<PlatformUsersPage />);
    const fila = await screen.findByTestId('persona-p-2');
    fireEvent.click(within(fila).getByRole('button', { name: /Añadir organización/i }));
    fireEvent.change(screen.getByLabelText('Organización'), { target: { value: 'org-1' } });
    fireEvent.change(screen.getByLabelText(/Rol con el que entra/i), {
      target: { value: 'gestor_institucional' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Asignar' }));

    expect(await screen.findByText(/No se duplicó nada/i)).toBeDefined();
  });
});

/*
 * #333 (decisión interina I-4): el rol va atado al tipo de la organización. El
 * selector «Rol con el que entra» ofrecía los tres del catálogo fuera cual
 * fuera la organización elegida; por esta ruta acabó una persona de
 * representante empresarial en una universidad.
 */
describe('#333 · el rol que se ofrece es el del tipo de la organización elegida', () => {
  const opcionesDeRol = () =>
    [...(screen.getByLabelText(/Rol con el que entra/i) as HTMLSelectElement).options].map((o) => o.textContent);

  const abrirAsignacion = async () => {
    render(<PlatformUsersPage />);
    const fila = await screen.findByTestId('persona-p-1');
    fireEvent.click(within(fila).getByRole('button', { name: /Asignar organización/i }));
  };

  it('sin organización elegida no se ofrece ningún rol', async () => {
    await abrirAsignacion();
    expect(opcionesDeRol()).toEqual(['Elige primero la organización']);
  });

  it.each([
    ['org-1', 'Gestor institucional'],
    ['org-2', 'Representante empresarial'],
    ['org-3', 'Gestor regional'],
  ])('con %s elegida se ofrece sólo %s', async (org, rol) => {
    await abrirAsignacion();
    fireEvent.change(screen.getByLabelText('Organización'), { target: { value: org } });
    expect(opcionesDeRol()).toEqual(['Elige un rol', rol]);
  });

  it('al cambiar de organización, el rol elegido deja de valer y hay que volver a elegir', async () => {
    await abrirAsignacion();
    fireEvent.change(screen.getByLabelText('Organización'), { target: { value: 'org-2' } });
    fireEvent.change(screen.getByLabelText(/Rol con el que entra/i), {
      target: { value: 'representante_empresarial' },
    });
    expect((screen.getByRole('button', { name: 'Asignar' }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(screen.getByLabelText('Organización'), { target: { value: 'org-1' } });
    expect((screen.getByLabelText(/Rol con el que entra/i) as HTMLSelectElement).value).toBe('');
    expect((screen.getByRole('button', { name: 'Asignar' }) as HTMLButtonElement).disabled).toBe(true);
    expect(asignar).not.toHaveBeenCalled();
  });
});
