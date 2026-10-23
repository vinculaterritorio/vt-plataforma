/**
 * `/canal-territorial/candidatas` — la decisión humana de la fila repetida
 * (#005, US3, T026).
 *
 * La página no decide el permiso. Lo que se mide, con los servicios doblados:
 *
 *   · La fila cruda se ve junto al borrador existente.
 *   · Fusionar llama al servicio con `fusionar` y la fila sale de la cola.
 *   · Descartar llama con `descartar`.
 *   · Un 409 avisa y vuelve a cargar la lista.
 *   · Sin contexto la vista no se ofrece.
 *   · axe: sin violaciones.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import CandidatasDelCanalPage from './page';
import { useSession } from '@/contexts/SessionContext';
import {
  listarCandidatasDelCanal,
  resolverCandidataDelCanal,
} from '@/services/canal-territorial';
import type { CandidataDelCanal } from '@vt/contracts';

expect.extend(toHaveNoViolations);

const servicio = vi.hoisted(() => ({
  listarCandidatasDelCanal: vi.fn(),
  resolverCandidataDelCanal: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
}));
vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/services/canal-territorial', () => servicio);

const listar = vi.mocked(listarCandidatasDelCanal);
const resolver = vi.mocked(resolverCandidataDelCanal);

const conContexto = () =>
  ({
    loading: false,
    session: {
      platformAdmin: false,
      activeContext: {
        membershipId: 'm-unach',
        organizationId: 'org-unach',
        organizationName: 'Universidad Adventista de Chile',
        organizationKind: 'universidad',
        role: 'gestor_institucional',
      },
    },
  }) as never;

const CANDIDATA: CandidataDelCanal = {
  id: 'fila-1',
  nroFila: 3,
  columnas: {
    title: 'Atención rural',
    description: 'Cuesta llegar al centro de salud.',
    sectorCode: 'salud',
    communeCut: '16101',
  },
  candidataDe: {
    id: 'need-1',
    title: 'Borrador previo de la cola',
    sectorCode: 'salud',
    communeCut: '16101',
    communeName: 'Chillán',
    createdAt: '2026-10-21',
  },
  lote: { importId: 'imp-1', createdAt: '2026-10-21T12:00:00.000Z', ensayo: false },
};

beforeEach(() => {
  vi.mocked(useSession).mockReturnValue(conContexto());
  listar.mockReset();
  resolver.mockReset();
  listar.mockResolvedValue({ items: [CANDIDATA], total: 1 });
  resolver.mockResolvedValue(CANDIDATA);
});

describe('candidatas del canal', () => {
  it('un 404 indistinguible no nombra el mandato', async () => {
    listar.mockRejectedValue(new Error('La necesidad no existe o no está disponible.'));
    render(<CandidatasDelCanalPage />);
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('La necesidad no existe o no está disponible.');
    expect(aviso.textContent).not.toMatch(/mandato|canal_validador|no tienes permiso para este canal/i);
  });

  it('muestra la fila de la planilla junto al borrador que ya existe', async () => {
    render(<CandidatasDelCanalPage />);
    expect(await screen.findByText('Atención rural')).toBeTruthy();
    expect(screen.getByText('Cuesta llegar al centro de salud.')).toBeTruthy();
    expect(screen.getByText('Borrador previo de la cola')).toBeTruthy();
    expect(screen.getByText(/Chillán/)).toBeTruthy();
  });

  it('fusionar pide fusionar y la fila sale de la cola', async () => {
    listar.mockResolvedValueOnce({ items: [CANDIDATA], total: 1 });
    listar.mockResolvedValueOnce({ items: [], total: 0 });
    render(<CandidatasDelCanalPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Es la misma: fusionar' }));
    await waitFor(() => expect(resolver).toHaveBeenCalledWith('fila-1', 'fusionar'));
    expect(await screen.findByText('No hay candidatas pendientes')).toBeTruthy();
    expect(screen.getByText(/No se copió ni se borró nada/)).toBeTruthy();
  });

  it('descartar pide descartar', async () => {
    listar.mockResolvedValue({ items: [CANDIDATA], total: 1 });
    render(<CandidatasDelCanalPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'No es la misma: descartar' }));
    await waitFor(() => expect(resolver).toHaveBeenCalledWith('fila-1', 'descartar'));
  });

  it('un 409 avisa y vuelve a cargar la lista', async () => {
    const conflicto = Object.assign(new Error('Esta candidata ya fue resuelta.'), { status: 409 });
    resolver.mockRejectedValueOnce(conflicto);
    render(<CandidatasDelCanalPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Es la misma: fusionar' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Esta candidata ya fue resuelta.',
    );
    expect(listar).toHaveBeenCalledTimes(2);
  });

  it('sin contexto la vista no se ofrece', () => {
    vi.mocked(useSession).mockReturnValue({ loading: false, session: { activeContext: null } } as never);
    expect(() => render(<CandidatasDelCanalPage />)).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    expect(listar).not.toHaveBeenCalled();
  });

  it('axe no marca violaciones', async () => {
    const { container } = render(<CandidatasDelCanalPage />);
    await screen.findByText('Atención rural');
    expect(await axe(container)).toHaveNoViolations();
  });
});
