/**
 * #219 en la ficha de una necesidad: cuando el servidor rechaza un campo por
 * traer etiquetas HTML, la persona se entera y sabe cuál es.
 *
 * Medido por QA en 390 px sobre dd01932: el aviso `role="alert"` quedaba a
 * y=-387, fuera de la pantalla, y el foco caía en BODY. Con lector de pantalla
 * o sólo teclado no había forma de saber que no se había guardado nada.
 *
 * Se mide lo que cambia para esa persona: el aviso recibe el foco y el campo
 * que nombra `error.details[0].field` queda `aria-invalid`, y los otros no.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import NeedDetailPage from './page';
import { getNeed, updateNeed } from '@/services/needs';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'need-219' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/needs', () => ({
  getNeed: vi.fn(),
  updateNeed: vi.fn(),
  applySuggestion: vi.fn(),
  convertNeedToChallenge: vi.fn(),
  requestAiSuggestions: vi.fn(),
}));

vi.mock('@/services/audit', () => ({ getAuditLog: vi.fn(async () => []) }));
vi.mock('@/services/documents', () => ({
  attachNeedDocument: vi.fn(),
  downloadNeedDocument: vi.fn(),
  listNeedDocuments: vi.fn(async () => []),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'Agrícola Las Vegas',
        role: 'representante_empresarial',
      },
      platformAdmin: false,
    },
  }),
}));

vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => 'clave-1' }));

const necesidad = {
  id: 'need-219',
  title: 'Riego tecnificado',
  description: 'texto',
  originalText: 'texto',
  territory: 'San Carlos',
  status: 'draft',
  visibility: 'private',
  createdAt: '2026-09-29T00:00:00.000Z',
  updatedAt: '2026-09-29T00:00:00.000Z',
};

const rechazo = (field: string) =>
  Object.assign(
    new Error(
      'El campo «territorio» trae etiquetas HTML o código (por ejemplo «<img», «<script» o «javascript:») y no se guardó nada. Escríbelo como texto, sin esas marcas, y vuelve a guardar.',
    ),
    { code: 'VT_VALIDATION_FAILED', status: 400, details: [{ field }] },
  );

describe('ficha de necesidad: rechazo del servidor por marcas HTML (#219)', () => {
  beforeEach(() => {
    vi.mocked(getNeed).mockResolvedValue(necesidad as never);
    vi.mocked(updateNeed).mockReset();
  });

  it('el aviso recibe el foco y SÓLO el campo rechazado queda aria-invalid', async () => {
    vi.mocked(updateNeed).mockRejectedValue(rechazo('territory'));
    render(<NeedDetailPage />);
    const territorio = await screen.findByLabelText('Territorio');
    fireEvent.change(territorio, { target: { value: '<img src=x onerror=alert(1)>' } });
    fireEvent.click(screen.getByRole('button', { name: /guardar borrador/i }));

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('no se guardó nada');
    await waitFor(() => expect(document.activeElement).toBe(aviso));

    expect(screen.getByLabelText('Territorio').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Título').getAttribute('aria-invalid')).toBe('false');
  });

  it('un error sin campo no marca ninguno, pero el aviso igual recibe el foco', async () => {
    vi.mocked(updateNeed).mockRejectedValue(new Error('No se pudo guardar.'));
    render(<NeedDetailPage />);
    await screen.findByLabelText('Territorio');
    fireEvent.click(screen.getByRole('button', { name: /guardar borrador/i }));
    const aviso = await screen.findByRole('alert');
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    expect(screen.getByLabelText('Territorio').getAttribute('aria-invalid')).toBe('false');
  });
});
