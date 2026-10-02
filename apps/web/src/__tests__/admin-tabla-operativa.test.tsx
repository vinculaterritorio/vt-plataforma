/**
 * La tabla de organizaciones del panel de plataforma se rotula como dato
 * operativo no publicable — #282 (P-16), DECISIÓN INTERINA del 02-10-2026.
 *
 * La tabla enseña miembros y necesidades por organización SIN umbral small-N:
 * un «2» sale tal cual, porque quien administra la plataforma lo necesita para
 * operar. Lo que no puede pasar es que esa cifra se lea como publicable y
 * acabe copiada en un informe. La pantalla lo dice junto a la tabla, y la tabla
 * queda asociada al aviso para quien la recorre con lector de pantalla.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import * as platform from '@/services/platform';
import AdminDashboardPage from '@/app/(protected)/admin/dashboard/page';

const { SESION } = vi.hoisted(() => ({
  SESION: {
    session: {
      identityId: 'id-admin',
      displayName: 'Administración',
      platformAdmin: true,
      activeContext: null,
    },
    loading: false,
  },
}));
vi.mock('@/contexts/SessionContext', () => ({ useSession: () => SESION }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/admin/dashboard',
}));
vi.mock('@/services/platform');

beforeEach(() => {
  vi.mocked(platform.getMetrics).mockReset().mockResolvedValue({
    totalNeeds: 12,
    totalChallenges: 3,
    totalUsers: 7,
    totalOrganizations: 1,
  });
  vi.mocked(platform.listOrganizationsAudit).mockReset().mockResolvedValue({
    data: [
      {
        organizationId: 'org-1',
        organizationName: 'Organización de prueba',
        kind: 'empresa',
        totalMembers: 2,
        totalNeeds: 1,
      },
    ],
    meta: { total: 1, page: 1, limit: 100 },
  });
  vi.mocked(platform.listMembershipsAudit).mockReset().mockResolvedValue({
    data: [],
    meta: { total: 0, page: 1, limit: 100 },
  });
});

describe('/admin/dashboard — la tabla de organizaciones es dato operativo (#282, interina)', () => {
  it('dice junto a la tabla que las cifras no son publicables y no llevan umbral', async () => {
    render(<AdminDashboardPage />);

    const aviso = await screen.findByText(/Dato operativo de la administración de plataforma/);
    expect(aviso.textContent).toMatch(/no (es|son) publicable/i);
    expect(aviso.textContent).toMatch(/menos de 5/);
  });

  it('la tabla queda descrita por el aviso, y sigue mostrando el número real', async () => {
    render(<AdminDashboardPage />);

    const aviso = await screen.findByText(/Dato operativo de la administración de plataforma/);
    // El enlace de la celda de nombre: el mismo texto sale también en el filtro.
    const fila = (await screen.findByRole('link', { name: 'Organización de prueba' })).closest('tr')!;
    const tabla = fila.closest('table')!;

    expect(aviso.id).toBeTruthy();
    expect(tabla.getAttribute('aria-describedby')).toBe(aviso.id);
    // La autoridad de plataforma ve la cifra: 2 miembros, bajo k, sin suprimir.
    expect(within(fila).getByText('2')).toBeDefined();
  });
});
