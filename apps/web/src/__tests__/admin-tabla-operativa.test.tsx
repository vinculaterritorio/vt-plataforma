/**
 * La tabla de organizaciones del panel de plataforma lleva el umbral small-N —
 * #282 (P-16), DECISIÓN DEL DUEÑO del 06-10-2026 (opción A).
 *
 * El servidor manda `null` en el recuento que el umbral suprime. La pantalla no
 * puede pintarlo como 0 —diría que no hay ninguno, y hay—: escribe «No se
 * muestra», y el aviso junto a la tabla explica por qué. La tabla queda
 * asociada al aviso para quien la recorre con lector de pantalla.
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
        totalMembers: null,
        totalNeeds: 7,
      },
      {
        organizationId: 'org-2',
        organizationName: 'Otra organización',
        kind: 'universidad',
        totalMembers: 9,
        totalNeeds: null,
      },
    ],
    meta: { total: 2, page: 1, limit: 100 },
    clasificacion: {
      naturaleza: 'dato_operativo',
      publicable: false,
      umbralSmallN: 'aplicado',
      k: 5,
      audiencia: 'platform.admin',
      aviso:
        'Dato operativo de la administración de plataforma. Los recuentos por organización llevan el umbral de privacidad: un valor de menos de 5 no se muestra, y eso no significa cero. No es publicable: no debe copiarse a informes, exportaciones ni vistas comparativas.',
      decision: 'dueno-2026-10-06-#282',
    },
  });
  vi.mocked(platform.listMembershipsAudit).mockReset().mockResolvedValue({
    data: [],
    meta: { total: 0, page: 1, limit: 100 },
  });
});

describe('/admin/dashboard — la tabla de organizaciones lleva umbral small-N (#282)', () => {
  it('dice junto a la tabla que las cifras no son publicables y llevan umbral', async () => {
    render(<AdminDashboardPage />);

    const aviso = await screen.findByText(/Dato operativo de la administración de plataforma/);
    expect(aviso.textContent).toMatch(/no (es|son) publicable/i);
    expect(aviso.textContent).toMatch(/menos de 5/);
  });

  it('la tabla queda descrita por el aviso; lo suprimido se dice y no se pinta como 0', async () => {
    render(<AdminDashboardPage />);

    const aviso = await screen.findByText(/Dato operativo de la administración de plataforma/);
    // El enlace de la celda de nombre: el mismo texto sale también en el filtro.
    const fila = (await screen.findByRole('link', { name: 'Organización de prueba' })).closest('tr')!;
    const tabla = fila.closest('table')!;

    expect(aviso.id).toBeTruthy();
    expect(tabla.getAttribute('aria-describedby')).toBe(aviso.id);
    // Miembros suprimidos: se dice, no se pinta un 0. Necesidades sobre k: el número.
    expect(within(fila).getByText('No se muestra')).toBeDefined();
    expect(within(fila).queryByText('0')).toBeNull();
    expect(within(fila).getByText('7')).toBeDefined();

    // Y al revés: necesidades suprimidas en la otra fila, tampoco como 0.
    const otra = (await screen.findByRole('link', { name: 'Otra organización' })).closest('tr')!;
    expect(within(otra).getByText('No se muestra')).toBeDefined();
    expect(within(otra).queryByText('0')).toBeNull();
    expect(within(otra).getByText('9')).toBeDefined();
  });

  it('sin rótulo del servidor (API anterior a #282) el aviso no afirma el umbral', async () => {
    vi.mocked(platform.listOrganizationsAudit).mockResolvedValue({
      data: [
        { organizationId: 'org-1', organizationName: 'Organización de prueba', kind: 'empresa', totalMembers: 2, totalNeeds: 1 },
      ],
      meta: { total: 1, page: 1, limit: 100 },
    });
    render(<AdminDashboardPage />);

    const aviso = await screen.findByText(/Dato operativo de la administración de plataforma/);
    expect(aviso.textContent).toMatch(/no (es|son) publicable/i);
    expect(aviso.textContent).not.toMatch(/menos de 5|umbral/);
  });
});
