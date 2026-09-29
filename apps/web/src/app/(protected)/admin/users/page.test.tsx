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
  listPersonDirectory,
} from '@/services/platform';
import { listOrganizationDirectory } from '@/services/organizations';
import { esperaObligatorio, leyendaEn } from '@/__tests__/obligatorio';

vi.mock('@/services/platform', () => ({
  listPersonDirectory: vi.fn(),
  assignPersonToOrganization: vi.fn(),
  deactivatePerson: vi.fn(),
  reactivatePerson: vi.fn(),
}));
vi.mock('@/services/organizations', () => ({
  listOrganizationDirectory: vi.fn(),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { platformAdmin: true }, loading: false }),
}));

const directorio = vi.mocked(listPersonDirectory);
const asignar = vi.mocked(assignPersonToOrganization);
const orgs = vi.mocked(listOrganizationDirectory);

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
    { id: 'org-1', legalName: 'Universidad del Biobío' },
    { id: 'org-2', legalName: 'Agrícola Las Vegas Ltda.' },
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

  it('#230: cuatro membresías caben en una celda — dos pastillas y «+2 más», no cuatro líneas en tres columnas', async () => {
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
    expect(within(pastillas).getAllByRole('listitem')).toHaveLength(2);
    // Ni un <div> por membresía: era lo que hacía crecer la fila.
    expect(celda.querySelectorAll(':scope > div > div')).toHaveLength(1);
    const mas = within(celda).getByRole('button', { name: /\+2 más/ });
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
