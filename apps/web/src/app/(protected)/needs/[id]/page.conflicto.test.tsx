/**
 * La ficha de una necesidad cuando otra persona guardó antes — B-06, #316.
 *
 * Hasta el 02-10-2026 la ficha no mandaba la versión que había leído, así que
 * dos personas con la misma necesidad abierta se pisaban: ganaba la última en
 * guardar y la otra no se enteraba. Aquí se mide el recorrido entero de quien
 * llega segundo:
 *
 *  · cada escritura (guardar, aplicar una sugerencia, convertir) lleva la
 *    versión leída;
 *  · ante el conflicto la ficha dice qué pasó y qué hacer, con foco y `role`,
 *    sin códigos, y NO toca lo que la persona escribió;
 *  · «Cargar la versión actual» enseña lo guardado sin tocar el formulario, y
 *    el siguiente guardado manda la versión NUEVA;
 *  · la persona puede quedarse con lo guardado;
 *  · aplicar una sugerencia no deja la ficha con una versión vieja (se
 *    chocaría consigo misma al guardar).
 *
 * El error del conflicto es el que el API responde de verdad, medido en
 * `apps/api/src/bloqueo-optimista-http.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import NeedDetailPage from './page';
import {
  applySuggestion,
  convertNeedToChallenge,
  getNeed,
  getNeedSuggestions,
  requestAiSuggestions,
  updateNeed,
} from '@/services/needs';
import { listChallenges } from '@/services/challenges';

expect.extend(toHaveNoViolations);

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'need-316' }),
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
  getRegiones: vi.fn(async () => [
    { codigo: '16', nombre: 'Ñuble', nombreCorto: 'Ñuble', orden: 10 },
  ]),
  getComunas: vi.fn(async () => [{ cut: '16301', nombre: 'San Carlos', region: '16' }]),
  getComunasParaCombobox: vi.fn(async () => [
    { cut: '16301', nombre: 'San Carlos', region: '16' },
  ]),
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

/*
 * El stepper de conversión tiene su propia prueba y cuatro pasos. Aquí sólo
 * importa CON QUÉ llama la ficha al servicio cuando la persona convierte, así
 * que se sustituye por un testigo de un botón.
 */
vi.mock('@/components/ConvertStepper', () => ({
  ConvertStepper: ({
    onConvert,
  }: {
    onConvert: (_d: { title: string; objective: string; scope: string }) => Promise<void>;
  }) => (
    <button
      type="button"
      onClick={() => void onConvert({ title: 'Desafío', objective: 'Objetivo', scope: 'Alcance' })}
    >
      convertir (testigo)
    </button>
  ),
}));

const LEIDA = 3;
const necesidad = {
  id: 'need-316',
  title: 'Riego tecnificado',
  description: 'texto guardado',
  originalText: 'texto guardado',
  territory: 'San Carlos',
  communeCut: '16301',
  status: 'draft',
  visibility: 'private',
  createdAt: '2026-09-29T00:00:00.000Z',
  updatedAt: '2026-09-29T00:00:00.000Z',
  version: LEIDA,
};

/** Lo que guardó la otra persona: otra descripción, una versión más. */
const vigente = { ...necesidad, description: 'lo que guardó otra persona', version: LEIDA + 1 };

/** El 409 que responde el API cuando `expectedVersion` ya no es la vigente. */
const conflicto = () =>
  Object.assign(
    new Error(
      'Otra persona cambió esta necesidad mientras la editabas y no se guardó nada. Vuelve a cargarla para ver la versión actual antes de guardar de nuevo.',
    ),
    { code: 'VT_CONFLICT', status: 409, details: [{ field: 'expectedVersion' }] },
  );

const descripcion = () => screen.getByLabelText('Descripción') as HTMLTextAreaElement;
const guardar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

/** La ficha montada, con un texto escrito y un guardado que chocó. */
async function fichaEnConflicto() {
  vi.mocked(updateNeed).mockRejectedValueOnce(conflicto());
  const vista = render(<NeedDetailPage />);
  await screen.findByLabelText('Título');
  fireEvent.change(descripcion(), { target: { value: 'lo que escribí yo' } });
  guardar();
  await screen.findByTestId('conflicto-de-version');
  return vista;
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/needs/need-316');
  vi.mocked(getNeed).mockReset().mockResolvedValue(necesidad as never);
  vi.mocked(updateNeed).mockReset().mockResolvedValue(necesidad as never);
  vi.mocked(applySuggestion).mockReset().mockResolvedValue(necesidad as never);
  vi.mocked(convertNeedToChallenge).mockReset();
  vi.mocked(requestAiSuggestions).mockReset().mockResolvedValue({ suggestions: [] });
  vi.mocked(getNeedSuggestions).mockReset().mockResolvedValue({ suggestions: [] });
  vi.mocked(listChallenges).mockReset().mockResolvedValue([]);
});

describe('ficha de necesidad · la versión leída viaja al guardar (#316)', () => {
  it('«Guardar borrador» manda la versión que la ficha leyó', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateNeed).mock.calls[0][1].expectedVersion).toBe(LEIDA);
  });

  it('tras guardar, el siguiente guardado manda la versión que devolvió la relectura', async () => {
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    vi.mocked(getNeed).mockResolvedValue({ ...necesidad, version: LEIDA + 1 } as never);
    guardar();
    await screen.findByText(/Borrador guardado/);
    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updateNeed).mock.calls[1][1].expectedVersion).toBe(LEIDA + 1);
  });
});

describe('ficha de necesidad · otra persona guardó antes (#316)', () => {
  it('dice qué pasó y qué hacer, con foco en el aviso, y conserva lo escrito', async () => {
    await fichaEnConflicto();

    const aviso = screen.getByRole('alert');
    expect(aviso.textContent).toContain('Otra persona cambió esta necesidad mientras la editabas');
    expect(aviso.textContent).toContain('No se guardó nada y tu texto sigue en el formulario');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('conflicto-de-version')),
    );

    // Lo escrito sigue en el formulario, y no se relee la necesidad por su cuenta.
    expect(descripcion().value).toBe('lo que escribí yo');
    expect(getNeed).toHaveBeenCalledTimes(1);
    // No es un rechazo de campo: ninguno queda marcado.
    expect(descripcion().getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByText(/Borrador guardado/)).toBeNull();
  });

  it('no enseña códigos ni nombres internos', async () => {
    await fichaEnConflicto();
    expect(document.body.textContent).not.toMatch(/VT_CONFLICT|expectedVersion|\b409\b/);
  });

  it('axe sin violaciones con el aviso a la vista', async () => {
    const { container } = await fichaEnConflicto();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('«Cargar la versión actual» enseña lo guardado SIN tocar el formulario', async () => {
    await fichaEnConflicto();
    vi.mocked(getNeed).mockResolvedValue(vigente as never);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));

    const estado = await screen.findByText('Esta es la versión que quedó guardada');
    const caja = estado.closest('[role="status"]')!;
    expect(caja.textContent).toContain('lo que guardó otra persona');
    expect(descripcion().value).toBe('lo que escribí yo');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('conflicto-de-version')),
    );
    expect(await axe(document.body)).toHaveNoViolations();
  });

  it('tras cargar, «Guardar borrador» manda MI texto con la versión NUEVA', async () => {
    await fichaEnConflicto();
    vi.mocked(getNeed).mockResolvedValue(vigente as never);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));
    await screen.findByText('Esta es la versión que quedó guardada');

    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(2));
    const [, cuerpo] = vi.mocked(updateNeed).mock.calls[1];
    expect(cuerpo.expectedVersion).toBe(LEIDA + 1);
    expect(cuerpo.description).toBe('lo que escribí yo');
    // Guardado: el aviso se va.
    await waitFor(() => expect(screen.queryByTestId('conflicto-de-version')).toBeNull());
  });

  it('«Descartar mi texto y usar la versión guardada» pone lo guardado en el formulario', async () => {
    await fichaEnConflicto();
    vi.mocked(getNeed).mockResolvedValue(vigente as never);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));
    await screen.findByText('Esta es la versión que quedó guardada');

    fireEvent.click(
      screen.getByRole('button', { name: 'Descartar mi texto y usar la versión guardada' }),
    );
    expect(descripcion().value).toBe('lo que guardó otra persona');
    expect(screen.queryByTestId('conflicto-de-version')).toBeNull();
    // El botón pulsado desapareció: el foco no cae en BODY.
    expect(document.activeElement).toBe(screen.getByLabelText('Título'));
    expect(screen.getByText(/Se cargó la versión guardada/)).toBeTruthy();
  });

  it('si no se puede leer la versión vigente, lo dice y lo escrito sigue ahí', async () => {
    await fichaEnConflicto();
    vi.mocked(getNeed).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));
    await screen.findByText(/No se pudo cargar la versión actual\. No se pudo conectar/);
    expect(descripcion().value).toBe('lo que escribí yo');
    expect(screen.getByRole('button', { name: 'Cargar la versión actual' })).toBeTruthy();
  });

  it('el otro 409 («ya no está en borrador») sigue siendo un error, no este aviso', async () => {
    vi.mocked(updateNeed).mockRejectedValueOnce(
      Object.assign(new Error('Esta necesidad ya no está en borrador y no puede editarse.'), {
        code: 'VT_CONFLICT',
        status: 409,
        details: [],
      }),
    );
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('ya no está en borrador');
    expect(screen.queryByTestId('conflicto-de-version')).toBeNull();
  });
});

describe('ficha de necesidad · aplicar una sugerencia y convertir (#316)', () => {
  const sugerencia = {
    suggestionId: 'sug-1',
    kind: 'Síntesis del problema',
    text: 'Redacción del asistente.',
    field: 'description',
    destino: { entidad: 'need', campo: 'description' },
    disposition: null,
  };

  async function fichaConSugerencia() {
    vi.mocked(getNeedSuggestions).mockResolvedValue({ suggestions: [sugerencia] } as never);
    render(<NeedDetailPage />);
    await screen.findByRole('heading', { level: 3, name: 'Redacción propuesta' });
  }

  it('aplicar manda la versión leída, y el guardado siguiente la que devolvió aplicar', async () => {
    vi.mocked(applySuggestion).mockResolvedValue({
      ...necesidad,
      description: sugerencia.text,
      version: LEIDA + 1,
    } as never);
    await fichaConSugerencia();
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() =>
      expect(applySuggestion).toHaveBeenCalledWith(
        'need-316',
        'sug-1',
        sugerencia.text,
        'applied',
        LEIDA,
      ),
    );
    await waitFor(() => expect(descripcion().value).toBe(sugerencia.text));

    // Sin esto la ficha guardaría con la versión vieja y chocaría consigo misma.
    guardar();
    await waitFor(() => expect(updateNeed).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateNeed).mock.calls[0][1].expectedVersion).toBe(LEIDA + 1);
  });

  it('si aplicar choca, la ficha pinta el aviso y la sugerencia sigue disponible', async () => {
    vi.mocked(applySuggestion).mockRejectedValue(conflicto());
    await fichaConSugerencia();
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

    const aviso = await screen.findByTestId('conflicto-de-version');
    expect(aviso.textContent).toContain('Otra persona cambió esta necesidad');
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    expect(descripcion().value).toBe('texto guardado');
    expect(screen.getByRole('heading', { level: 3, name: 'Redacción propuesta' })).toBeTruthy();
  });

  it('convertir manda la versión de la necesidad que la persona tiene delante', async () => {
    vi.mocked(convertNeedToChallenge).mockResolvedValue({ id: 'ch-1', title: 'Desafío' } as never);
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByText('convertir (testigo)'));
    await waitFor(() => expect(convertNeedToChallenge).toHaveBeenCalledTimes(1));
    expect(vi.mocked(convertNeedToChallenge).mock.calls[0]).toEqual([
      'need-316',
      { title: 'Desafío', objective: 'Objetivo', scope: 'Alcance', expectedVersion: LEIDA },
    ]);
  });

  it('si convertir choca, no se convierte y la ficha pinta el aviso', async () => {
    vi.mocked(convertNeedToChallenge).mockRejectedValue(conflicto());
    render(<NeedDetailPage />);
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByText('convertir (testigo)'));
    const aviso = await screen.findByTestId('conflicto-de-version');
    expect(aviso.textContent).toContain('Otra persona cambió esta necesidad');
    expect(screen.queryByText(/Desafío creado en borrador/)).toBeNull();
  });
});
