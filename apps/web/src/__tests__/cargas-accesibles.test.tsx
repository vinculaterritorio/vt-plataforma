/**
 * #311 — los estados de carga que quedaban mudos, uno por fila.
 *
 * `cargas-por-cargando.test.ts` lee las fuentes y exige que el texto de espera
 * vaya dentro de `<Cargando>`. Esto mide lo mismo por el otro lado, MONTANDO:
 * con la consulta todavía en vuelo, la pantalla tiene una región de estado
 * (`role="status"`) con texto visible, no afirma nada que aún no sabe, y axe
 * no encuentra nada.
 *
 * Son las cargas que el 02-10-2026 no pasaban por `Cargando` y que ninguna
 * tabla nombraba. `IndicatorCatalog` está en `fallo-no-es-vacio.componentes`
 * (carga, fallo, vacío y «Reintentar») y `/admin/users` en su propia prueba.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import type { ReactElement } from 'react';

import * as ai from '@/services/ai';
import * as network from '@/services/network';
import * as territorio from '@/services/territorio';
import * as agreements from '@/services/agreements';
import * as memberships from '@/services/memberships';
import * as security from '@/services/security';
import * as sesion from '@/services/session';
import type { OrganizationFicha } from '@/services/organizations';

import { AiUsagePanel } from '@/components/AiUsagePanel';
import { RedContexto } from '@/components/RedContexto';
import { FichaDeMiOrganizacion } from '@/components/FichaDeMiOrganizacion';
import { AgreementsList } from '@/components/AgreementsList';
import { AddMembershipModal } from '@/components/memberships/AddMembershipModal';
import SeguridadPage from '@/app/(protected)/admin/seguridad/page';
import CuentaPage from '@/app/(protected)/cuenta/page';

expect.extend(toHaveNoViolations);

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
        role: 'gestor_institucional',
      },
    },
    loading: false,
  },
}));
vi.mock('@/contexts/SessionContext', () => ({ useSession: () => SESION }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

/* Sólo se doblan las LECTURAS; etiquetas y constantes son las de verdad. */
vi.mock('@/services/ai', async (o) => ({ ...((await o()) as object), listAiUsage: vi.fn() }));
vi.mock('@/services/network', async (o) => ({ ...((await o()) as object), getNetwork: vi.fn() }));
vi.mock('@/services/territorio', () => ({ getRegiones: vi.fn(), getComunas: vi.fn() }));
vi.mock('@/services/agreements', async (o) => ({
  ...((await o()) as object),
  listAgreements: vi.fn(),
  listExpiring: vi.fn(),
  listParties: vi.fn(),
  listProjects: vi.fn(),
  listDocuments: vi.fn(),
}));
vi.mock('@/services/memberships', async (o) => ({
  ...((await o()) as object),
  searchPersons: vi.fn(),
}));
vi.mock('@/services/security', async (o) => ({
  ...((await o()) as object),
  getPosturaDeSeguridad: vi.fn(),
  listarIncidentes: vi.fn(),
}));
vi.mock('@/services/session', async (o) => ({
  ...((await o()) as object),
  getAuthStatus: vi.fn(),
}));

/** Una consulta que todavía no ha respondido. */
const enVuelo = <T,>() => new Promise<T>(() => {});

const convenio = {
  id: 'ag-1',
  title: 'Convenio marco con la cooperativa',
  kind: 'marco',
  summary: null,
  signedOn: '2026-01-10',
  validFrom: '2026-02-01',
  validUntil: '2026-12-31',
  status: 'vigente',
  effectiveStatus: 'vigente',
  terminatedOn: null,
  terminationNote: null,
  createdAt: '2026-01-10T00:00:00.000Z',
};

const ficha: OrganizationFicha = {
  id: 'org-1',
  legalName: 'Universidad del Biobío',
  kind: 'universidad',
  abbreviation: null,
  region: null,
  comuna: null,
  comunaCut: null,
  email: null,
  website: null,
  description: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
  vi.mocked(ai.listAiUsage).mockReset();
  vi.mocked(network.getNetwork).mockReset();
  vi.mocked(territorio.getRegiones).mockReset().mockResolvedValue([]);
  vi.mocked(territorio.getComunas).mockReset().mockResolvedValue([]);
  vi.mocked(agreements.listAgreements).mockReset().mockResolvedValue({ convenios: [], total: 0 });
  vi.mocked(agreements.listExpiring).mockReset().mockResolvedValue([]);
  vi.mocked(agreements.listParties).mockReset().mockResolvedValue([]);
  vi.mocked(agreements.listProjects).mockReset().mockResolvedValue([]);
  vi.mocked(agreements.listDocuments).mockReset().mockResolvedValue([]);
  vi.mocked(memberships.searchPersons).mockReset();
  vi.mocked(security.getPosturaDeSeguridad).mockReset();
  vi.mocked(security.listarIncidentes).mockReset().mockResolvedValue([]);
  vi.mocked(sesion.getAuthStatus).mockReset();
  /* `showModal` y `close` no existen en jsdom; con `open` el contenido del
     <dialog> entra en el árbol de accesibilidad y se puede buscar por rol. */
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

interface Carga {
  nombre: string;
  monta: () => ReactElement;
  /** Deja en vuelo la consulta cuya espera se mide. */
  enEspera: () => void;
  /** Lo que hay que hacer para que esa consulta salga (abrir, escribir…). */
  antes?: () => Promise<void>;
  /** El texto de la región de estado, desde el principio. */
  dice: RegExp;
  /** Lo que la pantalla NO puede afirmar mientras no sabe. */
  noDice: RegExp[];
}

const CARGAS: Carga[] = [
  {
    nombre: 'AiUsagePanel',
    monta: () => <AiUsagePanel />,
    enEspera: () => vi.mocked(ai.listAiUsage).mockReturnValue(enVuelo()),
    dice: /^Cargando consumo…$/,
    noDice: [/Todavía no se ha pedido ayuda a ningún agente/],
  },
  {
    nombre: 'RedContexto',
    monta: () => <RedContexto />,
    enEspera: () => vi.mocked(network.getNetwork).mockReturnValue(enVuelo()),
    dice: /^Cargando la red de vínculos…$/,
    noDice: [/0 organizaciones/i],
  },
  {
    nombre: 'FichaDeMiOrganizacion — catálogo de comunas',
    monta: () => <FichaDeMiOrganizacion ficha={ficha} alGuardar={() => {}} />,
    enEspera: () => vi.mocked(territorio.getComunas).mockReturnValue(enVuelo()),
    dice: /^Cargando el catálogo de comunas…$/,
    noDice: [/No se pudo cargar el catálogo de comunas/],
  },
  {
    nombre: 'AgreementsList — detalle de un convenio',
    monta: () => <AgreementsList />,
    enEspera: () => {
      vi.mocked(agreements.listAgreements).mockResolvedValue({
        convenios: [convenio as never],
        total: 1,
      });
      vi.mocked(agreements.listParties).mockReturnValue(enVuelo());
    },
    antes: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Ver detalle' }));
    },
    dice: /^Cargando el detalle de este convenio…$/,
    noDice: [/Sin otras partes/, /Ningún proyecto se ampara todavía/, /Sin documentos adjuntos/],
  },
  {
    nombre: 'AddMembershipModal — búsqueda de personas',
    monta: () => (
      <AddMembershipModal open onClose={() => {}} onSuccess={() => {}} onError={() => {}} />
    ),
    enEspera: () => vi.mocked(memberships.searchPersons).mockReturnValue(enVuelo()),
    antes: async () => {
      fireEvent.change(screen.getByLabelText(/buscar persona/i), { target: { value: 'Gest' } });
    },
    dice: /^Buscando…$/,
    noDice: [/No se encontraron personas/],
  },
  {
    nombre: '/admin/seguridad',
    monta: () => <SeguridadPage />,
    enEspera: () => {
      vi.mocked(security.getPosturaDeSeguridad).mockReturnValue(enVuelo());
      // Los incidentes van por su cuenta: también en vuelo, que es el primer pintado.
      vi.mocked(security.listarIncidentes).mockReturnValue(enVuelo());
    },
    dice: /^Consultando la postura de seguridad…$/,
    noDice: [/No se pudo leer la postura de seguridad/],
  },
  {
    nombre: '/cuenta — cómo entras',
    monta: () => <CuentaPage />,
    enEspera: () => vi.mocked(sesion.getAuthStatus).mockReturnValue(enVuelo()),
    dice: /^Consultando cómo entras…$/,
    noDice: [/No se pudo consultar cómo entras/],
  },
];

/** La región de estado que dice la espera; falla si no hay ninguna. */
async function regionDeEspera(caso: Carga): Promise<HTMLElement> {
  const todas = await screen.findAllByRole('status');
  const suyas = todas.filter((n) => caso.dice.test((n.textContent ?? '').trim()));
  expect(
    suyas,
    `ninguna región de estado dice ${caso.dice}; hay: ${todas.map((n) => `«${n.textContent}»`).join(', ')}`,
  ).toHaveLength(1);
  return suyas[0]!;
}

describe.each(CARGAS)('$nombre — mientras carga', (caso) => {
  it('lo dice en UNA región de estado, con texto, y no afirma lo que aún no sabe', async () => {
    caso.enEspera();
    const { container } = render(caso.monta());
    await caso.antes?.();

    const region = await regionDeEspera(caso);
    // Texto visible: un indicador sin palabras no dice qué se espera.
    expect((region.textContent ?? '').trim().length).toBeGreaterThan(0);
    for (const prematuro of caso.noDice) {
      expect(container.ownerDocument.body.textContent ?? '').not.toMatch(prematuro);
    }
  });

  it('axe sin violaciones con la carga a la vista', async () => {
    caso.enEspera();
    const { container } = render(<main>{caso.monta()}</main>);
    await caso.antes?.();
    await regionDeEspera(caso);
    expect(await axe(container)).toHaveNoViolations();
  });
});
