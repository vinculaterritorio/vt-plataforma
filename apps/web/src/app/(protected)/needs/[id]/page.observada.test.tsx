/**
 * #355 (interina I-29) · La ficha de una necesidad OBSERVADA por el gobierno
 * regional.
 *
 * El API manda la ficha mínima (`NeedObservada`): título, estado y región. Lo
 * que se mide:
 *  1. Se ve eso y nada más, con la marca «Observada · sólo lectura».
 *  2. Ni edición, ni asistente de IA, ni conversión, ni documentos, ni
 *     historial: ni se ofrecen ni se PIDEN al API (que los niega).
 *  3. No dice de quién es: la ficha mínima no lo trae.
 *  4. Lo decide `observada` del servidor. Con el mismo rol —uno que sí edita lo
 *     suyo— y una ajena sin `observada`, la ficha sigue pidiendo documentos
 *     (control: la regla no sale del rol ni del tipo).
 *  5. axe sin violaciones.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import NeedDetailPage from './page';
import { getNeed, getNeedSuggestions, requestAiSuggestions } from '@/services/needs';
import { listNeedDocuments } from '@/services/documents';
import { getAuditLog } from '@/services/audit';
import { listChallenges } from '@/services/challenges';

expect.extend(toHaveNoViolations);

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'need-355' }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/services/needs', () => ({
  getNeed: vi.fn(),
  updateNeed: vi.fn(),
  applySuggestion: vi.fn(),
  convertNeedToChallenge: vi.fn(),
  requestAiSuggestions: vi.fn(),
  getNeedSuggestions: vi.fn(),
}));
vi.mock('@/services/audit', () => ({ getAuditLog: vi.fn(async () => []) }));
vi.mock('@/services/challenges', () => ({ listChallenges: vi.fn(async () => []) }));
vi.mock('@/services/documents', () => ({
  attachNeedDocument: vi.fn(),
  downloadNeedDocument: vi.fn(),
  listNeedDocuments: vi.fn(async () => []),
}));
vi.mock('@/services/territorio', () => ({
  getRegiones: vi.fn(async () => []),
  getComunas: vi.fn(async () => []),
  getComunasParaCombobox: vi.fn(async () => []),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        organizationId: 'org-gore',
        organizationName: 'Gobierno Regional de Ñuble',
        role: 'representante_empresarial',
      },
      platformAdmin: false,
    },
  }),
}));
vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => 'clave-1' }));

/** Exactamente lo que manda el API (gobierno-regional-observa-http.test.ts, G2). */
const OBSERVADA = {
  id: 'need-355',
  title: 'Frío para el frigorífico',
  status: 'converted',
  region: 'Ñuble',
  observada: true,
  ownedByActiveOrganization: false,
};

beforeEach(() => {
  vi.mocked(getNeed).mockReset();
  vi.mocked(listNeedDocuments).mockClear();
  vi.mocked(getAuditLog).mockClear();
  vi.mocked(listChallenges).mockClear();
  vi.mocked(getNeedSuggestions).mockClear();
  vi.mocked(requestAiSuggestions).mockClear();
});

describe('#355 · la ficha de una necesidad observada', () => {
  it('enseña título, estado y región, con la marca, y nada más', async () => {
    vi.mocked(getNeed).mockResolvedValue(OBSERVADA as never);
    render(<NeedDetailPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Frío para el frigorífico' })).toBeTruthy();
    expect(screen.getByText('Observada · sólo lectura')).toBeTruthy();
    const bloque = screen.getByRole('region', { name: 'Lo que se puede leer' });
    const terminos = [...bloque.querySelectorAll('dt')].map((d) => d.textContent);
    expect(terminos).toEqual(['Título', 'Estado', 'Región']);
    expect(bloque.textContent).toContain('Ñuble');
    expect(document.body.textContent).toMatch(/Sólo lectura\./);
    expect(document.body.textContent).toMatch(/su texto, sus documentos y su historial no se muestran/);
    expect(document.body.textContent).not.toMatch(/Invalid Date|Descripción|Documentos adjuntos|Historial/);
  });

  it('no ofrece ningún control de escritura ni de IA, y no dice de quién es', async () => {
    vi.mocked(getNeed).mockResolvedValue(OBSERVADA as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Frío para el frigorífico' });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.body.textContent).not.toMatch(/La registró|Otra organización|asistente/i);
  });

  it('no pide documentos, historial, desafíos ni sugerencias al API', async () => {
    vi.mocked(getNeed).mockResolvedValue(OBSERVADA as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Frío para el frigorífico' });
    expect(listNeedDocuments).not.toHaveBeenCalled();
    expect(getAuditLog).not.toHaveBeenCalled();
    expect(listChallenges).not.toHaveBeenCalled();
    expect(getNeedSuggestions).not.toHaveBeenCalled();
    expect(requestAiSuggestions).not.toHaveBeenCalled();
  });

  it('control: una ajena SIN `observada` sigue en su lectura de siempre (pide documentos, sin marca)', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...OBSERVADA,
      observada: undefined,
      description: 'texto',
      originalText: null,
      visibility: 'private',
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      version: 1,
      organizationName: 'Agrícola del Itata SpA',
    } as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Frío para el frigorífico' });
    expect(listNeedDocuments).toHaveBeenCalled();
    expect(screen.queryByText('Observada · sólo lectura')).toBeNull();
  });

  it('axe sin violaciones', async () => {
    vi.mocked(getNeed).mockResolvedValue(OBSERVADA as never);
    const { container } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Frío para el frigorífico' });
    expect(await axe(container)).toHaveNoViolations();
  });
});
