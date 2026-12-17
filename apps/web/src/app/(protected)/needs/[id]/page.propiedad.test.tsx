/**
 * #329 · De quién es la necesidad lo dice el servidor, y la ficha FALLA CERRADO.
 *
 * Hasta esta issue la ficha leía «`ownedByActiveOrganization` ausente = propia»:
 * con un API que no mandara el campo, una universidad habría visto el
 * formulario, el asistente y la conversión sobre una necesidad de una empresa.
 * El API lo habría negado todo (404 o 403), pero la pantalla lo ofrecía.
 *
 * Tres casos, con la MISMA persona y el MISMO rol —uno que sí edita lo suyo—,
 * para que lo único que cambie sea lo que dice el contrato:
 *
 *   `true`    → propia: formulario, asistente y conversión.
 *   `false`   → ajena: sólo lectura, con sus documentos descargables.
 *   ausente   → sin confirmar: sólo lectura, sin documentos, y se dice por qué.
 *
 * «Sólo lectura» (concilio del 13-10-2026): sin edición, sin panel de IA —ni en
 * consulta: mandaría texto ajeno al proveedor—, sin conversión y sin historial.
 * Tampoco se PIDE nada de eso al API.
 *
 * Segunda ronda del concilio. D1: los documentos de una necesidad AJENA se
 * listan y se descargan, y no se suben ni se borran. D2 (interina): el API
 * manda `originalText: null` a quien lee por región, y la ficha dice que aquí
 * no se muestra (texto neutro: `null` también es «no tiene texto original»).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import NeedDetailPage from './page';
import {
  convertNeedToChallenge,
  getNeed,
  getNeedSuggestions,
  requestAiSuggestions,
  updateNeed,
} from '@/services/needs';
import { attachNeedDocument, downloadNeedDocument, listNeedDocuments } from '@/services/documents';
import { getAuditLog } from '@/services/audit';
import { listChallenges } from '@/services/challenges';

expect.extend(toHaveNoViolations);

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'need-329' }),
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
  getRegiones: vi.fn(async () => [{ codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 }]),
  getComunas: vi.fn(async () => [{ cut: '16301', nombre: 'San Carlos', region: '16' }]),
  getComunasParaCombobox: vi.fn(async () => [{ cut: '16301', nombre: 'San Carlos', region: '16' }]),
  getSectoresDelCanal: vi.fn(async () => [{ code: 'agro', name: 'Agroindustria' }]),
}));

/*
 * El rol es uno que SÍ edita y estructura lo propio. Así la prueba no pasa por
 * casualidad: si la ficha decidiera por el rol, ofrecería todo en los tres casos.
 */
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'Universidad del Bío-Bío',
        role: 'representante_empresarial',
      },
      platformAdmin: false,
    },
  }),
}));
vi.mock('@/contexts/clave-de-contexto', () => ({ useClaveDeContexto: () => 'clave-1' }));

const base = {
  id: 'need-329',
  title: 'Riego tecnificado',
  description: 'Los productores pierden agua por riego tendido.',
  originalText: 'Los productores pierden agua por riego tendido.',
  territory: 'San Carlos',
  status: 'structured',
  visibility: 'private',
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  version: 4,
};

const DOCUMENTO = {
  id: 'd-1',
  fileName: 'informe.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 2048,
  createdAt: 'x',
};

beforeEach(() => {
  vi.mocked(getNeed).mockReset();
  vi.mocked(updateNeed).mockReset();
  vi.mocked(convertNeedToChallenge).mockReset();
  vi.mocked(requestAiSuggestions).mockReset();
  vi.mocked(getNeedSuggestions).mockReset().mockResolvedValue({ suggestions: [] });
  vi.mocked(getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(listChallenges).mockReset().mockResolvedValue([]);
  vi.mocked(attachNeedDocument).mockReset();
  vi.mocked(downloadNeedDocument).mockReset().mockResolvedValue(undefined as never);
  // El servidor tiene un documento: se mide quién lo pide y quién no.
  vi.mocked(listNeedDocuments).mockReset().mockResolvedValue([DOCUMENTO] as never);
});

const textoDe = (container: HTMLElement) => (container.textContent ?? '').replace(/\s+/g, ' ');

/**
 * Lo que ninguna lectura que no sea de la dueña puede ofrecer ni pedir.
 * `documentos`: si esa lectura los muestra (la ajena, D1) o no (sin confirmar).
 */
async function esSoloLectura({ documentos }: { documentos: boolean }) {
  // Edición: ni campos, ni guardar; y de documentos, ni subir ni borrar.
  expect(screen.queryAllByRole('textbox'), 'campos de texto').toHaveLength(0);
  expect(screen.queryByRole('button', { name: /guardar|adjuntar|subir|quitar|eliminar|borrar/i })).toBeNull();
  expect(document.querySelector('input[type="file"]'), 'selector de archivo').toBeNull();
  // Panel de IA: ni el paso ni su botón, ni «Aplicar».
  expect(screen.queryByText(/Paso 1|Paso 2|Paso 3/)).toBeNull();
  expect(screen.queryByRole('button', { name: /asistente|revis|estructur|aplicar|descartar/i })).toBeNull();
  // Conversión.
  expect(screen.queryByRole('button', { name: /convert/i })).toBeNull();
  expect(screen.queryByRole('link', { name: /desafío/i })).toBeNull();
  if (documentos) {
    // D1: se listan y se descargan. Lo único accionable de la ficha.
    expect(await screen.findByRole('button', { name: 'Descargar informe.pdf' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Documentos' })).toBeDefined();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Descargar informe.pdf',
    ]);
    expect(listNeedDocuments, 'documentos').toHaveBeenCalledWith('need-329');
  } else {
    // Ni la lista, ni la descarga, ni el encabezado; y no se piden.
    expect(screen.queryByRole('button', { name: /descargar/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Documentos' })).toBeNull();
    expect(screen.queryByText('informe.pdf')).toBeNull();
    expect(listNeedDocuments, 'documentos').not.toHaveBeenCalled();
  }
  expect(attachNeedDocument, 'subir un documento').not.toHaveBeenCalled();
  // Historial.
  expect(screen.queryByRole('heading', { name: 'Historial' })).toBeNull();
  // Y nada de eso se le pide al API: lo negaría.
  expect(getAuditLog, 'historial').not.toHaveBeenCalled();
  expect(getNeedSuggestions, 'sugerencias').not.toHaveBeenCalled();
  expect(requestAiSuggestions, 'asistente').not.toHaveBeenCalled();
  expect(listChallenges, 'desafíos').not.toHaveBeenCalled();
  expect(updateNeed).not.toHaveBeenCalled();
  expect(convertNeedToChallenge).not.toHaveBeenCalled();
}

describe('#329 · ficha: sólo `true` explícito habilita edición, IA y conversión', () => {
  it('PROPIA (`true`): formulario, asistente y conversión, con sus documentos', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...base,
      organizationName: 'Universidad del Bío-Bío',
      ownedByActiveOrganization: true,
    } as never);
    render(<NeedDetailPage />);
    expect(await screen.findByLabelText('Título')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDefined();
    expect(screen.getByText('Paso 2')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Empezar la conversión' })).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Historial' })).toBeDefined();
    expect(listNeedDocuments).toHaveBeenCalledWith('need-329');
    expect(getAuditLog).toHaveBeenCalledWith('need', 'need-329');
  });

  it('AJENA (`false`): sólo lectura, dice de quién es, y sus documentos se listan y se descargan', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...base,
      status: 'converted',
      organizationName: 'Agrícola del Itata SpA',
      ownedByActiveOrganization: false,
    } as never);
    const { container } = render(<NeedDetailPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' })).toBeDefined();
    const texto = textoDe(container);
    expect(texto).toContain('Sólo lectura.');
    expect(texto).toContain('La registró Agrícola del Itata SpA.');
    expect(texto).toContain('Desde Universidad del Bío-Bío se puede leer; no se puede modificar.');
    // Se LEE entera.
    expect(texto).toContain('Los productores pierden agua por riego tendido.');
    expect(texto).toContain('San Carlos');
    // Nada de lo que se le dice a la dueña: aquí sería falso.
    expect(texto).not.toMatch(/Guardar no publica|Visibilidad:|solo tu organización/i);
    await esSoloLectura({ documentos: true });
  });

  it('AJENA con `originalText: null` (lo que manda el API a quien lee por región): dice que aquí no se muestra', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...base,
      status: 'converted',
      originalText: null,
      organizationName: 'Agrícola del Itata SpA',
      ownedByActiveOrganization: false,
    } as never);
    const { container } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' });
    const texto = textoDe(container);
    expect(texto).toContain('Texto con el que se registró');
    expect(texto).toContain('Aquí no se muestra el texto con el que se registró la necesidad.');
    // Neutro (H4): no afirma que exista ni que alguien más lo vea.
    expect(texto).not.toMatch(/no se comparte|lo ve sólo/i);
    // Ni un hueco ni un «sin texto», que se leería como que la empresa no escribió nada.
    expect(texto).not.toMatch(/sin texto|no hay texto/i);
  });

  it('AJENA con texto original (quien revisa la admisibilidad lo recibe): lo muestra, y no pone el aviso', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...base,
      status: 'converted',
      originalText: 'se nos pudre la fruta',
      organizationName: 'Agrícola del Itata SpA',
      ownedByActiveOrganization: false,
    } as never);
    const { container } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' });
    const texto = textoDe(container);
    expect(texto).toContain('se nos pudre la fruta');
    expect(texto).not.toMatch(/no se muestra/);
  });

  it('AJENA: si los documentos no se pueden leer, lo dice y deja reintentar; no lo disfraza de «no tiene»', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...base,
      status: 'converted',
      organizationName: 'Agrícola del Itata SpA',
      ownedByActiveOrganization: false,
    } as never);
    vi.mocked(listNeedDocuments).mockRejectedValue(new Error('caído'));
    const { container } = render(<NeedDetailPage />);
    expect(await screen.findByText(/No se pudieron leer los documentos de esta necesidad/)).toBeDefined();
    expect(container.textContent).not.toMatch(/no tiene documentos adjuntos/);
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeDefined();
  });

  it('CAMPO AUSENTE: sólo lectura, sin documentos; no se supone que sea propia', async () => {
    // Un API que no manda el campo. Antes de #329 esto abría el formulario.
    vi.mocked(getNeed).mockResolvedValue({ ...base } as never);
    const { container } = render(<NeedDetailPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' })).toBeDefined();
    const texto = textoDe(container);
    expect(texto).toContain('Sólo lectura.');
    // Dice qué pasó y qué hacer, sin afirmar de quién es.
    expect(texto).toContain('No se pudo confirmar que esta necesidad sea de Universidad del Bío-Bío');
    expect(texto).toMatch(/Recarga la página/);
    expect(texto).not.toMatch(/La registró/);
    expect(texto).toContain('Los productores pierden agua por riego tendido.');
    // Sin confirmar tampoco se pone el aviso del texto original.
    expect(texto).not.toMatch(/no se muestra/);
    await esSoloLectura({ documentos: false });
  });

  it('CAMPO AUSENTE con nombre de organización: lo nombra, y sigue sin ofrecer nada', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...base,
      organizationName: 'Agrícola del Itata SpA',
    } as never);
    const { container } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' });
    expect(textoDe(container)).toContain('Agrícola del Itata SpA');
    await esSoloLectura({ documentos: false });
  });

  it('`null` o un valor que no es booleano tampoco es «propia»', async () => {
    vi.mocked(getNeed).mockResolvedValue({ ...base, ownedByActiveOrganization: null } as never);
    const { unmount } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' });
    await esSoloLectura({ documentos: false });
    unmount();

    vi.mocked(getNeed).mockResolvedValue({ ...base, ownedByActiveOrganization: 'true' } as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' });
    await esSoloLectura({ documentos: false });
  });

  it('teclado: en la ficha ajena lo único que se alcanza tabulando es la descarga', async () => {
    vi.mocked(getNeed).mockResolvedValue({
      ...base,
      status: 'converted',
      organizationName: 'Agrícola del Itata SpA',
      ownedByActiveOrganization: false,
    } as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' });
    const descarga = await screen.findByRole('button', { name: 'Descargar informe.pdf' });
    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(descarga);
    await user.keyboard('{Enter}');
    expect(downloadNeedDocument).toHaveBeenCalledWith('need-329', DOCUMENTO);
    // Y nada más en el orden de tabulación: la ficha se lee.
    await user.tab();
    expect(document.activeElement).toBe(document.body);
    expect(document.querySelectorAll('[tabindex]')).toHaveLength(0);
  });

  it.each([
    ['ajena', { ownedByActiveOrganization: false, organizationName: 'Agrícola del Itata SpA' }],
    ['sin confirmar', {}],
  ])('pasa axe (%s)', async (_caso, extra) => {
    vi.mocked(getNeed).mockResolvedValue({ ...base, status: 'converted', ...extra } as never);
    const { container } = render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Riego tecnificado' });
    expect(await axe(container)).toHaveNoViolations();
  });
});
