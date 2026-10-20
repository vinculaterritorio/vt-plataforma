/**
 * Cambiar de contexto no vacía la barra ni desmonta la pantalla (#311).
 *
 * `useSession().loading` no significa «todavía no hay sesión»: cada mutación
 * que pasa por el SessionContext —activar un contexto, «actuar aquí»— lo vuelve
 * a poner en `true` CON LA SESIÓN YA PRESENTE. Hasta el 01-10-2026 la barra y
 * 22 pantallas hacían `if (loading) return <div>Cargando…</div>`, así que
 * cambiar de contexto:
 *
 *   · vaciaba la barra superior (chip, nombre y «Cerrar sesión» desaparecían);
 *   · DESMONTABA la pantalla entera, con lo que la persona tuviera a medio
 *     escribir, y la volvía a montar de cero.
 *
 * `SessionGuard` ya lo hacía bien (`loading && !session`). Esta tabla fija que
 * todas las demás hagan lo mismo, con el universo a la vista: son las 22
 * pantallas que leen `loading` de la sesión (23 desde #314 G4c, con
 * `/admin/indicadores`).
 *
 * El API no responde nunca en estas pruebas (promesas que no terminan): lo que
 * se mide es qué pinta la pantalla según la SESIÓN, no según sus datos.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import AdminDashboardPage from '@/app/(protected)/admin/dashboard/page';
import FirmaDeIndicadoresPage from '@/app/(protected)/admin/indicadores/page';
import AdminMembershipsPage from '@/app/(protected)/admin/memberships/page';
import PlatformOrganizationsPage from '@/app/(protected)/admin/organizations/page';
import PlatformAdminPage from '@/app/(protected)/admin/page';
import SeguridadPage from '@/app/(protected)/admin/seguridad/page';
import AdminUsersPage from '@/app/(protected)/admin/users/page';
import AgreementsPage from '@/app/(protected)/agreements/page';
import CapabilitiesPage from '@/app/(protected)/capabilities/page';
import NewCapabilityPage from '@/app/(protected)/capabilities/new/page';
import ChallengesPage from '@/app/(protected)/challenges/page';
import CuentaPage from '@/app/(protected)/cuenta/page';
import FundingPage from '@/app/(protected)/funding/page';
import IndicatorsPage from '@/app/(protected)/indicators/page';
import InternshipsPage from '@/app/(protected)/internships/page';
import KnowledgePage from '@/app/(protected)/knowledge/page';
import MembershipsPage from '@/app/(protected)/memberships/page';
import NewNeedPage from '@/app/(protected)/needs/new/page';
import NeedsPage from '@/app/(protected)/needs/page';
import NewProjectPage from '@/app/(protected)/projects/new/page';
import ProjectsPage from '@/app/(protected)/projects/page';
import RedPage from '@/app/(protected)/red/page';
import TrainingPage from '@/app/(protected)/training/page';
import { TopBar } from '@/components/TopBar';
import { SessionGuard } from '@/components/SessionGuard';

interface SesionDePrueba {
  identityId: string;
  displayName: string;
  platformAdmin: boolean;
  availableContexts: number;
  activeContext: {
    membershipId: string;
    organizationId: string;
    organizationName: string;
    role: string;
  };
}

const CARLA: SesionDePrueba = {
  identityId: 'id-carla',
  displayName: 'Carla Muñoz',
  platformAdmin: true,
  availableContexts: 2,
  activeContext: {
    membershipId: 'm-carla',
    organizationId: 'org-1',
    organizationName: 'Universidad del Biobío',
    role: 'gestor_institucional',
  },
};

/* El MISMO objeto en cada render; lo que cambia son sus dos campos. */
const { ESTADO } = vi.hoisted(() => ({
  ESTADO: {
    session: null as unknown,
    loading: false,
    error: null as Error | null,
    refreshSession: () => Promise.resolve(null),
    activateContext: () => Promise.resolve(),
    actAsOrganization: () => Promise.resolve(),
  },
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ESTADO,
  // CapabilitiesSearch lee la sesión sin exigirla (#344 punto 2): el doble la sirve igual.
  useOptionalSession: () => ESTADO,
}));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'x-1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/needs',
  useSearchParams: () => new URLSearchParams(),
}));

/** Una petición que no termina: la pantalla se queda en SU estado de carga. */
const { sinRespuesta } = vi.hoisted(() => ({
  sinRespuesta: () => new Promise<never>(() => {}),
}));
vi.mock('@/services/api', async (o) => ({
  ...((await o()) as object),
  apiClient: {
    get: sinRespuesta,
    getConTotal: sinRespuesta,
    post: sinRespuesta,
    postForm: sinRespuesta,
    patch: sinRespuesta,
    put: sinRespuesta,
    delete: sinRespuesta,
  },
}));

const PANTALLAS: Array<{ ruta: string; monta: () => ReactElement }> = [
  { ruta: '/admin/dashboard', monta: () => <AdminDashboardPage /> },
  { ruta: '/admin/indicadores', monta: () => <FirmaDeIndicadoresPage /> },
  { ruta: '/admin/memberships', monta: () => <AdminMembershipsPage /> },
  { ruta: '/admin/organizations', monta: () => <PlatformOrganizationsPage /> },
  { ruta: '/admin', monta: () => <PlatformAdminPage /> },
  { ruta: '/admin/seguridad', monta: () => <SeguridadPage /> },
  { ruta: '/admin/users', monta: () => <AdminUsersPage /> },
  { ruta: '/agreements', monta: () => <AgreementsPage /> },
  { ruta: '/capabilities', monta: () => <CapabilitiesPage /> },
  { ruta: '/capabilities/new', monta: () => <NewCapabilityPage /> },
  { ruta: '/challenges', monta: () => <ChallengesPage /> },
  { ruta: '/cuenta', monta: () => <CuentaPage /> },
  { ruta: '/funding', monta: () => <FundingPage /> },
  { ruta: '/indicators', monta: () => <IndicatorsPage /> },
  { ruta: '/internships', monta: () => <InternshipsPage /> },
  { ruta: '/knowledge', monta: () => <KnowledgePage /> },
  { ruta: '/memberships', monta: () => <MembershipsPage /> },
  { ruta: '/needs/new', monta: () => <NewNeedPage /> },
  { ruta: '/needs', monta: () => <NeedsPage /> },
  { ruta: '/projects/new', monta: () => <NewProjectPage /> },
  { ruta: '/projects', monta: () => <ProjectsPage /> },
  { ruta: '/red', monta: () => <RedPage /> },
  { ruta: '/training', monta: () => <TrainingPage /> },
];

const fetchOriginal = globalThis.fetch;

beforeEach(() => {
  ESTADO.session = CARLA;
  ESTADO.loading = false;
  // Lo que no pase por `apiClient` tampoco responde.
  globalThis.fetch = vi.fn(sinRespuesta) as unknown as typeof fetch;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

it('el universo: son las 23 pantallas que leen `loading` de la sesión', () => {
  expect(PANTALLAS).toHaveLength(23);
});

describe.each(PANTALLAS)('$ruta', ({ monta }) => {
  it('con la sesión ya presente, `loading` no desmonta la pantalla', () => {
    const { rerender } = render(monta());
    // El título de la pantalla: un nodo concreto, no «algún» encabezado.
    const titulo = screen.getAllByRole('heading')[0]!;
    expect(titulo.isConnected).toBe(true);

    // Empieza el cambio de contexto: `loading` pasa a true, la sesión sigue.
    ESTADO.loading = true;
    rerender(monta());

    expect(
      titulo.isConnected,
      'la pantalla se desmontó al cambiar de contexto: se pierde lo que estuviera a medio escribir',
    ).toBe(true);
    expect(screen.getAllByRole('heading')[0]).toBe(titulo);
  });

  it('sin sesión todavía (primera carga) dice que está cargando, en una región de estado', () => {
    ESTADO.session = null;
    ESTADO.loading = true;
    render(monta());

    const estado = screen.getByRole('status');
    expect(estado.textContent).toMatch(/^Cargando/);
    expect(screen.queryAllByRole('heading')).toHaveLength(0);
  });
});

describe('TopBar', () => {
  const chip = () => screen.queryByRole('button', { name: /Contexto activo/ });

  it('con la sesión ya presente, `loading` no vacía la barra', () => {
    const { rerender } = render(<TopBar />);
    const antes = chip();
    expect(antes).not.toBeNull();
    const salir = screen.getAllByRole('button', { name: /Cerrar sesión/ })[0]!;

    ESTADO.loading = true;
    rerender(<TopBar />);

    expect(antes!.isConnected, 'el chip de contexto desapareció al cambiar de contexto').toBe(true);
    expect(salir.isConnected, '«Cerrar sesión» desapareció al cambiar de contexto').toBe(true);
    expect(screen.getByText('Universidad del Biobío')).toBeDefined();
  });

  it('sin sesión pinta sólo la marca: no inventa un contexto', () => {
    ESTADO.session = null;
    ESTADO.loading = true;
    render(<TopBar />);
    expect(screen.getByRole('banner')).toBeDefined();
    expect(chip()).toBeNull();
    expect(screen.queryByRole('button', { name: /Cerrar sesión/ })).toBeNull();
  });
});

describe('SessionGuard', () => {
  it('en la primera carga pinta el MARCO —barra y contenido—, no un texto suelto', () => {
    ESTADO.session = null;
    ESTADO.loading = true;
    render(
      <SessionGuard>
        <p>contenido protegido</p>
      </SessionGuard>,
    );
    expect(screen.getByRole('banner')).toBeDefined();
    const principal = screen.getByRole('main');
    expect(principal.querySelector('[role="status"]')?.textContent).toMatch(/Cargando tu sesión/);
    expect(screen.queryByText('contenido protegido')).toBeNull();
  });

  it('con la sesión ya presente, `loading` no tapa a los hijos', () => {
    const { rerender } = render(
      <SessionGuard>
        <p>contenido protegido</p>
      </SessionGuard>,
    );
    const hijo = screen.getByText('contenido protegido');
    ESTADO.loading = true;
    rerender(
      <SessionGuard>
        <p>contenido protegido</p>
      </SessionGuard>,
    );
    expect(hijo.isConnected).toBe(true);
    expect(screen.queryByText(/Cargando tu sesión/)).toBeNull();
  });
});
