/**
 * Cambiar de contexto por la barra, de punta a punta en el cliente (#321).
 *
 * Es el caso que puso en rojo `e2e/roles/gestor-institucional.spec.ts`: María
 * está en la Universidad Adventista viendo la necesidad en borrador «Pérdidas
 * post-cosecha en productores de frambuesa», abre el selector de la barra,
 * activa la Secretaría Técnica de Ñuble… y la necesidad de la universidad
 * seguía en pantalla. No era una fuga del servidor: la pantalla no volvía a
 * preguntar.
 *
 * Aquí NO se dobla la sesión: corren el `SessionProvider`, el `Shell`, la
 * barra y el `ContextSwitcher` de verdad. Lo único doblado es el cliente HTTP,
 * por un servidor de mentira que —como el de verdad— responde según el
 * contexto que tiene ACTIVO, no según lo que diga el navegador.
 *
 * `cambiar-contexto-revalida.test.tsx` mide lo mismo por cada pantalla del
 * árbol, con el API mudo. Esto mide lo que aquélla no puede: que el DATO de la
 * organización anterior desaparece, que la ficha de algo que ya no se puede
 * ver lo dice, y adónde va el foco.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

import { SessionProvider } from '@/contexts/SessionContext';
import { Shell } from '@/components/Shell';
import NeedsPage from '@/app/(protected)/needs/page';
import NeedDetailPage from '@/app/(protected)/needs/[id]/page';
import MembershipsPage from '@/app/(protected)/memberships/page';

const FRAMBUESA = 'Pérdidas post-cosecha en productores de frambuesa';
const NO_DISPONIBLE = 'La necesidad no existe o no está disponible para tu organización activa.';

const { servidor, PEDIDAS } = vi.hoisted(() => {
  const PEDIDAS: string[] = [];

  const CONTEXTOS = [
    {
      membershipId: 'm-unach-gestora',
      organizationId: 'org-unach',
      organizationName: 'Universidad Adventista de Chile',
      role: 'gestor_institucional',
    },
    {
      membershipId: 'm-unach-empresa',
      organizationId: 'org-unach',
      organizationName: 'Universidad Adventista de Chile',
      role: 'representante_empresarial',
    },
    {
      membershipId: 'm-secretaria',
      organizationId: 'org-secretaria',
      organizationName: 'Secretaría Técnica de Ñuble',
      role: 'gestor_regional',
    },
  ];

  const NECESIDAD = {
    id: 'n-1',
    title: 'Pérdidas post-cosecha en productores de frambuesa',
    description: 'Se pierde fruta entre la cosecha y el packing.',
    originalText: null,
    territory: null,
    status: 'draft',
    visibility: 'private',
    createdAt: '2026-09-20T12:00:00.000Z',
    updatedAt: '2026-09-21T12:00:00.000Z',
  };

  const servidor = {
    CONTEXTOS,
    /** La membresía activa EN EL SERVIDOR: de ella sale todo lo que responde. */
    activa: 'm-unach-gestora',
    sesion() {
      return {
        identityId: 'id-maria',
        displayName: 'María Fuentes',
        platformAdmin: false,
        availableContexts: CONTEXTOS.length,
        activeContext: CONTEXTOS.find((c) => c.membershipId === servidor.activa)!,
      };
    },
    /** Las necesidades son de la universidad: sólo se leen desde ella. */
    necesidades() {
      return servidor.activa.startsWith('m-unach') ? [NECESIDAD] : [];
    },
    async get(ruta: string): Promise<unknown> {
      PEDIDAS.push(`GET ${ruta}`);
      if (ruta === '/session') return servidor.sesion();
      if (ruta === '/contexts') return CONTEXTOS;
      if (ruta === '/needs/n-1') {
        const hay = servidor.necesidades()[0];
        // RLS: lo ajeno es un 404 indistinguible, con el texto del API.
        if (!hay) throw new Error('La necesidad no existe o no está disponible para tu organización activa.');
        return hay;
      }
      if (ruta.includes('/suggestions')) return { suggestions: [] };
      return [];
    },
    async getConTotal(ruta: string): Promise<{ datos: unknown; total: number | null }> {
      PEDIDAS.push(`GET ${ruta}`);
      if (ruta.startsWith('/needs?')) {
        const datos = servidor.necesidades();
        return { datos, total: datos.length };
      }
      return { datos: [], total: 0 };
    },
    async post(ruta: string, cuerpo?: { membershipId?: string }): Promise<unknown> {
      PEDIDAS.push(`POST ${ruta}`);
      if (ruta === '/contexts/actions/activate') {
        servidor.activa = cuerpo!.membershipId!;
        return servidor.sesion();
      }
      return {};
    },
  };
  return { servidor, PEDIDAS };
});

vi.mock('@/services/api', async (o) => ({
  ...((await o()) as object),
  apiClient: {
    get: (r: string) => servidor.get(r),
    getConTotal: (r: string) => servidor.getConTotal(r),
    post: (r: string, c?: { membershipId?: string }) => servidor.post(r, c),
    postForm: (r: string) => servidor.post(r),
    patch: (r: string) => servidor.post(r),
    put: (r: string) => servidor.post(r),
    delete: (r: string) => servidor.post(r),
  },
}));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'n-1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/needs',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  PEDIDAS.length = 0;
  servidor.activa = 'm-unach-gestora';
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

const monta = (pantalla: React.ReactElement) =>
  render(
    <SessionProvider>
      <Shell>{pantalla}</Shell>
    </SessionProvider>,
  );

const chip = () => screen.getByRole('button', { name: /Contexto activo/ });
const pedidasDe = (prefijo: string) => PEDIDAS.filter((p) => p.startsWith(prefijo));

/** Abre el selector desde el chip de la barra, con el foco donde lo deja un clic. */
async function activarPorLaBarra(opcion: RegExp) {
  chip().focus();
  fireEvent.click(chip());
  const dialogo = await waitFor(() => {
    const d = document.querySelector('dialog');
    expect(d?.open).toBe(true);
    return d as HTMLDialogElement;
  });
  fireEvent.click(await within(dialogo).findByRole('button', { name: opcion }));
  await waitFor(() => expect(document.querySelector('dialog')).toBeNull());
}

describe('#321 · María pasa de la universidad a la Secretaría Técnica por la barra', () => {
  it('/needs: sale un GET /needs NUEVO y la necesidad de la universidad deja de estar en pantalla', async () => {
    monta(<NeedsPage />);
    expect(await screen.findByText(FRAMBUESA)).toBeDefined();
    const barra = chip().closest('header')!;
    const principal = screen.getByRole('main');
    expect(pedidasDe('GET /needs?')).toHaveLength(1);

    PEDIDAS.length = 0;
    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);

    // El orden que QA mirará en el navegador: primero activar, luego pedir.
    await waitFor(() => expect(pedidasDe('GET /needs?')).toHaveLength(1));
    expect(PEDIDAS.indexOf('POST /contexts/actions/activate')).toBeGreaterThanOrEqual(0);
    expect(PEDIDAS.indexOf('POST /contexts/actions/activate')).toBeLessThan(
      PEDIDAS.findIndex((p) => p.startsWith('GET /needs?')),
    );

    await waitFor(() =>
      expect(
        screen.queryByText(FRAMBUESA),
        'la necesidad de la universidad sigue en pantalla con la Secretaría activa',
      ).toBeNull(),
    );
    // El marco es el mismo, y ya dice dónde está.
    expect(chip().closest('header')).toBe(barra);
    expect(screen.getByRole('main')).toBe(principal);
    expect(barra.textContent).toContain('Secretaría Técnica de Ñuble');
  });

  it('el foco vuelve al chip de la barra: no cae a <body> ni se queda en la pantalla desmontada', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);

    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);

    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(chip());
  });

  it('volver a la universidad vuelve a pedir y la necesidad reaparece: no se queda con el vacío de la Secretaría', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);
    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);
    await waitFor(() => expect(screen.queryByText(FRAMBUESA)).toBeNull());

    PEDIDAS.length = 0;
    await activarPorLaBarra(/Universidad Adventista de Chile, Gestor institucional/i);

    expect(await screen.findByText(FRAMBUESA)).toBeDefined();
    expect(pedidasDe('GET /needs?')).toHaveLength(1);
  });
});

describe('#321 · una ficha abierta de algo que el contexto nuevo no puede ver', () => {
  it('/needs/[id]: se vuelve a pedir, el contenido de la necesidad se va y se dice que no está disponible', async () => {
    monta(<NeedDetailPage />);
    expect((await screen.findAllByDisplayValue(FRAMBUESA)).length).toBeGreaterThan(0);

    PEDIDAS.length = 0;
    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);

    await waitFor(() => expect(pedidasDe('GET /needs/n-1')).not.toHaveLength(0));
    const alerta = await within(screen.getByRole('main')).findByRole('alert');
    // Lo que dice el API, en español llano; ni un código ni una traza.
    expect(alerta.textContent).toBe(NO_DISPONIBLE);
    expect(screen.queryAllByDisplayValue(FRAMBUESA), 'el título de la universidad sigue en un campo').toHaveLength(0);
    expect(screen.getByRole('main').textContent).not.toContain('frambuesa');
  });
});

describe('#321 · cambiar de contexto DESDE el contenido (`OtroContextoLoPermite`)', () => {
  it('/memberships: el botón pulsado desaparece con la pantalla y el foco va a <main>, no a <body>', async () => {
    // Representante empresarial no administra membresías; la gestora sí.
    servidor.activa = 'm-unach-empresa';
    monta(<MembershipsPage />);
    const ir = await screen.findByRole('button', {
      name: /Gestor institucional en Universidad Adventista de Chile/i,
    });
    ir.focus();
    expect(screen.getByRole('main').contains(document.activeElement)).toBe(true);

    fireEvent.click(ir);

    await waitFor(() => expect(ir.isConnected, 'la pantalla no se revalidó').toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('main')));
    expect(chip().textContent).toContain('Universidad Adventista de Chile');
  });
});
