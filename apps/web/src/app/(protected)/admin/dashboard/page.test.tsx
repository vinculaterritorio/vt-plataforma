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
import { render, screen, within } from '@testing-library/react';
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
    // `heading-order` queda fuera y NO es de esta prueba: las tarjetas llevan
    // <h3> justo bajo el <h1>, y el e2e de roles las localiza por ese nivel
    // (`platform-admin.spec.ts`). Anotado en el informe de #315, sin tocar.
    const resultado = await axe(container, { rules: { 'heading-order': { enabled: false } } });
    expect(resultado.violations).toEqual([]);
  });
});
