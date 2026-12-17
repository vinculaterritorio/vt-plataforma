/**
 * «Todavía no sé» y «falló» no son «no hay» — las PANTALLAS (#310).
 *
 * Seis pantallas pintaban a la vez «no se pudo cargar» y «no hay nada»: el
 * aviso de error iba ENCIMA de la lista, y la lista, vacía por el fallo, seguía
 * diciendo su texto de vacío (y a veces ofrecía «dar de alta la primera»).
 * Ahora es una rama única —cargando / fallo / vacío / datos— y esta tabla mide
 * que nunca salen dos a la vez.
 *
 * El panel de plataforma hacía lo mismo y no estaba en la lista: es la séptima.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import type { ReactElement } from 'react';

import * as organizations from '@/services/organizations';
import * as funding from '@/services/funding';
import * as units from '@/services/units';
import * as memberships from '@/services/memberships';
import * as platform from '@/services/platform';
import * as territorio from '@/services/territorio';
import * as capabilities from '@/services/capabilities';
import * as analytics from '@/services/analytics';

import OrganizationsDirectoryPage from '@/app/(protected)/organizations/page';
import FundingPage from '@/app/(protected)/funding/page';
import UnitsPage from '@/app/(protected)/units/page';
import IndicatorsPage from '@/app/(protected)/indicators/page';
import MembershipsPage from '@/app/(protected)/memberships/page';
import PlatformOrganizationsPage from '@/app/(protected)/admin/organizations/page';
import AdminOrganizationDetailPage from '@/app/(protected)/admin/organizations/[id]/page';
import AdminDashboardPage from '@/app/(protected)/admin/dashboard/page';
import NewCapabilityPage from '@/app/(protected)/capabilities/new/page';

expect.extend(toHaveNoViolations);

/* La MISMA sesión en cada render, como el `useState` del SessionContext real. */
const { SESION, TABLERO_ROL } = vi.hoisted(() => ({
  SESION: {
    session: {
      identityId: 'id-carla',
      displayName: 'Carla Muñoz',
      platformAdmin: true,
      activeContext: {
        membershipId: 'm-carla',
        organizationId: 'org-1',
        organizationName: 'Universidad del Biobío',
        role: 'gestor_regional',
      },
    },
    loading: false,
  },
  TABLERO_ROL: {
    kind: 'analitica_rol',
    rol: 'gestor_regional',
    aviso: 'Cifras de la organización seleccionada.',
    ventana: { tipo: 'meses', desde: '2026-01', hasta: '2026-12', meses: 12 },
    kpis: [],
    serie: [],
    embudo: [],
    tiempos: [],
    cuellosDeBotella: [],
    calor: [],
    rankingBrecha: [],
    calidad: [],
    alertas: [],
  },
}));
vi.mock('@/contexts/SessionContext', () => ({ useSession: () => SESION }));
vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => 'm-carla' }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'org-42' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
}));

vi.mock('@/services/organizations', async (o) => ({
  ...((await o()) as object),
  listarDirectorio: vi.fn(),
}));
vi.mock('@/services/funding', async (o) => ({
  ...((await o()) as object),
  listCalls: vi.fn(),
  listSources: vi.fn(),
  listInstruments: vi.fn(),
}));
vi.mock('@/services/units', async (o) => ({
  ...((await o()) as object),
  listUnits: vi.fn(),
}));
vi.mock('@/services/memberships', async (o) => ({
  ...((await o()) as object),
  listMemberships: vi.fn(),
  listSubstitutions: vi.fn().mockResolvedValue([]),
  listInvitations: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/services/audit', () => ({
  listarExportaciones: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/services/platform', async (o) => ({
  ...((await o()) as object),
  listOrganizations: vi.fn(),
  getMetrics: vi.fn(),
  listOrganizationsAudit: vi.fn(),
  listMembershipsAudit: vi.fn(),
  // #392: la ficha de administración la pide por la ruta de plataforma.
  getOrganizationAsAdmin: vi.fn(),
}));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(),
  getComunas: vi.fn(),
  getSectoresDelCanal: vi.fn(),
}));
vi.mock('@/services/analytics', () => ({
  obtenerAnaliticaTerritorio: vi.fn(),
  obtenerAnaliticaRol: vi.fn(),
  obtenerAnaliticaPracticas: vi.fn(),
}));
vi.mock('@/services/capabilities', async (o) => ({
  ...((await o()) as object),
  listTaxonomy: vi.fn(),
}));

// No son el sujeto: llaman al API por su cuenta y tienen su propia prueba.
vi.mock('@/components/IndicatorCatalog', () => ({ IndicatorCatalog: () => null }));
vi.mock('@/components/ImportarOrganizaciones', () => ({ ImportarOrganizaciones: () => null }));
vi.mock('@/components/charts/EChart', () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));

/** El error tal como lo entrega el cliente HTTP: ya redactado para la persona. */
const CAIDO = Object.assign(
  new Error('El servidor no pudo atender la solicitud en este momento. Espera un momento e inténtalo de nuevo.'),
  { status: 503 },
);
const NO_EXISTE = Object.assign(new Error('La organización no existe.'), { status: 404 });

const fichaDeOrganizacion = {
  id: 'org-42',
  legalName: 'Agrícola Las Vegas Ltda.',
  kind: 'empresa',
  abbreviation: null,
  region: null,
  email: null,
  comuna: null,
  comunaCut: null,
  website: null,
  description: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/** Todo responde bien y VACÍO. Cada caso rompe sólo lo que mide. */
beforeEach(() => {
  vi.mocked(organizations.listarDirectorio).mockReset().mockResolvedValue({ filas: [], total: 0 });
  vi.mocked(platform.getOrganizationAsAdmin)
    .mockReset()
    .mockResolvedValue(fichaDeOrganizacion as never);
  vi.mocked(funding.listCalls).mockReset().mockResolvedValue({ convocatorias: [], total: 0 });
  vi.mocked(funding.listSources).mockReset().mockResolvedValue([]);
  vi.mocked(funding.listInstruments).mockReset().mockResolvedValue([]);
  vi.mocked(units.listUnits).mockReset().mockResolvedValue([]);
  vi.mocked(memberships.listMemberships).mockReset().mockResolvedValue([]);
  vi.mocked(platform.listOrganizations).mockReset().mockResolvedValue([]);
  vi.mocked(platform.getMetrics).mockReset().mockResolvedValue({
    totalNeeds: 0,
    totalChallenges: 0,
    totalUsers: 0,
    totalOrganizations: 0,
  });
  vi.mocked(platform.listOrganizationsAudit).mockReset().mockResolvedValue({ data: [] } as never);
  vi.mocked(platform.listMembershipsAudit).mockReset().mockResolvedValue({ data: [] } as never);
  vi.mocked(territorio.getRegiones).mockReset().mockResolvedValue([]);
  vi.mocked(territorio.getComunas).mockReset().mockResolvedValue([]);
  vi.mocked(territorio.getSectoresDelCanal).mockReset().mockResolvedValue([]);
  vi.mocked(analytics.obtenerAnaliticaTerritorio).mockReset().mockResolvedValue({
    ...TABLERO_ROL,
    kind: 'analitica_territorio',
  } as never);
  vi.mocked(analytics.obtenerAnaliticaRol).mockReset().mockResolvedValue(TABLERO_ROL as never);
  vi.mocked(capabilities.listTaxonomy).mockReset().mockResolvedValue([]);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

interface Pantalla {
  nombre: string;
  monta: () => ReactElement;
  romper: () => void;
  recuperar: () => void;
  vacio: RegExp;
  fallo: RegExp;
}

const PANTALLAS: Pantalla[] = [
  {
    nombre: '/organizations',
    monta: () => <OrganizationsDirectoryPage />,
    romper: () => vi.mocked(organizations.listarDirectorio).mockRejectedValue(CAIDO),
    recuperar: () =>
      vi.mocked(organizations.listarDirectorio).mockResolvedValue({ filas: [], total: 0 }),
    vacio: /El directorio del ecosistema está vacío/,
    fallo: /No se pudo cargar el directorio de organizaciones/,
  },
  {
    nombre: '/funding',
    monta: () => <FundingPage />,
    romper: () => vi.mocked(funding.listCalls).mockRejectedValue(CAIDO),
    recuperar: () =>
      vi.mocked(funding.listCalls).mockResolvedValue({ convocatorias: [], total: 0 }),
    vacio: /No hay convocatorias que coincidan/,
    fallo: /No se pudo cargar el catálogo de convocatorias/,
  },
  {
    nombre: '/admin/organizations',
    monta: () => <PlatformOrganizationsPage />,
    romper: () => vi.mocked(platform.listOrganizations).mockRejectedValue(CAIDO),
    recuperar: () => vi.mocked(platform.listOrganizations).mockResolvedValue([]),
    vacio: /Ninguna organización dada de alta/,
    fallo: /No se pudieron cargar las organizaciones/,
  },
  {
    nombre: '/units',
    monta: () => <UnitsPage />,
    romper: () => vi.mocked(units.listUnits).mockRejectedValue(CAIDO),
    recuperar: () => vi.mocked(units.listUnits).mockResolvedValue([]),
    vacio: /todavía no tiene unidades/,
    fallo: /No se pudo cargar la estructura de la organización/,
  },
  {
    nombre: '/memberships',
    monta: () => <MembershipsPage />,
    romper: () => vi.mocked(memberships.listMemberships).mockRejectedValue(CAIDO),
    recuperar: () => vi.mocked(memberships.listMemberships).mockResolvedValue([]),
    vacio: /No hay membresías en Universidad del Biobío aún/,
    fallo: /No se pudieron cargar las membresías de Universidad del Biobío/,
  },
  {
    nombre: '/admin/dashboard',
    monta: () => <AdminDashboardPage />,
    romper: () => vi.mocked(platform.getMetrics).mockRejectedValue(CAIDO),
    recuperar: () =>
      vi.mocked(platform.getMetrics).mockResolvedValue({
        totalNeeds: 0,
        totalChallenges: 0,
        totalUsers: 0,
        totalOrganizations: 0,
      }),
    vacio: /No hay organizaciones registradas/,
    fallo: /No se pudieron cargar los datos del panel/,
  },
];

/** Espera a que no quede ningún estado de carga en pantalla. */
const cargado = () =>
  waitFor(() => {
    const enCarga = screen
      .queryAllByRole('status')
      .some((n) => /^Cargando/.test(n.textContent ?? ''));
    expect(enCarga, 'sigue cargando').toBe(false);
  });

describe.each(PANTALLAS)('$nombre — error O vacío, nunca los dos', (p) => {
  it('con la consulta FALLANDO dice que no se pudo cargar y no pinta el vacío', async () => {
    p.romper();
    const { container } = render(p.monta());
    await cargado();

    expect(await screen.findByText(p.fallo)).toBeDefined();
    expect(
      container.textContent ?? '',
      'pinta el error y el vacío a la vez',
    ).not.toMatch(p.vacio);
    expect(container.textContent ?? '').toContain('Espera un momento e inténtalo de nuevo');
    expect(container.textContent ?? '').not.toMatch(/VT_[A-Z_]+|\b503\b|Error:/);
  });

  it('con respuesta VACÍA pinta el vacío y no habla de fallo', async () => {
    const { container } = render(p.monta());
    await cargado();

    expect(await screen.findByText(p.vacio)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(p.fallo);
  });

  it('«Reintentar» vuelve a preguntar sin recargar la página', async () => {
    p.romper();
    render(p.monta());
    await screen.findByText(p.fallo);

    p.recuperar();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(p.vacio)).toBeDefined();
    expect(screen.queryByText(p.fallo)).toBeNull();
  });

  it('axe sin violaciones con el fallo a la vista', async () => {
    p.romper();
    const { container } = render(<main>{p.monta()}</main>);
    await screen.findByText(p.fallo);
    expect(await axe(container)).toHaveNoViolations();
  });
});

/**
 * `/indicators` ya no pinta snapshot ni EmptyState de «todavía no hay cifras»:
 * es PageHeader + TableroDeRol (ECharts vía `/analytics/rol`).
 */
describe('/indicators — tablero de rol, no snapshot', () => {
  const fallo = /No se pudo cargar el tablero de tu organización/;

  it('con la consulta FALLANDO dice que no se pudo cargar y no pinta PROPUESTA', async () => {
    vi.mocked(analytics.obtenerAnaliticaRol).mockRejectedValue(CAIDO);
    const { container } = render(<IndicatorsPage />);
    await cargado();
    expect(await screen.findByText(fallo)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/PROPUESTA|Todavía no hay cifras de operación/);
    expect(container.textContent ?? '').toContain('Espera un momento e inténtalo de nuevo');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeDefined();
  });

  it('con respuesta OK muestra el tablero y no habla de fallo', async () => {
    const { container } = render(<IndicatorsPage />);
    await cargado();
    expect(await screen.findByLabelText('Ventana')).toBeDefined();
    expect(container.textContent ?? '').toMatch(/Cifras de la organización seleccionada/);
    expect(container.textContent ?? '').not.toMatch(fallo);
    expect(container.textContent ?? '').not.toMatch(/PROPUESTA/);
  });

  it('axe sin violaciones con el fallo a la vista', async () => {
    vi.mocked(analytics.obtenerAnaliticaRol).mockRejectedValue(CAIDO);
    const { container } = render(
      <main>
        <IndicatorsPage />
      </main>,
    );
    await screen.findByText(fallo);
    expect(await axe(container)).toHaveNoViolations();
  });
});

/* ───────────────────────────────────────────────── los selectores opcionales */

describe('un selector opcional que no carga lo dice, no desaparece', () => {
  describe('/capabilities/new con rol de universidad (#330, B8)', () => {
    beforeEach(() => {
      const antRol = SESION.session.activeContext.role;
      const antTipo = (SESION.session.activeContext as any).organizationKind;
      SESION.session.activeContext.role = 'gestor_institucional';
      (SESION.session.activeContext as any).organizationKind = 'universidad';
      return () => {
        SESION.session.activeContext.role = antRol;
        (SESION.session.activeContext as any).organizationKind = antTipo;
      };
    });

    it('/capabilities/new: sin categorías, dice que el selector no está disponible', async () => {
      vi.mocked(capabilities.listTaxonomy).mockRejectedValue(CAIDO);
      render(<NewCapabilityPage />);
      expect(
        await screen.findByText(/el selector de categoría no está disponible ahora/),
      ).toBeDefined();
      // El formulario sigue sirviendo: la categoría es opcional.
      expect(screen.getByRole('button', { name: 'Registrar capacidad' })).toBeDefined();
    });

    it('/capabilities/new: con la taxonomía vacía no dice que falló', async () => {
      const { container } = render(<NewCapabilityPage />);
      await waitFor(() => expect(capabilities.listTaxonomy).toHaveBeenCalled());
      expect(container.textContent ?? '').not.toMatch(/no está disponible/);
    });
  });

  it('/admin/organizations: mientras carga el catálogo NO dice que falló', async () => {
    vi.mocked(territorio.getComunas).mockReturnValue(new Promise(() => {}));
    const { container } = render(<PlatformOrganizationsPage />);
    expect(await screen.findByText(/Cargando el catálogo de comunas/)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/No se pudo cargar el catálogo de comunas/);
  });

  it('/admin/organizations: si el catálogo de comunas falla lo dice y deja reintentar', async () => {
    vi.mocked(territorio.getComunas).mockRejectedValue(CAIDO);
    render(<PlatformOrganizationsPage />);
    expect(
      await screen.findByText(/el selector de comuna no está disponible ahora/),
    ).toBeDefined();

    vi.mocked(territorio.getComunas).mockResolvedValue([
      { cut: '16101', nombre: 'Chillán', region: '16' },
    ] as never);
    vi.mocked(territorio.getRegiones).mockResolvedValue([
      { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble' },
    ] as never);
    const nota = screen.getByText(/el selector de comuna no está disponible ahora/);
    fireEvent.click(
      nota.closest('[data-fallo-de-carga]')!.querySelector('button') as HTMLButtonElement,
    );
    expect(await screen.findByRole('combobox', { name: /Comuna/ })).toBeDefined();
  });
});

/* ─────────────────────────────────────────── la ficha de administración */

describe('/admin/organizations/[id] — «no existe» no es «no se pudo leer»', () => {
  it('un 500 NO se pinta como «Organización no encontrada»', async () => {
    vi.mocked(platform.getOrganizationAsAdmin).mockRejectedValue(CAIDO);
    const { container } = render(<AdminOrganizationDetailPage />);
    expect(await screen.findByText(/No se pudo cargar la ficha de esta organización/)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/no encontrada|no existe/i);
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeDefined();
  });

  it('un 404 sí: dice que no existe, y no ofrece reintentar', async () => {
    vi.mocked(platform.getOrganizationAsAdmin).mockRejectedValue(NO_EXISTE);
    const { container } = render(<AdminOrganizationDetailPage />);
    expect(await screen.findByRole('heading', { name: /Organización no encontrada/ })).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/No se pudo cargar la ficha/);
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });

  it('mientras carga lo dice en una región de estado', () => {
    vi.mocked(platform.getOrganizationAsAdmin).mockReturnValue(new Promise(() => {}));
    render(<AdminOrganizationDetailPage />);
    expect(screen.getByRole('status').textContent).toMatch(/Cargando organización/);
  });

  it('con la ficha, si el catálogo de comunas falla, lo dice junto al formulario', async () => {
    vi.mocked(territorio.getComunas).mockRejectedValue(CAIDO);
    render(<AdminOrganizationDetailPage />);
    expect(
      await screen.findByText(/No se pudo cargar el catálogo de comunas, así que ahora no se puede cambiar la ubicación/),
    ).toBeDefined();
    expect(screen.getByRole('heading', { name: /Agrícola Las Vegas/ })).toBeDefined();
  });
});

/* ──────────────────────────────────────────────── el panel de plataforma */

describe('/admin/dashboard — en español y diciendo lo que cuenta (#311)', () => {
  it('se llama «Panel de plataforma», como el menú que lleva a él', async () => {
    const { container } = render(<AdminDashboardPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Panel de plataforma' }),
    ).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/Admin Dashboard|Breadcrumb/);
  });

  it('la tarjeta dice «Personas con membresía», que es lo que cuenta el API', async () => {
    const { container } = render(<AdminDashboardPage />);
    expect(await screen.findByRole('heading', { name: 'Personas con membresía' })).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/Usuarios Activos/);
  });

  it('sin acceso dice de quién es la pantalla y qué hacer', () => {
    const anterior = SESION.session.platformAdmin;
    SESION.session.platformAdmin = false;
    try {
      const { container } = render(<AdminDashboardPage />);
      expect(
        screen.getByText(/Esta pantalla es de quien administra la plataforma/),
      ).toBeDefined();
      expect(container.textContent ?? '').not.toMatch(/No tienes acceso/);
    } finally {
      SESION.session.platformAdmin = anterior;
    }
  });
});
