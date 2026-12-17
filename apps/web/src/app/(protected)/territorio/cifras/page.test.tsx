/**
 * /territorio/cifras — la pantalla del agregado territorial (#332 pieza D).
 *
 * La página no decide el permiso: con contexto (o con la plataforma) monta la
 * vista y la vista pregunta al servidor (`/analytics/territorio`). Se prueba el
 * cableado, y que la URL directa de quien no lo tiene —una empresa— acaba en el
 * 403 del API con el EmptyState del gobierno regional, no en una tabla.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import CifrasDelTerritorioPage from './page';
import { useSession } from '@/contexts/SessionContext';
import { obtenerAnaliticaTerritorio } from '@/services/analytics';

vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => 'm-1' }));
vi.mock('@/services/analytics', () => ({ obtenerAnaliticaTerritorio: vi.fn() }));
vi.mock('@/services/territorio', () => ({
  getComunas: vi.fn(async () => []),
  getSectoresDelCanal: vi.fn(async () => []),
}));
vi.mock('@/components/charts/EChart', () => ({
  EChart: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));

const pedir = vi.mocked(obtenerAnaliticaTerritorio);

const conContexto = (organizationKind: string, role: string, organizationName: string) => ({
  loading: false,
  session: {
    platformAdmin: false,
    activeContext: { membershipId: 'm-1', organizationId: 'o-1', organizationName, organizationKind, role },
  },
});

const FRASE =
  'Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.';

beforeEach(() => {
  vi.resetAllMocks();
});

describe('/territorio/cifras', () => {
  it('gobierno regional: cabecera con su organización y la vista pide las cifras', async () => {
    pedir.mockReturnValue(new Promise(() => {}));
    vi.mocked(useSession).mockReturnValue(
      conContexto('estado', 'gestor_regional', 'Gobierno Regional de Ñuble') as never,
    );
    render(<CifrasDelTerritorioPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Cifras del territorio' })).not.toBeNull();
    expect(screen.getByText(/Gobierno Regional de Ñuble/)).not.toBeNull();
    expect(screen.queryByText(/Fórmulas en propuesta|PROPUESTA/i)).toBeNull();
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it('URL directa de una empresa: el servidor responde 403 y se enseña su frase con qué hacer', async () => {
    pedir.mockRejectedValue(Object.assign(new Error(FRASE), { status: 403, code: 'VT_AUTH_FORBIDDEN' }));
    vi.mocked(useSession).mockReturnValue(
      conContexto('empresa', 'representante_empresarial', 'Agrícola Las Vegas') as never,
    );
    render(<CifrasDelTerritorioPage />);
    expect(await screen.findByText('Vista del gobierno regional')).not.toBeNull();
    expect(screen.getByText(FRASE)).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('plataforma sin contexto: se monta; sin contexto válido el tablero pide elegir uno', async () => {
    pedir.mockRejectedValue(
      Object.assign(new Error('Necesitas un contexto'), {
        status: 403,
        code: 'VT_CONTEXT_INVALID',
      }),
    );
    vi.mocked(useSession).mockReturnValue({
      loading: false,
      session: { platformAdmin: true, activeContext: null },
    } as never);
    render(<CifrasDelTerritorioPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Cifras del territorio' })).not.toBeNull();
    expect(await screen.findByText('Elige un contexto')).not.toBeNull();
  });

  it('sin contexto y sin plataforma: se guía a elegir uno y no se pide nada', () => {
    vi.mocked(useSession).mockReturnValue({
      loading: false,
      session: { platformAdmin: false, activeContext: null },
    } as never);
    render(<CifrasDelTerritorioPage />);
    expect(screen.getByText(/se leen con el contexto del gobierno regional/)).not.toBeNull();
    expect(pedir).not.toHaveBeenCalled();
  });

  it('cargando la sesión: se espera', () => {
    vi.mocked(useSession).mockReturnValue({ loading: true, session: null } as never);
    render(<CifrasDelTerritorioPage />);
    expect(screen.getByText('Cargando las cifras del territorio…')).not.toBeNull();
    expect(pedir).not.toHaveBeenCalled();
  });

  it('sesión imposible: se dice', () => {
    vi.mocked(useSession).mockReturnValue({ loading: false, session: null } as never);
    render(<CifrasDelTerritorioPage />);
    expect(screen.getByRole('alert').textContent).toContain('No se pudo iniciar sesión.');
  });
});
