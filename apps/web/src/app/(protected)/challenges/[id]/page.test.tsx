/**
 * VT-M13-RF-005 en la ficha de un DESAFÍO.
 *
 * El requisito dice «matching con empresas, proyectos o desafíos» y hasta hoy
 * un desafío no se podía pre-evaluar por ninguna vía del producto: el API lo
 * aceptaba (`subjectType: "challenge"`) y no había pantalla. Aquí es donde la
 * pregunta tiene sentido —«¿esto encaja con alguna convocatoria?»— y es la
 * misma razón por la que M04 vive en esta ficha y no en otra.
 *
 * Lo que se mide, y por los dos lados:
 *
 *  1. La sección se monta con ESTE desafío como sujeto: tipo `challenge` e id
 *     del desafío de la ruta. El lado que caza el defecto: no se monta con
 *     `project`, que es lo que estaba escrito a mano en el único sitio que lo
 *     montaba.
 *  2. Se monta aunque el desafío ya no sea borrador. Estimar no es editar: la
 *     ficha bloquea los campos cuando el desafío sale de borrador, y un desafío
 *     publicado es justamente el que más se va a pre-evaluar. Si la sección
 *     colgara del mismo `locked`, el requisito se cumpliría sólo mientras nadie
 *     publicara nada.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ChallengeDetailPage from './page';
import { getChallenge } from '@/services/challenges';
import { listProjects } from '@/services/projects';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'ch-77' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/challenges', () => ({
  getChallenge: vi.fn(),
  updateChallenge: vi.fn(),
  // M03. La ficha nombra la prioridad al lado de la visibilidad; el mapa es
  // presentación pura y se deja pasar tal cual para no fingirlo.
  challengePriorityLabel: (p: string | null) => (p ? p : 'Sin priorizar'),
}));

vi.mock('@/services/projects', () => ({
  // La forma REAL del servicio: `{ proyectos, total }`. Hasta #310 este doble
  // devolvía `[]`, la página reventaba al desestructurarlo y su
  // `.catch(() => [])` lo tapaba: la suite pasaba sobre un fallo.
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

// M04 vive en esta ficha y es de otro módulo: aquí sólo estorbaría con sus
// propias llamadas al API.
vi.mock('@/components/ChallengeMatching', () => ({ ChallengeMatching: () => null }));

// M03 vive en su propio componente y tiene su propia prueba
// (ChallengeLifecycle.test.tsx). Aquí sólo estorbaría con sus llamadas al API.
vi.mock('@/components/ChallengeLifecycle', () => ({ ChallengeLifecycle: () => null }));

/**
 * La sección de M13 se sustituye por un testigo que escribe las props con las
 * que la montaron. Lo que este archivo tiene que probar es de qué SUJETO
 * cuelga, no lo que la sección pinta —eso ya lo mide
 * SubjectFundingPrescreens.test.tsx contra el servicio de verdad—.
 */
vi.mock('@/components/SubjectFundingPrescreens', () => ({
  SubjectFundingPrescreens: ({
    subjectType,
    subjectId,
  }: {
    subjectType: string;
    subjectId: string;
  }) => (
    <div data-testid="m13-sujeto" data-tipo={subjectType} data-id={subjectId} />
  ),
}));

const desafio = (over: Record<string, unknown> = {}) => ({
  id: 'ch-77',
  title: 'Pérdidas de agua en canales de riego',
  objective: 'Reducir la pérdida en un 30%',
  scope: 'Comuna de San Carlos',
  status: 'draft',
  visibility: 'private',
  needId: null,
  priority: null,
  infoRequest: null,
  ...over,
});

beforeEach(() => {
  vi.mocked(getChallenge).mockReset().mockResolvedValue(desafio() as never);
  vi.mocked(listProjects).mockReset().mockResolvedValue({ proyectos: [], total: 0 });
});

describe('Ficha de desafío — RF-005 de M13', () => {
  it('monta la pre-evaluación con ESTE desafío como sujeto', async () => {
    render(<ChallengeDetailPage />);
    const seccion = await screen.findByTestId('m13-sujeto');
    expect(seccion.getAttribute('data-tipo')).toBe('challenge');
    expect(seccion.getAttribute('data-id')).toBe('ch-77');
    // El lado que caza el sujeto fijo del único montaje que existía.
    expect(seccion.getAttribute('data-tipo')).not.toBe('project');
  });

  it('también en un desafío que ya no es borrador: estimar no es editar', async () => {
    vi.mocked(getChallenge).mockResolvedValue(desafio({ status: 'published' }) as never);
    render(<ChallengeDetailPage />);
    await waitFor(() => expect(screen.getByTestId('m13-sujeto')).toBeDefined());
    // Y sigue sin ofrecer edición: las dos cosas a la vez.
    expect(screen.queryByRole('button', { name: /guardar borrador/i })).toBeNull();
  });
});

describe('Ficha de desafío — los proyectos derivados (#310)', () => {
  const VACIO = /Todavía no hay ningún proyecto formulado a partir de este desafío/;
  const FALLO = /No se pudieron cargar los proyectos de este desafío/;

  it('si la consulta FALLA no dice «todavía no hay ningún proyecto»', async () => {
    // Justo encima del botón «Formular proyecto»: con el vacío falso delante,
    // alguien formula uno que ya existía.
    vi.mocked(listProjects).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    const { container } = render(<ChallengeDetailPage />);
    expect(await screen.findByText(FALLO)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(VACIO);
  });

  it('si responde vacía sí lo dice, y no habla de fallo', async () => {
    const { container } = render(<ChallengeDetailPage />);
    expect(await screen.findByText(VACIO)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(FALLO);
  });

  it('mientras llega no afirma nada: dice que está cargando', async () => {
    vi.mocked(listProjects).mockReturnValue(new Promise(() => {}));
    const { container } = render(<ChallengeDetailPage />);
    expect(await screen.findByText(/Cargando los proyectos de este desafío/)).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(VACIO);
  });

  it('enseña sólo los que nacieron de ESTE desafío', async () => {
    vi.mocked(listProjects).mockResolvedValue({
      proyectos: [
        { id: 'p-1', title: 'Revestimiento de canales', challengeId: 'ch-77' },
        { id: 'p-2', title: 'Otro proyecto', challengeId: 'ch-otro' },
      ],
      total: 2,
    } as never);
    render(<ChallengeDetailPage />);
    expect(await screen.findByRole('link', { name: 'Revestimiento de canales' })).toBeDefined();
    expect(screen.queryByText('Otro proyecto')).toBeNull();
  });

  it('«Reintentar» vuelve a preguntar', async () => {
    vi.mocked(listProjects).mockRejectedValue(new Error('caído'));
    render(<ChallengeDetailPage />);
    await screen.findByText(FALLO);
    vi.mocked(listProjects).mockResolvedValue({ proyectos: [], total: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText(VACIO)).toBeDefined();
  });

  it('la carga de la ficha es una región de estado', () => {
    vi.mocked(getChallenge).mockReturnValue(new Promise(() => {}));
    render(<ChallengeDetailPage />);
    expect(screen.getByRole('status').textContent).toBe('Cargando desafío…');
  });
});
