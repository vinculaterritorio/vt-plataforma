/**
 * La ficha pide el activo, y sólo quien lo administra corrige. Un 404 no
 * abre un formulario vacío.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FichaDeActivoPage from './page';
import { getAsset, updateAsset } from '@/services/knowledge';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'k-1' }),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    loading: false,
    session: {
      identityId: 'p-1',
      displayName: 'Ana',
      activeContext: {
        membershipId: 'm-1',
        organizationId: 'org-A',
        organizationName: 'Universidad Adventista de Chile',
        role: 'gestor_institucional',
      },
    },
  }),
}));

vi.mock('@/services/knowledge', () => ({
  getAsset: vi.fn(),
  updateAsset: vi.fn(),
}));

const leer = vi.mocked(getAsset);
const guardar = vi.mocked(updateAsset);

const activo = (over: Record<string, unknown> = {}) => ({
  id: 'k-1',
  organizationId: 'org-A',
  organizationName: 'Universidad Adventista de Chile',
  kind: 'informe',
  title: 'Cadena de frío en packing',
  summary: 'Medir al recibir.',
  visibility: 'institucional',
  status: 'borrador',
  topics: [],
  sourceType: null,
  sourceId: null,
  sourceNote: null,
  publishedAt: null,
  publishedBy: null,
  publicationRationale: null,
  retiredAt: null,
  retiredReason: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...over,
});

beforeEach(() => {
  leer.mockReset();
  guardar.mockReset();
});

describe('ficha de un activo (#426)', () => {
  it('pide el GET y el título nuevo se vuelve a leer tras el PATCH', async () => {
    leer
      .mockResolvedValueOnce(activo() as never)
      .mockResolvedValueOnce(activo({ title: 'Informe de la cadena de frío' }) as never);
    guardar.mockResolvedValue(activo({ title: 'Informe de la cadena de frío' }) as never);
    render(<FichaDeActivoPage />);

    expect(await screen.findByLabelText('Título')).toBeDefined();
    expect(leer).toHaveBeenCalledWith('k-1');
    fireEvent.change(screen.getByLabelText('Título'), {
      target: { value: 'Informe de la cadena de frío' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar la corrección' }));

    await waitFor(() => expect(guardar).toHaveBeenCalledWith('k-1', { title: 'Informe de la cadena de frío' }));
    expect(await screen.findByRole('heading', { name: 'Informe de la cadena de frío' })).toBeDefined();
    expect(leer).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/guardar no publica/i)).toBeDefined();
  });

  it('sin administrar el activo no hay formulario', async () => {
    leer.mockResolvedValue(activo({ organizationId: 'org-Z', title: 'Activo del ecosistema' }) as never);
    render(<FichaDeActivoPage />);

    expect(await screen.findByRole('heading', { name: 'Activo del ecosistema' })).toBeDefined();
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar la corrección' })).toBeNull();
  });

  it('un id ajeno o inexistente muestra el 404 y no un formulario vacío', async () => {
    leer.mockRejectedValue(new Error('Ese activo de conocimiento no existe o no está disponible.'));
    render(<FichaDeActivoPage />);

    expect(await screen.findByText(/no existe o no está disponible/)).toBeDefined();
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByText(/No hay activos/)).toBeNull();
  });

  // CONTRA de la integración (27-10): la RLS de la 0020 deja leer a todas las
  // organizaciones lo publicado al ecosistema, y el PATCH no despublica.
  it('publicado al ecosistema, dice que lo guardado lo ve todo el ecosistema', async () => {
    leer.mockResolvedValue(activo({ status: 'publicado', visibility: 'ecosistema' }) as never);
    render(<FichaDeActivoPage />);

    expect(await screen.findByText(/lo ve de inmediato todo el ecosistema/)).toBeDefined();
    expect(screen.queryByText(/Lo que guardes lo ve tu organización/)).toBeNull();
  });
});
