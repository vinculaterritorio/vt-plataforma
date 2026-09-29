/**
 * #279 — /funding sin convocatorias pintaba h1 → h3.
 *
 * El `EmptyState` tenía el nivel 3 por defecto y en `/funding` cae justo bajo el
 * `<h1>` de `PageHeader`: axe lo marca como `heading-order`, y quien navega por
 * encabezados oye un nivel de anidamiento que no existe. La prueba de axe de
 * #277 tuvo que acotarse al formulario por esto. Aquí se mide la PÁGINA entera,
 * vacía y con datos, y con las dos variantes de rol (con y sin el bloque que
 * mantiene el catálogo, que trae su propio `<h2>`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);

const rol = vi.hoisted(() => ({ actual: 'gestor_regional' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/funding',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      platformAdmin: false,
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'Secretaría Técnica',
        role: rol.actual,
      },
    },
    loading: false,
  }),
}));

const svc = vi.hoisted(() => ({
  listCalls: vi.fn(),
  listSources: vi.fn(),
  listInstruments: vi.fn(),
}));
vi.mock('@/services/funding', async (original) => ({
  ...((await original()) as Record<string, unknown>),
  ...svc,
}));

import FundingPage from '@/app/(protected)/funding/page';

const CONVOCATORIA = {
  id: 'c-1',
  instrumentId: 'i-1',
  name: 'Capital Semilla 2026',
  instrumentName: 'Capital Semilla',
  sourceName: 'CORFO',
  sourceKind: 'publica',
  opensOn: '2026-09-01',
  closesOn: '2026-12-01',
  amountMax: 15000000,
  currency: 'CLP',
  officialUrl: 'https://www.corfo.cl/bases',
  verifiedOn: '2026-09-20',
};

beforeEach(() => {
  for (const f of Object.values(svc)) f.mockReset();
  svc.listSources.mockResolvedValue([]);
  svc.listInstruments.mockResolvedValue([]);
});

/** Los niveles de los encabezados en el orden del documento. */
const niveles = (raiz: HTMLElement) =>
  [...raiz.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => Number(h.tagName[1]));

describe('#279 — /funding no salta niveles de encabezado', () => {
  for (const r of ['gestor_regional', 'gestor_institucional']) {
    it(`vacío (${r}): el título del vacío es h2 y axe no marca nada`, async () => {
      rol.actual = r;
      svc.listCalls.mockResolvedValue({ convocatorias: [], total: 0 });
      const { container } = render(<FundingPage />);
      // Plazo holgado: el primer render de la página en un proceso frío pasa del
      // segundo por defecto cuando corre junto a otros ficheros.
      const vacio = await screen.findByRole(
        'heading',
        { name: 'No hay convocatorias que coincidan' },
        { timeout: 5000 },
      );
      expect(vacio.tagName).toBe('H2');
      // Ningún salto de más de un nivel respecto del anterior.
      const n = niveles(container);
      expect(n[0]).toBe(1);
      for (let i = 1; i < n.length; i++) expect(n[i]! - n[i - 1]!).toBeLessThanOrEqual(1);
      expect(await axe(container)).toHaveNoViolations();
    });

    it(`con datos (${r}): axe no marca nada`, async () => {
      rol.actual = r;
      svc.listCalls.mockResolvedValue({ convocatorias: [CONVOCATORIA], total: 1 });
      const { container } = render(<FundingPage />);
      await screen.findByText('Capital Semilla 2026', {}, { timeout: 5000 });
      expect(await axe(container)).toHaveNoViolations();
    });
  }
});
