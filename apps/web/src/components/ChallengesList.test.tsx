/**
 * La lista de desafíos — RF-007 en la tabla.
 *
 * Dos afirmaciones, y las dos se rompen sin que nada más se entere:
 *
 *  1. Estado y prioridad ocupan COLUMNAS distintas. Si compartieran celda o
 *     insignia, la tabla leería «Borrador · Alta» como una escala única, que es
 *     la confusión que el requisito prohíbe.
 *  2. Los cinco estados tienen tonos distintos. Antes eran dos —«draft» y todo
 *     lo demás—, y eso era inofensivo sólo mientras ningún desafío salía de
 *     borrador: desde 0036 un desafío CERRADO se pintaba igual que uno
 *     PUBLICADO.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { ChallengesList } from './ChallengesList';
import { listChallenges, type Challenge } from '@/services/challenges';

vi.mock('@/services/challenges', async () => {
  const real = await vi.importActual<typeof import('@/services/challenges')>(
    '@/services/challenges',
  );
  return { ...real, listChallenges: vi.fn() };
});

const fila = (over: Partial<Challenge>): Challenge => ({
  id: 'ch-1',
  needId: null,
  title: 'Pérdidas post-cosecha',
  objective: null,
  scope: null,
  status: 'draft',
  visibility: 'private',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-09-01T10:00:00.000Z',
  ...over,
});

beforeEach(() => {
  vi.mocked(listChallenges).mockReset();
});

describe('lista de desafíos', () => {
  it('estado y prioridad son dos columnas, no una', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'ch-1', status: 'submitted', priority: 'alta' }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByRole('table')).toBeDefined());

    expect(screen.getByRole('columnheader', { name: 'Estado' })).toBeDefined();
    expect(screen.getByRole('columnheader', { name: 'Prioridad' })).toBeDefined();

    const celdas = screen.getAllByRole('cell');
    const estado = celdas.find((c) => c.getAttribute('data-label') === 'Estado')!;
    const prioridad = celdas.find((c) => c.getAttribute('data-label') === 'Prioridad')!;
    expect(within(estado).getByText('Enviado')).toBeDefined();
    expect(within(prioridad).getByText('Alta')).toBeDefined();
    // Y la prioridad NO se cuela en la celda del estado.
    expect(within(estado).queryByText(/alta/i)).toBeNull();
  });

  it('«sin priorizar» se dice, no se deja en blanco', async () => {
    // Una celda vacía se lee como «se me olvidó cargar el dato».
    vi.mocked(listChallenges).mockResolvedValue([fila({ priority: null })]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByText('Sin priorizar')).toBeDefined());
  });

  it('publicado y cerrado no se pintan con la misma insignia', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'ch-1', title: 'Publicado', status: 'published' }),
      fila({ id: 'ch-2', title: 'Cerrado', status: 'closed' }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByText('Publicado', { selector: 'span' })).toBeDefined());

    const publicado = screen.getByText('Publicado', { selector: 'span' });
    const cerrado = screen.getByText('Cerrado', { selector: 'span' });
    expect(publicado.className).not.toBe(cerrado.className);
  });

  it('los cinco estados se nombran en castellano, ninguno cae al id crudo', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'a', status: 'draft' }),
      fila({ id: 'b', status: 'submitted' }),
      fila({ id: 'c', status: 'admissible' }),
      fila({ id: 'd', status: 'published' }),
      fila({ id: 'e', status: 'closed' }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getAllByRole('row').length).toBe(6));
    for (const texto of ['Borrador', 'Enviado', 'Admisible', 'Publicado', 'Cerrado']) {
      expect(screen.getByText(texto, { selector: 'span' })).toBeDefined();
    }
  });
});
