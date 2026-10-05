/**
 * «Todavía no sé» se DICE, y como región de estado (#311).
 *
 * `Cargando` nació para los 28 «Cargando…» sueltos, ninguno con
 * `role="status"`. La migración dejó cinco sin tocar y tres en línea dentro
 * del detalle de un convenio; a 05-10-2026 seguían siendo un `<div>` o un
 * `<p>` mudo: quien usa lector de pantalla no sabía si la pantalla estaba
 * vacía, rota o esperando.
 *
 * Es una TABLA con el universo a la vista. Cada fila deja la consulta en
 * vuelo y mide que el texto de carga ES la región de estado —no que haya
 * alguna en la pantalla: varias de estas pantallas tienen otras—.
 *
 * Aparte, lo que no cabe en la tabla:
 *  · el detalle de un convenio decía «Cargando…» tres veces (partes, proyectos
 *    y documentos) para UNA sola carga; ahora lo dice una vez y dice qué;
 *  · el selector de archivo de `NeedForm` dice «Subiendo…» mientras sube.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import type { ReactElement } from 'react';

import * as platform from '@/services/platform';
import * as ai from '@/services/ai';
import * as indicators from '@/services/indicator-catalog';
import * as network from '@/services/network';
import * as territorio from '@/services/territorio';
import * as agreements from '@/services/agreements';

import PlatformUsersPage from '@/app/(protected)/admin/users/page';
import { AiUsagePanel } from '@/components/AiUsagePanel';
import { IndicatorCatalog } from '@/components/IndicatorCatalog';
import { RedContexto } from '@/components/RedContexto';
import { FichaDeMiOrganizacion } from '@/components/FichaDeMiOrganizacion';
import { AgreementsList } from '@/components/AgreementsList';
import { NeedForm } from '@/components/NeedForm';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { platformAdmin: true }, loading: false }),
}));
vi.mock('@/services/platform', async (o) => ({
  ...((await o()) as object),
  listPersonDirectory: vi.fn(),
}));
vi.mock('@/services/organizations', async (o) => ({
  ...((await o()) as object),
  listOrganizationDirectory: vi.fn(async () => []),
}));
vi.mock('@/services/ai', async (o) => ({ ...((await o()) as object), listAiUsage: vi.fn() }));
vi.mock('@/services/indicator-catalog', async (o) => ({
  ...((await o()) as object),
  listDefinitions: vi.fn(),
}));
vi.mock('@/services/network', async (o) => ({ ...((await o()) as object), getNetwork: vi.fn() }));
vi.mock('@/services/territorio', async (o) => ({
  ...((await o()) as object),
  getRegiones: vi.fn(),
  getComunas: vi.fn(),
  getComunasParaCombobox: vi.fn(async () => []),
}));
vi.mock('@/services/agreements', async (o) => ({
  ...((await o()) as object),
  listAgreements: vi.fn(),
  listExpiring: vi.fn(),
  listParties: vi.fn(),
  listProjects: vi.fn(),
  listDocuments: vi.fn(),
}));
vi.mock('@/services/projects', async (o) => ({
  ...((await o()) as object),
  listProjects: vi.fn(async () => ({ proyectos: [], total: 0 })),
}));

/** Una consulta que no contesta: la pantalla se queda en «todavía no sé». */
const enVuelo = () => new Promise<never>(() => {});

const ficha = {
  id: 'org-1',
  legalName: 'Universidad Adventista de Chile',
  abbreviation: 'UnACh',
  email: null,
  website: null,
  description: null,
  comunaCut: null,
};

beforeEach(() => {
  vi.mocked(platform.listPersonDirectory).mockReset().mockReturnValue(enVuelo());
  vi.mocked(ai.listAiUsage).mockReset().mockReturnValue(enVuelo());
  vi.mocked(indicators.listDefinitions).mockReset().mockReturnValue(enVuelo());
  vi.mocked(network.getNetwork).mockReset().mockReturnValue(enVuelo());
  vi.mocked(territorio.getRegiones).mockReset().mockReturnValue(enVuelo());
  vi.mocked(territorio.getComunas).mockReset().mockReturnValue(enVuelo());
});

interface Caso {
  nombre: string;
  monta: () => ReactElement;
  /** El texto visible de la carga, entero: dice QUÉ se espera. */
  texto: string;
}

const CASOS: Caso[] = [
  { nombre: '/admin/users', monta: () => <PlatformUsersPage />, texto: 'Cargando personas…' },
  { nombre: 'AiUsagePanel', monta: () => <AiUsagePanel />, texto: 'Cargando consumo…' },
  { nombre: 'IndicatorCatalog', monta: () => <IndicatorCatalog />, texto: 'Cargando indicadores…' },
  { nombre: 'RedContexto', monta: () => <RedContexto />, texto: 'Cargando la red de vínculos…' },
  {
    nombre: 'FichaDeMiOrganizacion — catálogo de comunas',
    monta: () => <FichaDeMiOrganizacion ficha={ficha as never} alGuardar={() => {}} />,
    texto: 'Cargando el catálogo de comunas…',
  },
];

describe.each(CASOS)('#311 · $nombre — la carga es una región de estado', (caso) => {
  it('el texto de carga lleva role="status"', () => {
    render(caso.monta());
    const carga = screen.getByText(caso.texto);
    expect(carga.getAttribute('role'), 'un «Cargando…» mudo no se anuncia').toBe('status');
  });
});

describe('#311 · AgreementsList — el detalle de un convenio', () => {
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

  it('mientras llega lo dice UNA vez, como estado, y no afirma ningún vacío', async () => {
    vi.mocked(agreements.listAgreements).mockResolvedValue({
      convenios: [convenio as never],
      total: 1,
    });
    vi.mocked(agreements.listExpiring).mockResolvedValue([]);
    vi.mocked(agreements.listParties).mockReturnValue(enVuelo());
    vi.mocked(agreements.listProjects).mockReturnValue(enVuelo());
    vi.mocked(agreements.listDocuments).mockReturnValue(enVuelo());

    render(<AgreementsList />);
    const fila = await screen.findByTestId('ag-ag-1');
    fireEvent.click(within(fila).getByRole('button', { name: /ver detalle/i }));
    const detalle = await screen.findByTestId('detalle-ag-1');

    const estados = within(detalle).getAllByRole('status');
    expect(estados, 'una sola carga se anuncia una sola vez').toHaveLength(1);
    expect(estados[0]!.textContent).toBe('Cargando el detalle del convenio…');
    // Ni el «Cargando…» pelado de antes, ni un vacío sobre lo que no se leyó.
    expect(within(detalle).queryByText('Cargando…')).toBeNull();
    expect(detalle.textContent).not.toMatch(/Sin otras partes|Ningún proyecto se ampara|Sin documentos adjuntos/);
  });
});

describe('#311 · NeedForm — el selector de archivo', () => {
  const monta = (adjuntando: boolean) =>
    render(
      <NeedForm
        valores={{ title: 'Riego', description: 'Se pierde agua.', territory: null }}
        onCambio={() => {}}
        onGuardar={() => undefined}
        orgName="Agrícola Las Vegas"
        documentos={[]}
        onAdjuntar={() => {}}
        adjuntando={adjuntando}
      />,
    );

  it('con la subida pendiente dice «Subiendo…» y no deja elegir otro archivo', () => {
    const { container } = monta(true);
    const entrada = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    // El rótulo es el nombre accesible del control: es lo que se ve y se oye.
    expect(entrada.labels?.[0]?.textContent).toBe('Subiendo…');
    expect(entrada.disabled, 'una segunda subida a media primera').toBe(true);
    expect(screen.queryByText('Adjuntar archivo')).toBeNull();
  });

  it('sin subida en curso el rótulo es propio y en español, y el control está vivo', () => {
    const { container } = monta(false);
    const entrada = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(entrada.labels?.[0]?.textContent).toBe('Adjuntar archivo');
    expect(entrada.disabled).toBe(false);
    expect(screen.queryByText('Subiendo…')).toBeNull();
  });
});
