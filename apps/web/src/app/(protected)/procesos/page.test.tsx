/**
 * /procesos — la pantalla del gobierno regional (#331).
 *
 * La página no vuelve a comprobar el rol: la decide el servidor (la entrada de
 * navegación es `puedeVerProcesosDeLaRegion`, y la relación de observación la
 * exige el API). Lo que se prueba aquí es el cableado: con contexto se monta la
 * bandeja, sin contexto se guía a elegir uno, y la cabecera dice de qué
 * organización se lee — que es la del contexto activo, no una inventada.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProcesosDeLaRegionPage from './page';
import { useSession } from '@/contexts/SessionContext';
import { listarProcesosObservados } from '@/services/procesos';

vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/services/procesos', () => ({
  listarProcesosObservados: vi.fn(),
  obtenerProcesoObservado: vi.fn(),
}));

const conContexto = (organizationKind = 'estado', role = 'gestor_regional') => ({
  loading: false,
  session: {
    platformAdmin: false,
    activeContext: {
      membershipId: 'm-1',
      organizationId: 'o-gore',
      organizationName: 'Gobierno Regional de Ñuble',
      organizationKind,
      role,
    },
  },
});

beforeEach(() => {
  vi.mocked(listarProcesosObservados).mockReset();
  vi.mocked(listarProcesosObservados).mockResolvedValue([]);
});

describe('/procesos — la pantalla del gobierno regional', () => {
  it('con contexto: cabecera de la organización activa y la bandeja montada', async () => {
    vi.mocked(useSession).mockReturnValue(conContexto() as never);
    render(<ProcesosDeLaRegionPage />);

    expect(
      await screen.findByRole('heading', { name: 'Procesos de la región' }),
    ).not.toBeNull();
    expect(screen.getByText(/Gobierno Regional de Ñuble/)).not.toBeNull();
    // La bandeja pidió la lista: el cableado de la pantalla es lo que se mide.
    expect(listarProcesosObservados).toHaveBeenCalledTimes(1);
    // La bajada dice las dos reglas de la vista: small-N y sólo lectura.
    expect(screen.getByText(/bajo 5 casos no se publican/)).not.toBeNull();
    expect(screen.getByText(/gestionar el matching es de la Secretaría Técnica/)).not.toBeNull();
  });

  it('sin contexto: se guía a elegir uno, y no se pide la lista', async () => {
    vi.mocked(useSession).mockReturnValue({
      loading: false,
      session: {
        platformAdmin: false,
        activeContext: null,
      },
    } as never);
    render(<ProcesosDeLaRegionPage />);

    expect(await screen.findByRole('heading', { name: 'Procesos de la región' })).not.toBeNull();
    expect(screen.getByText(/Elige uno y verás los desafíos/)).not.toBeNull();
    expect(listarProcesosObservados).not.toHaveBeenCalled();
  });

  it('cargando la sesión: se espera, no se pregunta nada', () => {
    vi.mocked(useSession).mockReturnValue({ loading: true, session: null } as never);
    render(<ProcesosDeLaRegionPage />);

    expect(screen.getByText('Cargando los procesos de la región…')).not.toBeNull();
    expect(listarProcesosObservados).not.toHaveBeenCalled();
  });

  it('sesión imposible: se dice, sin fingir una lista', () => {
    vi.mocked(useSession).mockReturnValue({ loading: false, session: null } as never);
    render(<ProcesosDeLaRegionPage />);

    expect(screen.getByRole('alert').textContent).toContain('No se pudo iniciar sesión.');
    expect(listarProcesosObservados).not.toHaveBeenCalled();
  });
});
