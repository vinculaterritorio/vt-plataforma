import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import IndicatorsPage from './page';

vi.mock('@/contexts/SessionContext', () => ({ useSession: () => ({ session: { activeContext: { organizationId: 'org-1', organizationName: 'Universidad' } }, loading: false }) }));
vi.mock('@/components/IndicatorCatalog', () => ({ IndicatorCatalog: () => null }));
vi.mock('@/services/indicators', async (original) => ({
  ...await original<typeof import('@/services/indicators')>(),
  getIndicatorSnapshot: async () => ({ propuesta: true, aviso: 'PROPUESTA P-03 #283 data/metricas.md', indicators: [
    { id: 'M-03', numerador: 5, denominador: null, nCelda: 5, propuesta: true, predicado: 'need.created_at en el mes' },
    { id: 'M-05', numerador: 2, denominador: 5, nCelda: 5, propuesta: true, predicado: 'EXISTS challenge.need_id' },
  ] }),
}));

describe('#344 · cifras para quien opera', () => {
  it('explica el cálculo sin pintar SQL ni referencias internas, conservando las cifras y su condición', async () => {
    render(<IndicatorsPage />);
    const tabla = await screen.findByRole('table');
    expect(tabla.textContent).not.toMatch(/need\.created_at|EXISTS|challenge\.need_id/);
    expect(screen.queryByText(/P-03|#283|data\/metricas/)).toBeNull();
    expect(within(tabla).getByText('2 de 5')).toBeDefined();
    expect(within(tabla).getAllByText(/propuesta/i)).toHaveLength(2);
    expect(screen.getByText(/pendientes de aprobación/)).toBeDefined();
  });
});
