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
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import ChallengeDetailPage from './page';
import { getChallenge, updateChallenge } from '@/services/challenges';
import { listProjects } from '@/services/projects';
import { getNeed } from '@/services/needs';
import { listNeedDocuments } from '@/services/documents';

expect.extend(toHaveNoViolations);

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
  // 0089 (#343). Decide si la ficha es la de la invitada, y lo decide por
  // `access`. Es la regla de verdad, no un doble: los desafíos de este fichero
  // no traen `access` —como los de un API anterior a la 0089— y la ficha tiene
  // que seguir tratándolos como hasta ahora.
  leidoPorInvitacion: (d: { access?: string } | null | undefined) => d?.access === 'invitation',
}));

// La ficha importa el servicio para responder invitaciones; aquí no se usa.
vi.mock('@/services/matching', () => ({ respondInvitation: vi.fn() }));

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
vi.mock('@/components/ChallengeMatching', () => ({ ChallengeMatching: () => <div data-testid="matching">Proponer como candidata</div> }));

// M07 (Oleada A) monta prácticas asociadas; sin doblar la lectura, su
// FalloDeCarga con role=alert ensuciaba findByRole('alert') de #316.
vi.mock('@/services/internships', async (o) => ({
  ...((await o()) as object),
  listOpportunities: vi.fn(async () => ({ oportunidades: [], total: 0 })),
}));

// M03 vive en su propio componente y tiene su propia prueba
// (ChallengeLifecycle.test.tsx). Aquí sólo estorbaría con sus llamadas al API.
// Deja un testigo con las props que deciden qué puede hacer quien mira: lo que
// esta ficha tiene que probar es CON QUÉ lo monta (0081).
vi.mock('@/components/ChallengeLifecycle', () => ({
  ChallengeLifecycle: ({
    canAct,
    canReview,
    revisionExterna,
  }: {
    canAct: boolean;
    canReview: boolean;
    revisionExterna?: { presentadoPor: string | null } | null;
  }) => (
    <div
      data-testid="ciclo"
      data-can-act={String(canAct)}
      data-can-review={String(canReview)}
      data-presentado-por={revisionExterna ? (revisionExterna.presentadoPor ?? '') : 'PROPIO'}
    />
  ),
}));

// La necesidad de origen y sus documentos sólo se piden para quien revisa
// desde otra organización (0081).
vi.mock('@/services/needs', () => ({ getNeed: vi.fn() }));
vi.mock('@/services/documents', () => ({
  listNeedDocuments: vi.fn(),
  downloadNeedDocument: vi.fn(),
}));

/**
 * La sección de M13 se sustituye por un testigo que escribe las props con las
 * que la montaron. Lo que este archivo tiene que probar es de qué SUJETO
 * cuelga, no lo que la sección pinta —eso ya lo mide
 * SubjectFundingPrescreens.test.tsx contra el servicio de verdad—.
 */
vi.mock('@/components/SubjectInternships', () => ({
  SubjectInternships: () => <div data-testid="practicas-asociadas">Prácticas asociadas</div>,
}));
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
  // Obligatoria en `Challenge` según el contrato (B-06, #316).
  version: 7,
  // El servidor lo manda siempre (0081). Desde H8 de #350 la ficha sólo trata
  // como propio el `true` explícito: sin él falla cerrado.
  ownedByActiveOrganization: true,
  ...over,
});

beforeEach(() => {
  vi.mocked(getChallenge).mockReset().mockResolvedValue(desafio() as never);
  vi.mocked(updateChallenge).mockReset().mockResolvedValue(desafio() as never);
  vi.mocked(listProjects).mockReset().mockResolvedValue({ proyectos: [], total: 0 });
  vi.mocked(getNeed).mockReset();
  vi.mocked(listNeedDocuments).mockReset();
});

describe('Ficha de desafío — RF-005 de M13', () => {
  it.each(['draft', 'submitted', 'admissible', 'rejected'])('no ofrece candidatas en %s (#344)', async (status) => {
    vi.mocked(getChallenge).mockResolvedValue(desafio({ status }) as never);
    render(<ChallengeDetailPage />);
    await screen.findByTestId('m13-sujeto');
    expect(screen.queryByTestId('matching')).toBeNull();
  });
  it.each(['published', 'closed'])('conserva matching en %s, como la columna matchable del API', async (status) => {
    vi.mocked(getChallenge).mockResolvedValue(desafio({ status }) as never);
    render(<ChallengeDetailPage />);
    expect(await screen.findByTestId('matching')).toBeDefined();
  });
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

/**
 * La ficha de la DUEÑA dice quién lee su desafío en cada estado. Desde que
 * enviar a revisión lo comparte con la Secretaría Técnica, «Privada · solo tu
 * organización» sólo es verdad de un borrador: quien revisa lo sigue leyendo
 * después de decidir.
 */
describe('Ficha de desafío — la dueña lee quién puede verlo', () => {
  const cabecera = async (over: Record<string, unknown>) => {
    vi.mocked(getChallenge).mockResolvedValue(
      desafio({ ownedByActiveOrganization: true, ...over }) as never,
    );
    const { container } = render(<ChallengeDetailPage />);
    await screen.findByTestId('ciclo');
    return (container.textContent ?? '').replace(/\s+/g, ' ');
  };

  it('borrador: sólo su organización', async () => {
    expect(await cabecera({ status: 'draft' })).toContain(
      'Visibilidad: Privada · solo tu organización. Guardar no publica.',
    );
  });

  it('enviado: su organización y la Secretaría Técnica, que lo revisa', async () => {
    const texto = await cabecera({ status: 'submitted' });
    expect(texto).toContain(
      'Visibilidad: Tu organización y la Secretaría Técnica, que revisa su admisibilidad. Guardar no publica.',
    );
    expect(texto).not.toMatch(/solo tu organización/i);
  });

  it('ya revisado: la Secretaría Técnica lo sigue leyendo, sin poder cambiarlo', async () => {
    const texto = await cabecera({ status: 'admissible' });
    expect(texto).toContain(
      'Visibilidad: Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo. Guardar no publica.',
    );
    expect(texto).not.toMatch(/solo tu organización/i);
  });
});

/**
 * 0081 — la ficha de quien REVISA la admisibilidad desde otra organización.
 *
 * Decisión del dueño, ratificada el 07-10-2026: enviar a revisión comparte el desafío con
 * la Secretaría Técnica. La sesión de este archivo es UnACh con
 * `gestor_institucional` —un rol que edita Y revisa—, que es el caso exigente:
 * si la ficha se guiara sólo por el rol, ofrecería editar un desafío ajeno.
 */
describe('Ficha de desafío — enviado a la revisión de otra organización (0081)', () => {
  const EMPRESA = 'Agrícola Las Vegas Ltda.';
  const ajeno = (over: Record<string, unknown> = {}) =>
    desafio({
      status: 'submitted',
      needId: 'need-9',
      organizationName: EMPRESA,
      ownedByActiveOrganization: false,
      ...over,
    });
  const necesidad = {
    id: 'need-9',
    title: 'Pérdida de fruta en poscosecha',
    description: 'Se pierde fruta por falta de frío.',
    originalText: 'Se pierde fruta por falta de frío.',
    territory: 'Chillán',
    status: 'converted',
    visibility: 'private',
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    organizationName: EMPRESA,
    ownedByActiveOrganization: false,
  };
  const documentos = [
    { id: 'd-1', fileName: 'informe.pdf', mimeType: 'application/pdf', sizeBytes: 2048, createdAt: 'x' },
  ];

  beforeEach(() => {
    vi.mocked(getChallenge).mockResolvedValue(ajeno() as never);
    vi.mocked(getNeed).mockResolvedValue(necesidad as never);
    vi.mocked(listNeedDocuments).mockResolvedValue(documentos as never);
  });

  it('dice de quién es y por qué se ve, en vez de «Guardar no publica»', async () => {
    const { container } = render(<ChallengeDetailPage />);
    await screen.findByTestId('ciclo');
    const texto = (container.textContent ?? '').replace(/\s+/g, ' ');
    expect(texto).toContain(`Presentado por ${EMPRESA} · Desafío enviado`);
    expect(texto).toContain(
      `Sólo lectura. Lo ves porque ${EMPRESA} lo envió a la revisión de admisibilidad de UnACh.`,
    );
    expect(texto).not.toContain('Guardar no publica');
    expect(texto).not.toMatch(/Prioridad:/);
  });

  it('monta el ciclo como revisión externa: sin escritura aunque el rol edite, con la decisión', async () => {
    render(<ChallengeDetailPage />);
    const ciclo = await screen.findByTestId('ciclo');
    expect(ciclo.getAttribute('data-presentado-por')).toBe(EMPRESA);
    expect(ciclo.getAttribute('data-can-act')).toBe('false');
    expect(ciclo.getAttribute('data-can-review')).toBe('true');
  });

  it('enseña la necesidad de origen y sus documentos, descargables', async () => {
    render(<ChallengeDetailPage />);
    expect(await screen.findByRole('heading', { name: 'Necesidad de origen' })).toBeDefined();
    expect(screen.getByText('Pérdida de fruta en poscosecha')).toBeDefined();
    expect(await screen.findByRole('button', { name: 'Descargar informe.pdf' })).toBeDefined();
    expect(getNeed).toHaveBeenCalledWith('need-9');
    expect(listNeedDocuments).toHaveBeenCalledWith('need-9');
  });

  it('lo que es de la dueña no se muestra: matching, financiamiento, proyectos ni guardar', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByRole('heading', { name: 'Necesidad de origen' });
    expect(screen.queryByTestId('m13-sujeto')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Quién puede ayudar' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Con qué se podría financiar' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Proyectos' })).toBeNull();
    expect(screen.queryByRole('button', { name: /formular proyecto/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /guardar borrador/i })).toBeNull();
    // Los campos se leen y no se editan.
    for (const campo of ['Título', 'Objetivo', 'Alcance']) {
      expect((screen.getByLabelText(campo) as HTMLInputElement).readOnly, campo).toBe(true);
    }
  });

  it('si la necesidad de origen no se puede leer, lo dice y deja reintentar', async () => {
    vi.mocked(getNeed).mockRejectedValueOnce(new Error('caído'));
    render(<ChallengeDetailPage />);
    expect(
      await screen.findByText('No se pudo leer la necesidad de origen de este desafío.'),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Necesidad de origen' })).toBeDefined();
  });

  it('devuelto con antecedentes (borrador ajeno): ya no pide la necesidad, que daría 404', async () => {
    vi.mocked(getChallenge).mockResolvedValue(ajeno({ status: 'draft' }) as never);
    render(<ChallengeDetailPage />);
    await screen.findByTestId('ciclo');
    expect(getNeed).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Necesidad de origen' })).toBeNull();
    expect(screen.queryByRole('button', { name: /guardar borrador/i })).toBeNull();
  });

  it('el otro lado: un desafío PROPIO sigue como estaba, y no pide la necesidad', async () => {
    vi.mocked(getChallenge).mockResolvedValue(
      desafio({ needId: 'need-9', ownedByActiveOrganization: true, organizationName: 'UnACh' }) as never,
    );
    render(<ChallengeDetailPage />);
    const ciclo = await screen.findByTestId('ciclo');
    expect(ciclo.getAttribute('data-presentado-por')).toBe('PROPIO');
    expect(ciclo.getAttribute('data-can-act')).toBe('true');
    expect(screen.getByRole('link', { name: 'necesidad de origen' })).toBeDefined();
    expect(screen.getByRole('button', { name: /guardar borrador/i })).toBeDefined();
    expect(await screen.findByTestId('m13-sujeto')).toBeDefined();
    expect(getNeed).not.toHaveBeenCalled();
  });
});

/**
 * #316 — bloqueo optimista en la ficha del desafío. Lo mismo que en la de la
 * necesidad: se manda la versión leída, se sigue con la nueva, y un 409 de
 * versión ni pisa lo ajeno ni pierde lo propio.
 */
describe('Ficha de desafío — #316: guardar dice qué versión leyó', () => {
  const AVISO = 'Otra persona guardó cambios en este desafío mientras lo editabas.';
  const VER_ACTUAL = 'Descartar lo que escribí y ver la versión actual';
  /**
   * El 409 tal como lo deja `services/api.ts`. El motivo va en
   * `details[0].reason` (API f618ee1); un API anterior no manda `details`.
   */
  const conflicto = (mensaje: string, reason?: 'version_mismatch' | 'not_draft') =>
    Object.assign(new Error(mensaje), {
      code: 'VT_CONFLICT',
      status: 409,
      details: reason ? [{ reason }] : undefined,
    });
  const DE_VERSION = 'El desafío fue modificado por otro usuario. Recarga y reinicia el cambio.';
  const lecturas = () => vi.mocked(getChallenge).mock.calls.length;
  /** La versión con la que carga la ficha, y por tanto la que envía. */
  const ENVIADA = 7;

  const guardar = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

  it('envía `expectedVersion` con la versión que la pantalla leyó', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    guardar();
    await waitFor(() => expect(updateChallenge).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateChallenge).mock.calls[0][1].expectedVersion).toBe(7);
  });

  it('dos guardados seguidos: el segundo manda la versión NUEVA', async () => {
    let enServidor = 7;
    vi.mocked(getChallenge).mockImplementation(async () => desafio({ version: enServidor }) as never);
    vi.mocked(updateChallenge).mockImplementation(async () => {
      enServidor += 1;
      return desafio({ version: enServidor }) as never;
    });
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');

    guardar();
    await screen.findByText(/Borrador guardado/);
    guardar();
    await waitFor(() => expect(updateChallenge).toHaveBeenCalledTimes(2));

    expect(vi.mocked(updateChallenge).mock.calls.map((c) => c[1].expectedVersion)).toEqual([7, 8]);
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('si la relectura tras guardar falla, el siguiente guardado usa la versión que devolvió el PATCH', async () => {
    vi.mocked(updateChallenge).mockResolvedValue(desafio({ version: 8 }) as never);
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    vi.mocked(getChallenge).mockRejectedValueOnce(new Error('No se pudo conectar con el servidor.'));
    guardar();
    await screen.findByText('No se pudo conectar con el servidor.');
    guardar();
    await waitFor(() => expect(updateChallenge).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updateChallenge).mock.calls[1][1].expectedVersion).toBe(8);
  });

  it('409 de versión: aviso con el foco, lo escrito sigue en los campos y no se ofrece pisar', async () => {
    render(<ChallengeDetailPage />);
    fireEvent.change(await screen.findByLabelText('Objetivo'), {
      target: { value: 'el objetivo que yo escribí' },
    });
    vi.mocked(updateChallenge).mockRejectedValue(conflicto(DE_VERSION, 'version_mismatch'));
    const lecturasAntes = lecturas();
    guardar();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain(AVISO);
    // El motivo se LEE de la respuesta: no sale ninguna lectura de más.
    expect(lecturas()).toBe(lecturasAntes);
    expect(aviso.textContent).toContain('Tus cambios no se han guardado');
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    expect((screen.getByLabelText('Objetivo') as HTMLTextAreaElement).value).toBe(
      'el objetivo que yo escribí',
    );
    expect(aviso.textContent).not.toMatch(/VT_|409|ch-77|expectedVersion|VS-01/);
    expect(aviso.textContent).not.toContain(DE_VERSION);
    expect(within(aviso).getAllByRole('button').map((b) => b.textContent)).toEqual([VER_ACTUAL]);
    expect(screen.queryByText(/Borrador guardado/)).toBeNull();
  });

  it('«ver la versión actual» vuelve a pedir, trae lo del servidor y el guardado siguiente usa su versión', async () => {
    render(<ChallengeDetailPage />);
    fireEvent.change(await screen.findByLabelText('Objetivo'), {
      target: { value: 'el objetivo que yo escribí' },
    });
    vi.mocked(updateChallenge).mockRejectedValueOnce(conflicto(DE_VERSION, 'version_mismatch'));
    vi.mocked(getChallenge).mockResolvedValue(
      desafio({ objective: 'El objetivo de la otra persona', version: 8 }) as never,
    );
    guardar();
    const aviso = await screen.findByRole('alert');

    const lecturasAntes = vi.mocked(getChallenge).mock.calls.length;
    fireEvent.click(within(aviso).getByRole('button', { name: VER_ACTUAL }));
    await waitFor(() =>
      expect((screen.getByLabelText('Objetivo') as HTMLTextAreaElement).value).toBe(
        'El objetivo de la otra persona',
      ),
    );
    expect(vi.mocked(getChallenge).mock.calls.length).toBeGreaterThan(lecturasAntes);
    expect(screen.queryByRole('alert')).toBeNull();
    const estado = screen.getByText(/Lo que habías escrito sin guardar se descartó/);
    await waitFor(() => expect(document.activeElement).toBe(estado));

    vi.mocked(updateChallenge).mockResolvedValue(desafio({ version: 9 }) as never);
    guardar();
    await waitFor(() => expect(updateChallenge).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updateChallenge).mock.calls[1][1].expectedVersion).toBe(8);
  });

  it('409 `not_draft`: el mensaje del servidor, no «otra persona guardó», y sin releer', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    // Decide `reason`, no la frase: a propósito, una que habla de «otro usuario».
    const FRASE = 'El desafío fue modificado por otro usuario y ya no está en borrador.';
    vi.mocked(updateChallenge).mockRejectedValue(conflicto(FRASE, 'not_draft'));
    const lecturasAntes = lecturas();
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(FRASE);
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(screen.queryByRole('button', { name: VER_ACTUAL })).toBeNull();
    expect(lecturas()).toBe(lecturasAntes);
  });

  /*
   * La ventana de despliegue: empujar `main` publica la web y NO el API. Una web
   * nueva habla un rato con un API que aún no manda `reason`. Ahí la ficha
   * relee y decide con hechos, como antes de 946b71e.
   */
  it('409 sin `details` (API anterior) y el servidor va por otra versión: aviso de versión, lo escrito sigue en los campos', async () => {
    render(<ChallengeDetailPage />);
    fireEvent.change(await screen.findByLabelText('Objetivo'), {
      target: { value: 'el objetivo que yo escribí' },
    });
    vi.mocked(updateChallenge).mockRejectedValue(conflicto(DE_VERSION));
    // Lo que hay en el servidor: lo de la otra persona, en la versión siguiente.
    vi.mocked(getChallenge).mockResolvedValue(desafio({ objective: 'Lo de la otra persona', version: ENVIADA + 1 }) as never);
    const lecturasAntes = lecturas();
    guardar();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain(AVISO);
    expect(aviso.textContent).not.toContain(DE_VERSION);
    expect(within(aviso).getAllByRole('button').map((b) => b.textContent)).toEqual([VER_ACTUAL]);
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    // Una relectura, la que decide; y lo releído NO se puso en los campos.
    expect(lecturas()).toBe(lecturasAntes + 1);
    expect((screen.getByLabelText('Objetivo') as HTMLTextAreaElement).value).toBe(
      'el objetivo que yo escribí',
    );
    expect(screen.queryByText(/Borrador guardado/)).toBeNull();
  });

  it('409 sin `details` (API anterior) y el recurso ya no es editable: mensaje del servidor, sin aviso de versión', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    const FRASE = 'El desafío ya no está en borrador.';
    vi.mocked(updateChallenge).mockRejectedValue(conflicto(FRASE));
    // La versión también difiere: manda el estado, que es lo que el API mira antes.
    vi.mocked(getChallenge).mockResolvedValue(desafio({ status: 'submitted', version: ENVIADA + 1 }) as never);
    const lecturasAntes = lecturas();
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(FRASE);
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(screen.queryByRole('button', { name: VER_ACTUAL })).toBeNull();
    expect(lecturas()).toBe(lecturasAntes + 1);
  });

  it('409 sin `details` y la misma versión en el servidor: no se afirma nada ni se adivina por el texto', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    vi.mocked(updateChallenge).mockRejectedValue(conflicto(DE_VERSION));
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(DE_VERSION);
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('409 sin `details` y la relectura falla: mensaje del servidor, no se afirma lo que no se midió', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    vi.mocked(updateChallenge).mockRejectedValue(conflicto(DE_VERSION));
    vi.mocked(getChallenge).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    guardar();
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toBe(DE_VERSION);
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('axe sin violaciones con el aviso de conflicto a la vista', async () => {
    const { container } = render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    vi.mocked(updateChallenge).mockRejectedValue(conflicto(DE_VERSION, 'version_mismatch'));
    guardar();
    await screen.findByText(AVISO);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('desafío no encontrado (#345)', () => {
  it('el 404 tiene h1 y enlace de vuelta a desafíos', async () => {
    vi.mocked(getChallenge).mockRejectedValueOnce(
      new Error('El desafío no existe o no está disponible.'),
    );
    render(<ChallengeDetailPage />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Desafío no disponible' }),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: 'Desafíos' }).getAttribute('href')).toBe('/challenges');
    expect(screen.getByRole('alert')).toBeDefined();
  });

  it('las secciones de apoyo en la ficha tienen encabezados h2 y regiones unicas con aria-labelledby', async () => {
    render(<ChallengeDetailPage />);
    await screen.findByLabelText('Título');
    const regiones = document.querySelectorAll('section[aria-labelledby]');
    const labels = Array.from(regiones).map((r) => r.getAttribute('aria-labelledby'));
    expect(labels).toContain('matching-titulo');
    expect(labels).toContain('financiamiento-titulo');
    expect(labels).toContain('proyectos-titulo');
    expect(new Set(labels).size).toBe(labels.length);
  });
});


