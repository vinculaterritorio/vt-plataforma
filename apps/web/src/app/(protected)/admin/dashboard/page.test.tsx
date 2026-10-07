/**
 * Panel de plataforma — cada cifra dice QUÉ cuenta (#315).
 *
 * `GET /admin/metrics` publica cuatro conteos brutos que se parecen a M-01…M-04
 * y no lo son: sin ventana, sin exclusiones, y «personas» cuenta identidades
 * con alguna membresía, revocadas incluidas. Desde #315 el API manda la
 * `definicion` de cada uno (`DEFINICION_CONTEOS_PLATAFORMA`) y, hasta el
 * 05-10-2026, ninguna pantalla la pintaba: la tarjeta decía «Total
 * Necesidades · 12 · necesidades registradas» y quien la leía no podía saber
 * que incluye las archivadas de todas las organizaciones desde el inicio.
 *
 * El texto es el del SERVIDOR: aquí no se escribe una segunda versión. Por eso
 * la prueba usa frases que la pantalla no podría adivinar.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { axe } from 'jest-axe';

import * as platform from '@/services/platform';
import AdminDashboardPage from './page';

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: { identityId: 'id-admin', platformAdmin: true, activeContext: null },
    loading: false,
  }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/services/platform');

/** Frases marcadas: sólo pueden salir en pantalla si se pinta lo que llegó. */
const DEFINICION = {
  naturaleza: 'conteo_bruto',
  ventana: 'ninguna',
  exclusiones: 'ninguna',
  totalNeeds: 'Necesidades de todas las organizaciones, archivadas incluidas [def-necesidades].',
  totalChallenges: 'Desafíos de todas las organizaciones, en cualquier estado [def-desafios].',
  totalUsers: 'Identidades con alguna membresía, revocadas incluidas [def-personas].',
  totalOrganizations: 'Organizaciones registradas, tengan o no membresía activa [def-organizaciones].',
};

const CIFRAS = { totalNeeds: 12, totalChallenges: 3, totalUsers: 7, totalOrganizations: 4 };

beforeEach(() => {
  vi.mocked(platform.getMetrics).mockReset().mockResolvedValue({ ...CIFRAS, definicion: DEFINICION });
  vi.mocked(platform.listOrganizationsAudit).mockReset().mockResolvedValue({
    data: [],
    meta: { total: 0, page: 1, limit: 100 },
  });
  vi.mocked(platform.listMembershipsAudit).mockReset().mockResolvedValue({
    data: [],
    meta: { total: 0, page: 1, limit: 100 },
  });
});

/**
 * La tarjeta de una cifra, localizada por su título. Con `level: 3` porque
 * «Organizaciones» es también el <h2> de la tabla de abajo, que está pintado
 * antes de que lleguen las cifras.
 */
const tarjeta = async (titulo: string) =>
  (await screen.findByRole('heading', { name: titulo, level: 3 })).closest(
    '[data-cifra]',
  ) as HTMLElement;

describe('#315 · /admin/dashboard — cada tarjeta lleva la definición de su cifra', () => {
  it.each([
    ['Total Necesidades', '12', DEFINICION.totalNeeds],
    ['Total Desafíos', '3', DEFINICION.totalChallenges],
    ['Personas con membresía', '7', DEFINICION.totalUsers],
    ['Organizaciones', '4', DEFINICION.totalOrganizations],
  ])('«%s»: la cifra y, como pie, lo que el servidor dice que cuenta', async (titulo, valor, definicion) => {
    render(<AdminDashboardPage />);
    const t = await tarjeta(titulo);
    expect(t, 'la tarjeta no se encuentra por su título').not.toBeNull();
    expect(within(t).getByText(valor)).toBeDefined();
    // En SU tarjeta, no en cualquier parte de la pantalla.
    expect(within(t).getByText(definicion)).toBeDefined();
  });

  it('un API anterior a #315 (sin `definicion`) no rompe: queda el pie corto, en español', async () => {
    vi.mocked(platform.getMetrics).mockResolvedValue(CIFRAS);
    render(<AdminDashboardPage />);
    const t = await tarjeta('Organizaciones');
    expect(within(t).getByText('4')).toBeDefined();
    expect(within(t).getByText('organizaciones registradas')).toBeDefined();
  });

  it('no dice «tenants»: es jerga interna, no español', async () => {
    vi.mocked(platform.getMetrics).mockResolvedValue(CIFRAS);
    const { container } = render(<AdminDashboardPage />);
    await tarjeta('Organizaciones');
    expect(container.textContent ?? '').not.toMatch(/tenant/i);
  });

  it('axe sin violaciones con las definiciones pintadas', async () => {
    const { container } = render(<AdminDashboardPage />);
    await tarjeta('Total Necesidades');
    // Con `heading-order` ENCENDIDA. Estuvo apagada aquí unos días porque las
    // tarjetas llevaban <h3> justo bajo el <h1> y un e2e las localizaba por ese
    // nivel: una aserción no justifica conservar un salto de encabezados.
    expect((await axe(container)).violations).toEqual([]);
  });

  it('las tarjetas cuelgan de un <h2> propio: del <h1> a los <h3> no se salta nivel', async () => {
    render(<AdminDashboardPage />);
    const t = await tarjeta('Total Necesidades');
    const seccion = t.closest('section');
    expect(seccion, 'las tarjetas no están en una sección con título').not.toBeNull();
    const titulo = within(seccion!).getByRole('heading', { level: 2 });
    expect(titulo.textContent).toBe('Conteos de la plataforma');
    // La sección se llama como su título, para quien salta por regiones.
    expect(seccion!.getAttribute('aria-labelledby')).toBe(titulo.id);
    expect(within(seccion!).getAllByRole('heading', { level: 3 })).toHaveLength(4);
    // Y en el orden del documento: h1, luego ese h2, luego las tarjetas.
    const niveles = screen.getAllByRole('heading').map((h) => Number(h.tagName[1]));
    for (let i = 1; i < niveles.length; i++) {
      expect(niveles[i]! - niveles[i - 1]!, `salto de h${niveles[i - 1]} a h${niveles[i]}`).toBeLessThanOrEqual(1);
    }
  });

  it('mientras las cifras no llegan no hay un título de sección sin nada debajo', async () => {
    vi.mocked(platform.getMetrics).mockReturnValue(new Promise(() => {}));
    render(<AdminDashboardPage />);
    await screen.findByRole('heading', { level: 1, name: 'Panel de plataforma' });
    expect(screen.queryByRole('heading', { name: 'Conteos de la plataforma' })).toBeNull();
  });

  it('muestra roles legibles en la tabla de auditoría en vez de códigos crudos (#345)', async () => {
    vi.mocked(platform.listMembershipsAudit).mockResolvedValue({
      data: [
        {
          membershipId: 'mem-1',
          vtIdentityId: 'id-1',
          organizationId: 'org-1',
          role: 'representante_empresarial',
          status: 'active',
          fullName: 'Ana Pérez',
          organizationName: 'Agrícola Las Vegas Ltda.',
          validFrom: '2026-01-01T00:00:00Z',
          validUntil: null,
        },
      ],
      meta: { total: 1, page: 1, limit: 100 },
    });
    render(<AdminDashboardPage />);
    expect(await screen.findByText('Representante empresarial')).toBeDefined();
    expect(screen.queryByText('representante_empresarial')).toBeNull();
  });
});

/*
 * #333 (decisión interina I-4): con una organización elegida, el filtro de rol
 * ofrece el rol que corresponde a su tipo, no los tres del catálogo.
 */
describe('#333 · /admin/dashboard — el filtro de rol sigue al tipo de la organización', () => {
  const opcionesDe = (id: string) =>
    [...(document.getElementById(id) as HTMLSelectElement).options].map((o) => o.textContent);

  const conDosOrganizaciones = () => {
    vi.mocked(platform.listOrganizationsAudit).mockResolvedValue({
      data: [
        { organizationId: 'org-u', organizationName: 'Universidad del Biobío', kind: 'universidad', totalMembers: null, totalNeeds: null },
        { organizationId: 'org-e', organizationName: 'Agrícola Las Vegas Ltda.', kind: 'empresa', totalMembers: null, totalNeeds: null },
      ],
      meta: { total: 2, page: 1, limit: 100 },
    } as never);
  };

  it('sin organización elegida, los tres roles del catálogo', async () => {
    conDosOrganizaciones();
    render(<AdminDashboardPage />);
    await screen.findByRole('option', { name: 'Universidad del Biobío' });
    expect(opcionesDe('filter-role')).toEqual([
      'Todos',
      'Gestor institucional',
      'Gestor regional',
      'Representante empresarial',
    ]);
  });

  it.each([
    ['org-u', 'Gestor institucional'],
    ['org-e', 'Representante empresarial'],
  ])('con %s elegida: sólo %s', async (org, rol) => {
    conDosOrganizaciones();
    render(<AdminDashboardPage />);
    await screen.findByRole('option', { name: 'Universidad del Biobío' });
    fireEvent.change(document.getElementById('filter-org')!, { target: { value: org } });
    expect(opcionesDe('filter-role')).toEqual(['Todos', rol]);
  });

  it('si el rol filtrado no es de la organización que se elige, el filtro de rol se suelta', async () => {
    conDosOrganizaciones();
    render(<AdminDashboardPage />);
    await screen.findByRole('option', { name: 'Universidad del Biobío' });
    fireEvent.change(document.getElementById('filter-role')!, { target: { value: 'representante_empresarial' } });
    fireEvent.change(document.getElementById('filter-org')!, { target: { value: 'org-u' } });
    expect((document.getElementById('filter-role') as HTMLSelectElement).value).toBe('');
  });
});
