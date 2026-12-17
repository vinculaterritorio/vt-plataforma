import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import IndicatorsPage from './page';

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: { organizationId: 'org-1', organizationName: 'Universidad' },
    },
    loading: false,
  }),
}));

vi.mock('@/components/TableroDeRol', () => ({
  TableroDeRol: () => <div data-testid="tablero-rol">Tablero operativo</div>,
}));

describe('Cifras de operación · sin catálogo PROPUESTA', () => {
  it('muestra el tablero y no las tarjetas M-0x / PROPUESTA', () => {
    render(<IndicatorsPage />);
    expect(screen.getByRole('heading', { name: 'Cifras de operación' })).toBeDefined();
    expect(screen.getByTestId('tablero-rol')).toBeDefined();
    expect(screen.queryByText(/PROPUESTA|FÓRMULA PROPUESTA|M-03 · Propuesta/i)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
