/**
 * La ficha de un desafío cuando otra persona guardó antes — B-06, #316.
 *
 * El mismo recorrido que en la necesidad (`needs/[id]/page.conflicto.test.tsx`):
 * el guardado del borrador lleva la versión leída; ante el conflicto la ficha
 * dice qué pasó y qué hacer, con foco y `role`, sin códigos y sin tocar lo
 * escrito; tras cargar la versión vigente, el guardado manda la NUEVA.
 *
 * El error del conflicto es el que el API responde de verdad, medido en
 * `apps/api/src/bloqueo-optimista-http.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import ChallengeDetailPage from './page';
import { getChallenge, updateChallenge } from '@/services/challenges';

expect.extend(toHaveNoViolations);

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'ch-316' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/challenges', () => ({
  getChallenge: vi.fn(),
  updateChallenge: vi.fn(),
  challengePriorityLabel: (p: string | null) => (p ? p : 'Sin priorizar'),
}));

vi.mock('@/services/projects', () => ({
  listProjects: vi.fn(async () => ({ proyectos: [], total: 0 })),
  createProject: vi.fn(),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        organizationId: 'org-1',
        organizationName: 'UnACh',
        role: 'gestor_institucional',
      },
      platformAdmin: false,
    },
  }),
}));

// De otros módulos, con sus propias pruebas y sus propias llamadas al API.
vi.mock('@/components/ChallengeMatching', () => ({ ChallengeMatching: () => null }));
vi.mock('@/components/ChallengeLifecycle', () => ({ ChallengeLifecycle: () => null }));
vi.mock('@/components/SubjectFundingPrescreens', () => ({ SubjectFundingPrescreens: () => null }));
vi.mock('@/services/needs', () => ({ getNeed: vi.fn() }));
vi.mock('@/services/documents', () => ({
  listNeedDocuments: vi.fn(),
  downloadNeedDocument: vi.fn(),
}));

const LEIDA = 5;
const desafio = {
  id: 'ch-316',
  title: 'Pérdidas de agua en canales de riego',
  objective: 'objetivo guardado',
  scope: 'Comuna de San Carlos',
  status: 'draft',
  visibility: 'private',
  needId: null,
  priority: null,
  infoRequest: null,
  version: LEIDA,
};

/** Lo que guardó la otra persona: otro objetivo, una versión más. */
const vigente = { ...desafio, objective: 'lo que guardó otra persona', version: LEIDA + 1 };

/** El 409 que responde el API cuando `expectedVersion` ya no es la vigente. */
const conflicto = () =>
  Object.assign(
    new Error(
      'Otra persona cambió este desafío mientras lo editabas y no se guardó nada. Vuelve a cargarlo para ver la versión actual antes de guardar de nuevo.',
    ),
    { code: 'VT_CONFLICT', status: 409, details: [{ field: 'expectedVersion' }] },
  );

const objetivo = () => screen.getByLabelText('Objetivo') as HTMLTextAreaElement;
const guardar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

async function fichaEnConflicto() {
  vi.mocked(updateChallenge).mockRejectedValueOnce(conflicto());
  const vista = render(<ChallengeDetailPage />);
  await screen.findByLabelText('Título');
  fireEvent.change(objetivo(), { target: { value: 'lo que escribí yo' } });
  guardar();
  await screen.findByTestId('conflicto-de-version');
  return vista;
}

beforeEach(() => {
  vi.mocked(getChallenge).mockReset().mockResolvedValue(desafio as never);
  vi.mocked(updateChallenge).mockReset().mockResolvedValue(desafio as never);
});

describe('ficha de desafío · la versión leída viaja al guardar (#316)', () => {
  it('«Guardar borrador» manda la versión que la ficha leyó', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    guardar();
    await waitFor(() => expect(updateChallenge).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateChallenge).mock.calls[0]).toEqual([
      'ch-316',
      {
        title: desafio.title,
        objective: desafio.objective,
        scope: desafio.scope,
        expectedVersion: LEIDA,
      },
    ]);
  });
});

describe('ficha de desafío · otra persona guardó antes (#316)', () => {
  it('dice qué pasó y qué hacer, con foco en el aviso, y conserva lo escrito', async () => {
    await fichaEnConflicto();
    const aviso = screen.getByRole('alert');
    expect(aviso.textContent).toContain('Otra persona cambió este desafío mientras lo editabas');
    expect(aviso.textContent).toContain('No se guardó nada y tu texto sigue en el formulario');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('conflicto-de-version')),
    );
    expect(objetivo().value).toBe('lo que escribí yo');
    expect(getChallenge).toHaveBeenCalledTimes(1);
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

  it('tras «Cargar la versión actual» enseña lo guardado, conserva lo escrito y guarda con la versión NUEVA', async () => {
    await fichaEnConflicto();
    vi.mocked(getChallenge).mockResolvedValue(vigente as never);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));

    const estado = await screen.findByText('Esta es la versión que quedó guardada');
    expect(estado.closest('[role="status"]')!.textContent).toContain('lo que guardó otra persona');
    expect(objetivo().value).toBe('lo que escribí yo');

    guardar();
    await waitFor(() => expect(updateChallenge).toHaveBeenCalledTimes(2));
    const [, cuerpo] = vi.mocked(updateChallenge).mock.calls[1];
    expect(cuerpo.expectedVersion).toBe(LEIDA + 1);
    expect(cuerpo.objective).toBe('lo que escribí yo');
    await waitFor(() => expect(screen.queryByTestId('conflicto-de-version')).toBeNull());
  });

  it('«Descartar mi texto y usar la versión guardada» pone lo guardado en los campos', async () => {
    await fichaEnConflicto();
    vi.mocked(getChallenge).mockResolvedValue(vigente as never);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));
    await screen.findByText('Esta es la versión que quedó guardada');
    fireEvent.click(
      screen.getByRole('button', { name: 'Descartar mi texto y usar la versión guardada' }),
    );
    expect(objetivo().value).toBe('lo que guardó otra persona');
    expect(screen.queryByTestId('conflicto-de-version')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Título'));
  });

  it('si la versión vigente ya salió de borrador, no promete un guardado', async () => {
    await fichaEnConflicto();
    vi.mocked(getChallenge).mockResolvedValue({ ...vigente, status: 'submitted' } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Cargar la versión actual' }));
    const estado = await screen.findByText('Esta es la versión que quedó guardada');
    const caja = estado.closest('[role="status"]')!;
    expect(caja.textContent).toContain('Este desafío ya no admite cambios');
    expect(caja.textContent).not.toContain('Si guardas ahora');
    expect(objetivo().value).toBe('lo que escribí yo');
  });

  it('el otro 409 («ya no está en borrador») sigue siendo un error, no este aviso', async () => {
    vi.mocked(updateChallenge).mockRejectedValueOnce(
      Object.assign(new Error('Sólo un desafío en borrador puede editarse en VS-01.'), {
        code: 'VT_CONFLICT',
        status: 409,
        details: [],
      }),
    );
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('Sólo un desafío en borrador');
    expect(screen.queryByTestId('conflicto-de-version')).toBeNull();
  });
});
