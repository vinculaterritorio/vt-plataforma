/**
 * /admin/taxonomia — #423 (S-014).
 *
 * El API está simulado en la frontera del servicio. Se mide:
 *  · plataforma crea y mueve, y el árbol que se pinta es el que devolvió el servidor;
 *  · un traslado rechazado (ciclo) se lee en el aviso y el padre no cambia;
 *  · sin platformAdmin no hay formulario y no se pide el árbol;
 *  · el enlace del menú sólo está para la administración;
 *  · Tab llega a crear y a mover, y no hay fila de tabla con onclick.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);
import type { TaxonomyNode } from '@/services/capabilities';

const { ESTADO, servicio } = vi.hoisted(() => ({
  ESTADO: { session: null as unknown, loading: false },
  servicio: {
    listTaxonomy: vi.fn(),
    crearNodo: vi.fn(),
    moverNodo: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/taxonomia' }));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ESTADO,
}));
vi.mock('@/services/capabilities', async (original) => ({
  ...((await original()) as object),
  listTaxonomy: servicio.listTaxonomy,
  crearNodo: servicio.crearNodo,
  moverNodo: servicio.moverNodo,
}));

import TaxonomiaPage from './page';
import { SideNav } from '@/components/SideNav';

const ADMIN = {
  identityId: 'id-carla',
  displayName: 'Carla Muñoz',
  platformAdmin: true,
  activeContext: {
    membershipId: 'm-1',
    organizationId: 'org-1',
    organizationName: 'Universidad del Biobío',
    organizationKind: 'universidad',
    role: 'gestor_institucional',
  },
};

const SIN_PLATAFORMA = { ...ADMIN, platformAdmin: false };

const RAIZ: TaxonomyNode = {
  id: 'n-raiz',
  code: 'agricultura',
  label: 'Agricultura',
  parentId: null,
};

beforeEach(() => {
  ESTADO.session = ADMIN;
  ESTADO.loading = false;
  servicio.listTaxonomy.mockReset().mockResolvedValue([RAIZ]);
  servicio.crearNodo.mockReset();
  servicio.moverNodo.mockReset();
});

describe('/admin/taxonomia', () => {
  it('la administración crea una categoría y la ve en el árbol del servidor', async () => {
    const user = userEvent.setup();
    const hoja: TaxonomyNode = {
      id: 'n-hoja',
      code: 'frambuesa',
      label: 'Frambuesa',
      parentId: 'n-raiz',
    };
    servicio.crearNodo.mockImplementation(async () => {
      servicio.listTaxonomy.mockResolvedValue([RAIZ, hoja]);
      return hoja;
    });

    render(<TaxonomiaPage />);
    expect(await screen.findByText('Código agricultura')).toBeTruthy();

    await user.type(screen.getByLabelText('Código'), 'frambuesa');
    await user.type(screen.getByLabelText('Etiqueta'), 'Frambuesa');
    await user.selectOptions(screen.getByLabelText('Padre'), 'n-raiz');
    await user.click(screen.getByRole('button', { name: 'Crear categoría' }));

    await waitFor(() =>
      expect(servicio.crearNodo).toHaveBeenCalledWith({
        code: 'frambuesa',
        label: 'Frambuesa',
        parentId: 'n-raiz',
      }),
    );
    expect(await screen.findByText('Código frambuesa')).toBeTruthy();
    expect(screen.getByText('Cuelga de Agricultura')).toBeTruthy();
  });

  it('mueve un nodo al padre elegido', async () => {
    const user = userEvent.setup();
    const hoja: TaxonomyNode = {
      id: 'n-hoja',
      code: 'frambuesa',
      label: 'Frambuesa',
      parentId: null,
    };
    servicio.listTaxonomy.mockResolvedValue([RAIZ, hoja]);
    servicio.moverNodo.mockImplementation(async () => {
      const movida = { ...hoja, parentId: RAIZ.id };
      servicio.listTaxonomy.mockResolvedValue([RAIZ, movida]);
      return movida;
    });

    render(<TaxonomiaPage />);
    const fila = (await screen.findByText('Código frambuesa')).closest('li')!;
    await user.selectOptions(within(fila).getByLabelText('Mover Frambuesa bajo'), RAIZ.id);
    await user.click(within(fila).getByRole('button', { name: 'Mover Frambuesa' }));

    await waitFor(() => expect(servicio.moverNodo).toHaveBeenCalledWith(hoja.id, RAIZ.id));
    expect(await within(fila).findByText('Cuelga de Agricultura')).toBeTruthy();
  });

  it('un ciclo rechazado se lee y el padre que tenía no cambia', async () => {
    const user = userEvent.setup();
    const hoja: TaxonomyNode = {
      id: 'n-hoja',
      code: 'frambuesa',
      label: 'Frambuesa',
      parentId: RAIZ.id,
    };
    servicio.listTaxonomy.mockResolvedValue([RAIZ, hoja]);
    servicio.moverNodo.mockRejectedValue(
      new Error(
        'No se puede colgar una categoría de una de sus propias descendientes: dejaría un ciclo y el árbol no se podría recorrer.',
      ),
    );

    render(<TaxonomiaPage />);
    const fila = (await screen.findByText('Código agricultura')).closest('li')!;
    await user.selectOptions(within(fila).getByLabelText('Mover Agricultura bajo'), hoja.id);
    await user.click(within(fila).getByRole('button', { name: 'Mover Agricultura' }));

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toMatch(/ciclo/);
    expect(within(fila).getByText('Cuelga de la raíz')).toBeTruthy();
  });

  it('sin platformAdmin no hay formulario y no se pide el árbol', () => {
    ESTADO.session = SIN_PLATAFORMA;
    render(<TaxonomiaPage />);
    expect(screen.queryByRole('button', { name: 'Crear categoría' })).toBeNull();
    expect(screen.getByText(/No tienes permiso para editar la taxonomía/)).toBeTruthy();
    expect(servicio.listTaxonomy).not.toHaveBeenCalled();
  });

  it('Tab recorre crear y mover, y no hay una fila con onclick', async () => {
    const user = userEvent.setup();
    render(<TaxonomiaPage />);
    await screen.findByText('Código agricultura');

    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText('Código'));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText('Etiqueta'));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText('Padre'));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Crear categoría' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText('Mover Agricultura bajo'));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mover Agricultura' }));

    expect(document.querySelector('tr[onclick]')).toBeNull();
    expect(document.querySelector('[onclick]')).toBeNull();
  });

  it('axe sin violaciones con el árbol a la vista', async () => {
    const { container } = render(<TaxonomiaPage />);
    await screen.findByText('Código agricultura');
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('el enlace del menú', () => {
  it('la administración lo ve', () => {
    render(<SideNav />);
    expect(screen.getByRole('link', { name: 'Taxonomía' }).getAttribute('href')).toBe(
      '/admin/taxonomia',
    );
  });

  it.each([
    ['universidad', 'universidad', 'gestor_institucional'],
    ['empresa', 'empresa', 'representante_empresarial'],
    ['Secretaría Técnica', 'operador', 'gestor_regional'],
  ])('%s no lo ve', (_quien, kind, role) => {
    ESTADO.session = {
      ...SIN_PLATAFORMA,
      activeContext: {
        ...SIN_PLATAFORMA.activeContext,
        organizationKind: kind,
        role,
      },
    };
    render(<SideNav />);
    expect(screen.queryByRole('link', { name: 'Taxonomía' })).toBeNull();
  });
});
