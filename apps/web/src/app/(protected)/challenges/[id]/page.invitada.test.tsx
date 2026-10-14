/**
 * La ficha del desafío vista por la organización INVITADA — 0089, #343.
 *
 * El defecto: una empresa publicaba un desafío e invitaba a una universidad, y
 * la universidad recibía 404 en la ficha. El servidor ya la deja leer
 * (`access: "invitation"`) y responder; aquí se mide la pantalla, por los
 * tres lados:
 *
 *  · la INVITADA lee, ve su invitación y la responde; no se le ofrece nada de
 *    la dueña ni de quien revisa;
 *  · la DUEÑA y quien REVISA siguen como estaban. `receivedInvitations` les
 *    llega AUSENTE (no `[]`), y la ficha decide por `access`, no por la lista;
 *  · quien NO fue invitada ve el mismo «no disponible» de siempre, sin una
 *    palabra que insinúe que el desafío existe.
 *
 * Y lo que pasa después de responder lo dice el servidor: la ficha se vuelve a
 * leer, y si ya no se puede leer la pantalla lo explica.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import ChallengeDetailPage from './page';
import { getChallenge } from '@/services/challenges';
import { respondInvitation } from '@/services/matching';
import { getNeed } from '@/services/needs';
import { listNeedDocuments } from '@/services/documents';

expect.extend(toHaveNoViolations);

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'ch-77' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/challenges', async () => {
  const real = await vi.importActual<typeof import('@/services/challenges')>(
    '@/services/challenges',
  );
  return { ...real, getChallenge: vi.fn(), updateChallenge: vi.fn() };
});

vi.mock('@/services/matching', () => ({ respondInvitation: vi.fn() }));

vi.mock('@/services/projects', () => ({
  listProjects: vi.fn(async () => ({ proyectos: [], total: 0 })),
  createProject: vi.fn(),
}));

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      activeContext: {
        organizationId: 'org-u',
        organizationName: 'Universidad de Ñuble',
        role: 'gestor_institucional',
      },
      platformAdmin: false,
    },
  }),
}));

// Testigos de lo que es de la dueña o de quien revisa: aquí sólo importa si se
// montan o no, y con qué.
vi.mock('@/components/ChallengeMatching', () => ({
  ChallengeMatching: () => <div data-testid="matching" />,
}));
vi.mock('@/components/ChallengeLifecycle', () => ({
  ChallengeLifecycle: ({
    revisionExterna,
  }: {
    revisionExterna?: { presentadoPor: string | null } | null;
  }) => (
    <div
      data-testid="ciclo"
      data-presentado-por={revisionExterna ? (revisionExterna.presentadoPor ?? '') : 'PROPIO'}
    />
  ),
}));
vi.mock('@/components/SubjectFundingPrescreens', () => ({
  SubjectFundingPrescreens: () => <div data-testid="m13" />,
}));
vi.mock('@/services/needs', () => ({ getNeed: vi.fn() }));
vi.mock('@/services/documents', () => ({
  listNeedDocuments: vi.fn(),
  downloadNeedDocument: vi.fn(),
}));

const invitacion = (over: Record<string, unknown> = {}) => ({
  id: 'inv-1',
  status: 'enviada',
  message: 'Nos interesa su laboratorio de poscosecha.',
  sentAt: '2026-10-01T15:00:00.000Z',
  expiresAt: '2026-10-20T15:00:00.000Z',
  respondedAt: null,
  responseNote: null,
  capabilityId: 'cap-9',
  capabilityTitle: 'Laboratorio de poscosecha',
  ...over,
});

/** El desafío tal como lo entrega el servidor a la invitada: recortado. */
const comoInvitada = (over: Record<string, unknown> = {}) => ({
  id: 'ch-77',
  title: 'Pérdidas de agua en canales de riego',
  objective: 'Reducir la pérdida en un 30%',
  scope: 'Comuna de San Carlos',
  status: 'published',
  visibility: 'ecosystem',
  // SIEMPRE `null` para la invitada (C-5 de #343, decisión interina C de la
  // 0089): la invitación no entrega la necesidad de origen, ni su id.
  needId: null,
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: '2026-09-30T12:00:00.000Z',
  closedAt: null,
  closureReason: null,
  createdAt: '2026-09-01T10:00:00.000Z',
  version: 3,
  organizationName: 'Agrícola Las Vegas Ltda.',
  ownedByActiveOrganization: false,
  access: 'invitation',
  visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: null },
  receivedInvitations: [invitacion()],
  ...over,
});

/** Un error como los que lanza `apiClient`: mensaje para la persona y estado HTTP. */
const fallo = (status: number, mensaje: string) =>
  Object.assign(new Error(mensaje), { status, code: status === 404 ? 'VT_NOT_FOUND' : 'VT_CONFLICT' });

// La frase REAL del servidor (`challenge.service.ts`, `noExiste`): la misma,
// palabra por palabra, para un id inventado y para quien no fue invitada.
const NO_EXISTE = 'El desafío no existe o no está disponible.';

/** El campo de la nota. Se llama «Nota», no «Nota para {quien invita}». */
const campoDeNota = (dentroDe: HTMLElement) => within(dentroDe).getByLabelText(/^Nota \(opcional\)/);

beforeEach(() => {
  // jsdom no implementa `<dialog>`: el apaño pone `open` y lleva el foco al
  // primer botón. No emula la vuelta del foco, y por eso sirve para medirla.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
    this.querySelector<HTMLElement>('button')?.focus();
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
  vi.mocked(getChallenge).mockReset().mockResolvedValue(comoInvitada() as never);
  vi.mocked(respondInvitation).mockReset();
  vi.mocked(getNeed).mockReset();
  vi.mocked(listNeedDocuments).mockReset();
});

const seccion = () =>
  screen.findByRole('region', { name: 'La invitación de tu organización' });
const aceptar = () => screen.getByRole('button', { name: 'Aceptar la invitación' });
const rechazar = () => screen.getByRole('button', { name: 'Rechazar…' });

describe('ficha del desafío · la organización invitada lee (0089, #343)', () => {
  it('dice por qué lo ve y enseña su invitación: estado, capacidad, plazo y mensaje', async () => {
    render(<ChallengeDetailPage />);
    const s = await seccion();

    expect(screen.getByText('Sólo lectura.').parentElement?.textContent).toMatch(
      /Agrícola Las Vegas Ltda\. invitó a\s+Universidad de Ñuble a colaborar/,
    );
    expect(screen.getByText(/Presentado por Agrícola Las Vegas Ltda\./)).toBeDefined();

    // El estado se dice con una palabra, no sólo con el color de la insignia.
    expect(within(s).getByText('Por responder')).toBeDefined();
    expect(within(s).getByText('Laboratorio de poscosecha')).toBeDefined();
    expect(within(s).getByText('Nos interesa su laboratorio de poscosecha.')).toBeDefined();
    // El plazo, en texto y con el valor de máquina en <time>.
    const plazo = within(s).getByText('Se puede responder hasta').parentElement!;
    expect(plazo.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-20T15:00:00.000Z');
    expect(plazo.querySelector('time')?.textContent).toMatch(/octubre de 2026/);
  });

  it('no ofrece nada de la dueña ni de quien revisa, y no pide la necesidad de origen', async () => {
    render(<ChallengeDetailPage />);
    await seccion();

    expect(screen.queryByTestId('ciclo')).toBeNull();
    expect(screen.queryByTestId('matching')).toBeNull();
    expect(screen.queryByTestId('m13')).toBeNull();
    expect(screen.queryByRole('button', { name: /Guardar borrador/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Formular proyecto/ })).toBeNull();
    expect(screen.queryByText(/Prioridad:/)).toBeNull();
    expect(screen.queryByRole('link', { name: /necesidad de origen/ })).toBeNull();
    // A la invitada el `needId` le llega `null`: no hay necesidad que pedir.
    expect(getNeed).not.toHaveBeenCalled();
    expect(listNeedDocuments).not.toHaveBeenCalled();

    // Los campos del desafío se leen, no se editan.
    for (const nombre of ['Título', 'Objetivo', 'Alcance']) {
      expect((screen.getByLabelText(nombre) as HTMLInputElement).readOnly).toBe(true);
    }
  });

  it('antes de enviar dice en texto quién verá la respuesta (guardar ≠ publicar)', async () => {
    render(<ChallengeDetailPage />);
    const s = await seccion();

    const quien = within(s).getByText('Quién verá tu respuesta:').parentElement!;
    expect(quien.textContent).toMatch(/Agrícola Las Vegas Ltda\., que envió la\s+invitación/);
    expect(quien.textContent).toMatch(/verá en su\s+desafío si Universidad de Ñuble la aceptó o la\s+rechazó/);
    expect(quien.textContent).toMatch(/las personas de Universidad de Ñuble/);
    expect(quien.textContent).toMatch(/No se publica\s+en ningún otro lugar/);
    // Y los dos botones lo llevan como descripción.
    expect(aceptar().getAttribute('aria-describedby')).toBe(quien.id);
    expect(rechazar().getAttribute('aria-describedby')).toBe(quien.id);
  });

  /*
   * QUIÉN LEE LA NOTA. Dos errores opuestos ha tenido este texto, y la prueba
   * fija que no vuelva a ninguno:
   *
   *  · X-01 (hasta el 13-10 por la mañana): el campo se llamaba «Nota para
   *    Agrícola…» y el texto decía que la vería. La pantalla de quien invita no
   *    la muestra: `MatchCandidate` no trae la nota.
   *  · Q-1 del CONTRA (13-10 por la tarde): al corregir lo anterior pasó a
   *    decir «hoy, sólo las personas de {tu organización}». Tampoco: la nota
   *    CRUZA de organización. Queda en `collaboration_invitation.response_note`,
   *    que es una fila de quien invita, y sale en la descarga de sus datos.
   *
   *  · I-19 (#357, 14-10): desde ese día la nota NO sale en la descarga de
   *    los datos de quien invita, y ninguna pantalla suya la muestra. Hoy la
   *    lee sólo la organización invitada, y el texto dice eso.
   */
  it('de la NOTA dice la verdad, y la respuesta primero: la lee la propia organización; la que invitó todavía no, y qué hacer (I-19)', async () => {
    render(<ChallengeDetailPage />);
    const s = await seccion();

    const nota = within(s).getByText('Quién leerá la nota:').parentElement!;
    const texto = (nota.textContent ?? '').replace(/\s+/g, ' ');
    // H-05 de ui-ux: la frase entera, en su orden. A «quién la leerá» se
    // contesta primero quién; el dónde y qué hacer van detrás.
    expect(texto).toBe(
      'Quién leerá la nota: las personas de Universidad de Ñuble. ' +
        'Agrícola Las Vegas Ltda., que te invitó, todavía no: la nota queda guardada con la invitación, ' +
        'pero ninguna pantalla suya la muestra y no sale en la descarga de los datos de su organización. ' +
        'Si necesitas que la lea, escríbele también por otro medio.',
    );
    // I-19: ya no promete que la lea quien invitó en su descarga.
    expect(texto).not.toMatch(/sale en la descarga de los datos de Agrícola/);
    // El campo lleva esa explicación como descripción, y su rótulo no promete entrega.
    expect((campoDeNota(s).getAttribute('aria-describedby') ?? '').split(/\s+/)).toContain(nota.id);
    expect(s.textContent).not.toMatch(/Nota para/);
    // X-01: ninguna frase de la sección afirma que quien invita la verá EN SU
    // PANTALLA, ni que se le entrega junto con la respuesta.
    const seccionDicha = (s.textContent ?? '').replace(/\s+/g, ' ');
    expect(seccionDicha).not.toMatch(/verá (la|tu) nota|junto con (la|tu) nota|recibirá (la|tu) nota/i);
    expect(seccionDicha).toContain('ninguna pantalla suya la muestra');
  });

  it('«Rechazar…» declara que abre un diálogo, además de los puntos suspensivos', async () => {
    render(<ChallengeDetailPage />);
    await seccion();
    expect(rechazar().getAttribute('aria-haspopup')).toBe('dialog');
    // «Aceptar» no abre nada: es un clic.
    expect(aceptar().hasAttribute('aria-haspopup')).toBe(false);
  });

  it('una invitación ya aceptada no ofrece responder otra vez', async () => {
    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({
        receivedInvitations: [
          invitacion({
            status: 'aceptada',
            respondedAt: '2026-10-05T12:00:00.000Z',
            responseNote: 'Contamos con equipo disponible.',
          }),
        ],
      }) as never,
    );
    render(<ChallengeDetailPage />);
    const s = await seccion();

    expect(within(s).getByText('Aceptada')).toBeDefined();
    expect(within(s).getByText('Contamos con equipo disponible.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rechazar…' })).toBeNull();
  });

  it('se recorre con el teclado: nota, aceptar y rechazar, en ese orden', async () => {
    const user = userEvent.setup();
    render(<ChallengeDetailPage />);
    const s = await seccion();

    campoDeNota(s).focus();
    await user.tab();
    expect(document.activeElement).toBe(aceptar());
    await user.tab();
    expect(document.activeElement).toBe(rechazar());

    // Intro sobre «Rechazar…» abre la confirmación; no envía nada.
    await user.keyboard('{Enter}');
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByRole('heading').textContent).toMatch(/¿Rechazar la invitación a «Pérdidas de agua/);
    expect(respondInvitation).not.toHaveBeenCalled();
  });

  it('axe sin violaciones: la ficha de la invitada y la confirmación del rechazo', async () => {
    const user = userEvent.setup();
    const { container } = render(<ChallengeDetailPage />);
    await seccion();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(rechazar());
    await screen.findByRole('dialog');
    expect(await axe(container)).toHaveNoViolations();
  });
});

/*
 * H-06 de ui-ux (#343). A 390 px la invitada pasaba varias pantallas de
 * respuesta —la nota, los dos avisos, los botones— antes de llegar al objetivo
 * y al alcance, que iban al final de la ficha. Ahora van ANTES de su
 * invitación. jsdom no maqueta, así que aquí se mide lo que decide el orden en
 * pantalla sin CSS que lo recoloque: el orden del documento y el de tabulación.
 * El alto real a 390 px lo mide el e2e.
 */
describe('ficha del desafío · la invitada lee a qué la invitan antes de responder (H-06, #343)', () => {
  /** ¿Va `a` antes que `b` en el documento? */
  const antesQue = (a: Element, b: Element) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('el objetivo y el alcance van por encima del bloque de la invitación', async () => {
    render(<ChallengeDetailPage />);
    const s = await seccion();

    for (const campo of ['Título', 'Objetivo', 'Alcance']) {
      expect(antesQue(screen.getByLabelText(campo), s), `«${campo}» va después de la invitación`).toBe(true);
    }
    // Y después de la frase que dice por qué se ve y qué se puede hacer.
    expect(antesQue(screen.getByText('Sólo lectura.'), screen.getByLabelText('Objetivo'))).toBe(true);
    // También quedan por encima de los botones de responder.
    expect(antesQue(screen.getByLabelText('Alcance'), aceptar())).toBe(true);
  });

  it('se pintan UNA vez: subir el contenido no lo duplica', async () => {
    render(<ChallengeDetailPage />);
    await seccion();
    for (const campo of ['Título', 'Objetivo', 'Alcance']) {
      expect(screen.getAllByLabelText(campo)).toHaveLength(1);
    }
    expect(document.querySelectorAll('#ch-objective')).toHaveLength(1);
  });

  it('con el teclado se pasa por lo que hay que leer antes de llegar a la respuesta', async () => {
    const user = userEvent.setup();
    render(<ChallengeDetailPage />);
    const s = await seccion();

    const recorrido: Array<Element | null> = [];
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      recorrido.push(document.activeElement);
    }
    expect(recorrido).toEqual([
      screen.getByLabelText('Título'),
      screen.getByLabelText('Objetivo'),
      screen.getByLabelText('Alcance'),
      campoDeNota(s),
      aceptar(),
      rechazar(),
    ]);
  });

  it('una invitación ya aceptada: el contenido sigue arriba, también sin nada que responder', async () => {
    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({
        receivedInvitations: [invitacion({ status: 'aceptada', respondedAt: '2026-10-05T12:00:00.000Z' })],
      }) as never,
    );
    render(<ChallengeDetailPage />);
    const s = await seccion();
    expect(antesQue(screen.getByLabelText('Objetivo'), s)).toBe(true);
  });

  it('el otro lado: para la DUEÑA nada se mueve — el ciclo va arriba y el contenido al final', async () => {
    const { receivedInvitations: _fuera, ...propio } = comoInvitada({
      ownedByActiveOrganization: true,
      organizationName: 'Universidad de Ñuble',
      access: 'owner',
      visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 0 },
    });
    vi.mocked(getChallenge).mockResolvedValue(propio as never);
    render(<ChallengeDetailPage />);
    const ciclo = await screen.findByTestId('ciclo');

    expect(antesQue(ciclo, screen.getByLabelText('Objetivo'))).toBe(true);
    expect(antesQue(screen.getByTestId('matching'), screen.getByLabelText('Objetivo'))).toBe(true);
    expect(screen.getAllByLabelText('Objetivo')).toHaveLength(1);
  });

  it('el otro lado: para quien REVISA tampoco — decide arriba y lee el contenido al final', async () => {
    const { receivedInvitations: _fuera, ...enRevision } = comoInvitada({
      access: 'admissibility_review',
      status: 'submitted',
      visibility: 'private',
      needId: 'need-1',
      visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: null },
    });
    vi.mocked(getChallenge).mockResolvedValue(enRevision as never);
    vi.mocked(getNeed).mockRejectedValue(new Error('no importa aquí'));
    vi.mocked(listNeedDocuments).mockResolvedValue([]);
    render(<ChallengeDetailPage />);
    const ciclo = await screen.findByTestId('ciclo');

    expect(antesQue(ciclo, screen.getByLabelText('Objetivo'))).toBe(true);
    expect(screen.getAllByLabelText('Objetivo')).toHaveLength(1);
  });
});

describe('ficha del desafío · la invitada acepta (0089, #343)', () => {
  it('envía la respuesta, vuelve a leer la ficha y lo dice con el foco', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockResolvedValue({} as never);
    render(<ChallengeDetailPage />);
    const s = await seccion();

    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({
        receivedInvitations: [invitacion({ status: 'aceptada', respondedAt: '2026-10-09T12:00:00.000Z' })],
      }) as never,
    );
    await user.type(campoDeNota(s), '  Podemos partir en noviembre.  ');
    await user.click(aceptar());

    // Sin modal: aceptar es un clic. La nota va sin los espacios de los bordes.
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(respondInvitation).toHaveBeenCalledWith('inv-1', 'aceptada', 'Podemos partir en noviembre.'),
    );
    // Revalidada contra el servidor: una lectura al entrar y otra tras responder.
    await waitFor(() => expect(getChallenge).toHaveBeenCalledTimes(2));

    const aviso = await within(s).findByRole('status');
    expect(aviso.textContent).toMatch(/Invitación aceptada\. Agrícola Las Vegas Ltda\. ya puede ver la respuesta/);
    expect(aviso.textContent).toMatch(/Sigues leyendo el desafío mientras esté publicado/);
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    // Lo que vino del servidor manda: ya no hay nada que responder.
    expect(within(s).getByText('Aceptada')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
  });

  it('sin nota no manda una cadena vacía', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockResolvedValue({} as never);
    render(<ChallengeDetailPage />);
    await seccion();
    await user.click(aceptar());
    await waitFor(() => expect(respondInvitation).toHaveBeenCalledWith('inv-1', 'aceptada', undefined));
  });

  it('doble clic: se envía una sola vez', async () => {
    const user = userEvent.setup();
    let soltar: (_v: unknown) => void = () => {};
    vi.mocked(respondInvitation).mockReturnValue(
      new Promise((resolver) => {
        soltar = resolver;
      }) as never,
    );
    render(<ChallengeDetailPage />);
    await seccion();

    await user.dblClick(aceptar());
    await user.click(aceptar());
    expect(respondInvitation).toHaveBeenCalledTimes(1);
    // Y mientras vuela tampoco se puede rechazar.
    expect((rechazar() as HTMLButtonElement).disabled).toBe(true);
    soltar({});
    await waitFor(() => expect(getChallenge).toHaveBeenCalledTimes(2));
    expect(respondInvitation).toHaveBeenCalledTimes(1);
  });

  it('aceptada pero la relectura falla: lo dice y no ofrece un segundo envío', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockResolvedValue({} as never);
    render(<ChallengeDetailPage />);
    const s = await seccion();

    vi.mocked(getChallenge).mockRejectedValue(
      Object.assign(new Error('No se pudo conectar con el servidor.'), { status: 0 }),
    );
    await user.click(aceptar());

    const aviso = await within(s).findByRole('status');
    expect(aviso.textContent).toMatch(/Invitación aceptada: Agrícola Las Vegas Ltda\. ya puede ver la respuesta/);
    expect(aviso.textContent).toMatch(/No se pudo volver a leer la ficha/);
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
  });
});

describe('ficha del desafío · la invitada rechaza (0089, #343)', () => {
  it('rechazar pide confirmación; cancelar no envía y devuelve el foco', async () => {
    const user = userEvent.setup();
    render(<ChallengeDetailPage />);
    await seccion();

    await user.click(rechazar());
    const dialogo = await screen.findByRole('dialog');
    // Lo que no se deshace, dicho antes de confirmar.
    const dicho = (dialogo.textContent ?? '').replace(/\s+/g, ' ');
    expect(dicho).toMatch(/Agrícola Las Vegas Ltda\. verá en su desafío que Universidad de Ñuble rechazó/);
    expect(dicho).toMatch(/No se puede deshacer desde aquí/);
    expect(dicho).toMatch(/dejará de leerlo/);
    // Sin nota escrita, el diálogo no habla de ninguna nota.
    expect(dicho).not.toMatch(/nota/i);
    // El foco entra por lo que no hace daño.
    expect(document.activeElement).toBe(within(dialogo).getByRole('button', { name: 'Cancelar' }));

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(respondInvitation).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(rechazar());
  });

  it('confirmado: envía, revalida y, como ya no se puede leer, lo explica', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockResolvedValue({} as never);
    render(<ChallengeDetailPage />);
    const s = await seccion();

    await user.type(campoDeNota(s), 'Sin capacidad este semestre.');
    await user.click(rechazar());
    const dialogo = await screen.findByRole('dialog');
    // Con nota: quién la leerá tras rechazar —la organización que invitó no
    // (I-19); la propia deja de verla— y qué hacer. No «la verá junto con…».
    const dicho = (dialogo.textContent ?? '').replace(/\s+/g, ' ');
    expect(dicho).toContain(
      'Agrícola Las Vegas Ltda. no leerá la nota que escribiste: queda guardada con la invitación, pero ninguna pantalla suya la muestra ni sale en la descarga de los datos de su organización. Universidad de Ñuble deja de verla al rechazar. Si necesitas que la lea, escríbele también por otro medio.',
    );
    expect(dicho).not.toMatch(/junto con la nota/);

    // Tras rechazar, el servidor ya no entrega la ficha.
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(within(dialogo).getByRole('button', { name: 'Sí, rechazar la invitación' }));

    await waitFor(() =>
      expect(respondInvitation).toHaveBeenCalledWith('inv-1', 'rechazada', 'Sin capacidad este semestre.'),
    );
    const titulo = await screen.findByRole('heading', { level: 1, name: 'Invitación rechazada' });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    const texto = screen.getByRole('status').textContent ?? '';
    expect(texto).toMatch(/Universidad de Ñuble rechazó la invitación de Agrícola Las Vegas Ltda\./);
    expect(texto).toMatch(/dejó de leer este desafío/);
    expect(texto).toMatch(/tiene que invitarla de nuevo/);
    // Ni códigos ni la frase cruda del 404.
    expect(texto).not.toMatch(/VT_|404|no existe/);
    // Lo que el servidor ya no entrega, la pantalla no lo conserva.
    expect(screen.queryByDisplayValue('Reducir la pérdida en un 30%')).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver a Desafíos' }).getAttribute('href')).toBe('/challenges');
  });

  it('doble confirmación: se envía una sola vez', async () => {
    const user = userEvent.setup();
    let soltar: (_v: unknown) => void = () => {};
    vi.mocked(respondInvitation).mockReturnValue(
      new Promise((resolver) => {
        soltar = resolver;
      }) as never,
    );
    render(<ChallengeDetailPage />);
    await seccion();
    await user.click(rechazar());
    const dialogo = await screen.findByRole('dialog');
    const confirmar = within(dialogo).getByRole('button', { name: 'Sí, rechazar la invitación' });

    await user.dblClick(confirmar);
    expect(respondInvitation).toHaveBeenCalledTimes(1);
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    soltar({});
    await screen.findByRole('heading', { level: 1, name: 'Invitación rechazada' });
    expect(respondInvitation).toHaveBeenCalledTimes(1);
  });

  it('rechazada con OTRA invitación vigente: sigue leyendo, y lo dice', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockResolvedValue({} as never);
    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({
        receivedInvitations: [
          invitacion(),
          invitacion({ id: 'inv-2', status: 'aceptada', capabilityTitle: 'Planta piloto' }),
        ],
      }) as never,
    );
    render(<ChallengeDetailPage />);
    const s = await screen.findByRole('region', { name: 'Las invitaciones de tu organización' });
    expect(within(s).getAllByRole('listitem')).toHaveLength(2);

    await user.click(rechazar());
    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({
        receivedInvitations: [invitacion({ id: 'inv-2', status: 'aceptada', capabilityTitle: 'Planta piloto' })],
      }) as never,
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sí, rechazar la invitación' }),
    );

    const aviso = await screen.findByText(/Invitación rechazada\. Agrícola Las Vegas Ltda\. ya puede ver/);
    expect(aviso.textContent).toMatch(/otra invitación vigente/);
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    expect(screen.getByText('Planta piloto')).toBeDefined();
    expect(screen.queryByText('Laboratorio de poscosecha')).toBeNull();
  });
});

/*
 * QUÉ RECIBE LA INVITADA AL RESPONDER. Las frases y los estados son los del
 * API (`responderInvitacion`, `match.service.ts`) y los del contrato, releídos
 * el 13-10-2026 (C-9):
 *
 *   · 404 «Esa invitación no existe o no está disponible.» — la que ya figura
 *     RECHAZADA y la que VENCIÓ: dejó de leerlas, y recibe el cuerpo de una
 *     inventada. Hasta ese día estas pruebas simulaban ahí un 409, que el API
 *     no da: fijaban una imagen falsa del servidor.
 *   · 409 «Esa invitación ya no está pendiente.» — la que ya figura ACEPTADA.
 *   · 409 «El desafío de esa invitación ya no está abierto…» — el desafío se
 *     cerró con la ficha abierta.
 */
describe('ficha del desafío · responder falla (0089, #343)', () => {
  const NO_EXISTE_LA_INVITACION = 'Esa invitación no existe o no está disponible.';
  const DESAFIO_CERRADO =
    'El desafío de esa invitación ya no está abierto: su organización lo cerró y no hay nada que responder.';
  const YA_RESPONDIDA = 'Esa invitación ya no está pendiente.';

  it('el desafío se cerró con la ficha abierta (409): la frase del servidor, y que ya no se lee', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(409, DESAFIO_CERRADO));
    render(<ChallengeDetailPage />);
    await seccion();
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(aceptar());

    await screen.findByRole('heading', { level: 1, name: 'Ya no puedes leer este desafío' });
    const texto = screen.getByRole('status').textContent ?? '';
    expect(texto).toContain(DESAFIO_CERRADO);
    // Lo que se sabe es que ESTE envío no cambió nada.
    expect(texto).toMatch(/Este envío no se registró\./);
    expect(texto).toMatch(/Universidad de Ñuble dejó de leer este desafío\./);
    expect(texto).toMatch(/contacta a Agrícola Las Vegas Ltda\./);
    expect(texto).not.toMatch(/VT_|409|404/);
    // Con el desafío cerrado la invitación puede seguir enviada y en plazo: no
    // se afirma que «ya no tiene una invitación vigente».
    expect(texto).not.toMatch(/invitación vigente/);
  });

  /*
   * 409 «ya no está pendiente» y, al releer, la invitación figura ACEPTADA. Dos
   * casos, y no se dicen igual:
   *  · se quería aceptar: quedó como se quería —la registrara quien la
   *    registrara, o un envío propio anterior cuya respuesta se perdió por la
   *    red—. Decir «tu respuesta no se registró» podría ser falso;
   *  · se quería rechazar: quedó lo contrario de lo que se pidió, y eso sí se
   *    dice sin rodeos.
   */
  it('ya figura aceptada y se quería ACEPTAR: no afirma que la respuesta no se registró', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(409, YA_RESPONDIDA));
    render(<ChallengeDetailPage />);
    const s = await seccion();
    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({
        receivedInvitations: [invitacion({ status: 'aceptada', respondedAt: '2026-10-08T12:00:00.000Z' })],
      }) as never,
    );
    await user.click(aceptar());

    const aviso = await within(s).findByRole('status');
    expect(aviso.textContent).toMatch(
      /ya figura como aceptada: la respuesta se registró antes de este envío, y Agrícola Las Vegas Ltda\. ya la ve/,
    );
    expect(aviso.textContent).toMatch(/No hace falta responder otra vez/);
    expect(aviso.textContent).not.toMatch(/no se registró/);
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
    // Y es otro texto que el del plazo vencido.
    expect(aviso.textContent).not.toContain('venció');
    // Se envió una vez: la pantalla no reintenta por su cuenta.
    expect(respondInvitation).toHaveBeenCalledTimes(1);
  });

  it('ya figura aceptada y se quería RECHAZAR: dice que el rechazo no se registró, y con quién hablarlo', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(409, YA_RESPONDIDA));
    render(<ChallengeDetailPage />);
    const s = await seccion();
    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({
        receivedInvitations: [invitacion({ status: 'aceptada', respondedAt: '2026-10-08T12:00:00.000Z' })],
      }) as never,
    );
    await user.click(rechazar());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sí, rechazar la invitación' }),
    );

    const aviso = await within(s).findByRole('status');
    expect(aviso.textContent).toMatch(/ya figuraba como aceptada: la respuesta se registró antes de este envío/);
    // C-3: aquí la relectura NO trae `respondedBy` (un API anterior), así que
    // no se sabe de qué lado vino y no se le atribuye a nadie. Con el dato, las
    // pruebas del bloque de abajo.
    expect(aviso.textContent).not.toMatch(/alguien de|Universidad de Ñuble (aceptó|respondió)/);
    expect(aviso.textContent).toMatch(/Tu rechazo no se registró/);
    expect(aviso.textContent).toMatch(/hay que hablarlo con Agrícola Las Vegas Ltda\./);
    await waitFor(() => expect(document.activeElement).toBe(aviso));
    // La confirmación se cerró y ya no hay nada que responder.
    expect(screen.queryByRole('button', { name: 'Rechazar…' })).toBeNull();
    expect(respondInvitation).toHaveBeenCalledTimes(1);
  });

  /*
   * ATRIBUCIÓN (concilio del 13-10-2026, P8). El mismo 409 —la invitación ya
   * tenía respuesta— cuando la relectura SÍ dice de qué lado vino. Es el
   * momento en que más importa: alguien de la invitada va a responder y se
   * encuentra con que ya figura aceptada. Tiene que saber si la aceptó su
   * propia organización o si la dejó anotada quien invita.
   */
  describe('ya figura aceptada, y la relectura dice de qué lado vino (P8)', () => {
    const releidaCon = (respondedBy: 'invited' | 'inviter') =>
      vi.mocked(getChallenge).mockResolvedValue(
        comoInvitada({
          receivedInvitations: [
            invitacion({ status: 'aceptada', respondedAt: '2026-10-08T12:00:00.000Z', respondedBy }),
          ],
        }) as never,
      );
    const intentar = async (que: 'aceptar' | 'rechazar', lado: 'invited' | 'inviter') => {
      const user = userEvent.setup();
      vi.mocked(respondInvitation).mockRejectedValue(fallo(409, YA_RESPONDIDA));
      render(<ChallengeDetailPage />);
      const s = await seccion();
      releidaCon(lado);
      if (que === 'aceptar') {
        await user.click(aceptar());
      } else {
        await user.click(rechazar());
        await user.click(
          within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sí, rechazar la invitación' }),
        );
      }
      // El aviso que la ficha devuelve al bloque, junto a donde estaban los botones.
      return (await within(s).findByText(/^Esta invitación ya (figura|figuraba|estaba)/)).textContent ?? '';
    };

    /*
     * I-19 (#357, 14-10-2026): desde ese día quien invita no registra respuestas
     * de otra organización. Un `inviter` sólo puede venir de una respuesta
     * anterior, y el texto lo dice: ya no «antes de este envío», que daba a
     * entender que la había registrado mientras tanto.
     */
    it('quería RECHAZAR y la había registrado QUIEN INVITA: lo dice, que fue antes de I-19, y con quién hablarlo', async () => {
      const texto = await intentar('rechazar', 'inviter');
      expect(texto).toContain(
        'Esta invitación ya figuraba como aceptada: la registró quien invita, cuando la plataforma todavía se lo permitía (hoy sólo responde la organización invitada). Tu rechazo no se registró.',
      );
      expect(texto).not.toMatch(/antes de este envío|I-19/);
      expect(texto).toContain('hay que hablarlo con Agrícola Las Vegas Ltda.');
      // No se le atribuye a la organización invitada lo que no hizo.
      expect(texto).not.toMatch(/aceptada por Universidad de Ñuble|respondió tu organización/);
    });

    it('quería RECHAZAR y la había aceptado SU ORGANIZACIÓN: lo dice así', async () => {
      const texto = await intentar('rechazar', 'invited');
      expect(texto).toContain(
        'Esta invitación ya estaba aceptada por Universidad de Ñuble: la respuesta se registró antes de este envío. Tu rechazo no se registró.',
      );
      expect(texto).not.toMatch(/registró quien invita/);
    });

    it('quería ACEPTAR y la había registrado QUIEN INVITA: no hace falta responder, pero se dice quién fue y que fue antes de I-19', async () => {
      const texto = await intentar('aceptar', 'inviter');
      expect(texto).toContain(
        'Esta invitación ya figura como aceptada: la registró quien invita, cuando la plataforma todavía se lo permitía (hoy sólo responde la organización invitada). No hace falta responder otra vez',
      );
      expect(texto).not.toMatch(/antes de este envío/);
      expect(texto).toContain('si no era lo acordado, consúltalo con Agrícola Las Vegas Ltda.');
      expect(texto).not.toMatch(/no se registró/);
    });

    it('quería ACEPTAR y ya la había aceptado SU ORGANIZACIÓN: quedó como se quería', async () => {
      const texto = await intentar('aceptar', 'invited');
      expect(texto).toContain(
        'Esta invitación ya estaba aceptada por Universidad de Ñuble: la respuesta se registró antes de este envío, y Agrícola Las Vegas Ltda. ya la ve. No hace falta responder otra vez.',
      );
      expect(texto).not.toMatch(/no se registró|registró quien invita/);
    });

    it('la ficha, ya releída, lo deja dicho también en el bloque: «Quién respondió»', async () => {
      await intentar('rechazar', 'inviter');
      const s = screen.getByRole('region', { name: 'La invitación de tu organización' });
      expect(within(s).getByText('Quién respondió').parentElement!.querySelector('dd')!.textContent).toBe(
        'Quien invita, no tu organización',
      );
      expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
    });
  });

  /*
   * 404 al responder: la invitación venció, o ya figura rechazada (la rechazó
   * otra persona de la organización, o lo anotó quien invita). El servidor
   * entrega el cuerpo de una inventada y no dice cuál de las dos fue.
   */
  it('venció o ya figura rechazada (404): no adivina cuál fue, enumera las dos, y no nombra lo que no existe', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(404, NO_EXISTE_LA_INVITACION));
    render(<ChallengeDetailPage />);
    await seccion();
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(aceptar());

    await screen.findByRole('heading', { level: 1, name: 'Ya no puedes leer este desafío' });
    const texto = screen.getByRole('status').textContent ?? '';
    expect(texto).toContain(
      'Esta invitación ya no está disponible: venció su plazo o ya se registró un rechazo.',
    );
    expect(texto).toMatch(/Este envío no se registró\./);
    // «Se retiró» nombraba algo que no existe: ninguna ruta retira una invitación.
    expect(texto).not.toMatch(/retir/i);
    // La frase cruda del 404 no se pinta: diría «no existe» de algo que se acaba de leer.
    expect(texto).not.toContain(NO_EXISTE_LA_INVITACION);
    expect(texto).not.toMatch(/VT_|409|404/);
  });

  it('lo mismo al RECHAZAR una que ya venció (404): la confirmación se cierra y lo explica', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(404, NO_EXISTE_LA_INVITACION));
    render(<ChallengeDetailPage />);
    await seccion();
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(rechazar());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sí, rechazar la invitación' }),
    );

    const titulo = await screen.findByRole('heading', { level: 1, name: 'Ya no puedes leer este desafío' });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/venció su plazo o ya se registró un rechazo/);
    expect(respondInvitation).toHaveBeenCalledTimes(1);
  });

  it('sin conexión: el error junto a los botones, lo escrito sigue ahí y se puede reintentar', async () => {
    const user = userEvent.setup();
    const SIN_RED = 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo; lo que no se guardó sigue en pantalla.';
    vi.mocked(respondInvitation).mockRejectedValueOnce(
      Object.assign(new Error(SIN_RED), { status: 0, code: 'VT_SIN_CONEXION' }),
    );
    render(<ChallengeDetailPage />);
    const s = await seccion();
    await user.type(campoDeNota(s), 'Podemos.');
    await user.click(aceptar());

    const alerta = await within(s).findByRole('alert');
    expect(alerta.textContent).toBe(SIN_RED);
    await waitFor(() => expect(document.activeElement).toBe(alerta));
    // No se releyó: no hubo respuesta del servidor que revalidar.
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect((campoDeNota(s) as HTMLTextAreaElement).value).toBe('Podemos.');

    // El reintento es un envío nuevo, y sólo uno.
    vi.mocked(respondInvitation).mockResolvedValueOnce({} as never);
    await user.click(aceptar());
    await waitFor(() => expect(respondInvitation).toHaveBeenCalledTimes(2));
    expect(respondInvitation).toHaveBeenLastCalledWith('inv-1', 'aceptada', 'Podemos.');
  });

  it('axe sin violaciones en la pantalla que explica que ya no se lee', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(404, NO_EXISTE_LA_INVITACION));
    const { container } = render(<ChallengeDetailPage />);
    await seccion();
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(aceptar());
    await screen.findByRole('heading', { level: 1, name: 'Ya no puedes leer este desafío' });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('ficha del desafío · se decide por `access`, no por la lista (0089, #343)', () => {
  const propio = (over: Record<string, unknown> = {}) => {
    // A la dueña `receivedInvitations` le llega AUSENTE, no `[]`.
    const { receivedInvitations: _fuera, ...resto } = comoInvitada({
      ownedByActiveOrganization: true,
      organizationName: 'Universidad de Ñuble',
      access: 'owner',
      visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 2 },
      priority: 'alta',
      ...over,
    });
    return resto;
  };

  it('la DUEÑA, sin `receivedInvitations`: su ficha de siempre, sin bloque de invitación', async () => {
    const desafio = propio();
    expect('receivedInvitations' in desafio).toBe(false);
    vi.mocked(getChallenge).mockResolvedValue(desafio as never);
    render(<ChallengeDetailPage />);

    await waitFor(() => expect(screen.getByTestId('ciclo').getAttribute('data-presentado-por')).toBe('PROPIO'));
    expect(screen.getByTestId('matching')).toBeDefined();
    expect(screen.getByTestId('m13')).toBeDefined();
    expect(screen.getByRole('button', { name: /Formular proyecto/ })).toBeDefined();
    expect(screen.getByText(/Prioridad:/)).toBeDefined();
    expect(screen.queryByRole('region', { name: /invitaci/i })).toBeNull();
    expect(screen.queryByText('Sólo lectura.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
  });

  it('quien REVISA, sin `receivedInvitations`: la revisión externa de la 0081, sin bloque de invitación', async () => {
    vi.mocked(getChallenge).mockResolvedValue(
      propio({
        ownedByActiveOrganization: false,
        organizationName: 'Agrícola Las Vegas Ltda.',
        access: 'admissibility_review',
        status: 'submitted',
        visibility: 'private',
        // A quien REVISA sí le llega: lee la necesidad de origen (0081).
        needId: 'need-1',
        visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: null },
      }) as never,
    );
    vi.mocked(getNeed).mockRejectedValue(new Error('no importa aquí'));
    vi.mocked(listNeedDocuments).mockResolvedValue([]);
    render(<ChallengeDetailPage />);

    await waitFor(() =>
      expect(screen.getByTestId('ciclo').getAttribute('data-presentado-por')).toBe('Agrícola Las Vegas Ltda.'),
    );
    // Quien revisa SÍ lee la necesidad de origen: eso no cambió. Se ESPERA: la
    // petición sale de un efecto que corre después de pintar el ciclo, y
    // afirmarlo en el mismo instante era una carrera. Con la máquina cargada
    // falló en la suite completa del 13-10-2026 («Number of calls: 0»), y a
    // solas pasaba 3 de 3.
    await waitFor(() => expect(getNeed).toHaveBeenCalledWith('need-1'));
    expect(screen.getByText('Sólo lectura.').parentElement?.textContent).toMatch(/revisión de admisibilidad/);
    expect(screen.queryByRole('region', { name: /invitaci/i })).toBeNull();
  });

  it('CONTRA: `access: owner` con una lista que no debería venir no vuelve invitada a la dueña', async () => {
    vi.mocked(getChallenge).mockResolvedValue({ ...propio(), receivedInvitations: [invitacion()] } as never);
    render(<ChallengeDetailPage />);
    await waitFor(() => expect(screen.getByTestId('ciclo')).toBeDefined());
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
    expect(screen.getByTestId('matching')).toBeDefined();
  });

  it('CONTRA: `access: invitation` con la lista vacía sigue siendo sólo lectura, sin controles de nadie', async () => {
    vi.mocked(getChallenge).mockResolvedValue(comoInvitada({ receivedInvitations: [] }) as never);
    render(<ChallengeDetailPage />);
    const s = await seccion();
    expect(s.textContent).toMatch(/no envió ninguna invitación vigente/);
    expect(screen.queryByTestId('ciclo')).toBeNull();
    expect(screen.queryByTestId('matching')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
  });

  /*
   * La sesión de este fichero es `gestor_institucional`, un rol que EDITA. Si la
   * ficha se guiara por el rol y por `ownedByActiveOrganization`, y ese booleano
   * faltara, la invitada vería matching, financiamiento, proyectos y «Guardar».
   * `access: "invitation"` basta para cerrarla.
   */
  it.each([
    ['ausente', undefined],
    ['en `true`, que contradice a `access`', true],
  ])('CONTRA: `access: invitation` con `ownedByActiveOrganization` %s sigue siendo sólo lectura', async (_caso, valor) => {
    const { ownedByActiveOrganization: _fuera, ...sinBooleano } = comoInvitada();
    vi.mocked(getChallenge).mockResolvedValue(
      (valor === undefined ? sinBooleano : { ...sinBooleano, ownedByActiveOrganization: valor }) as never,
    );
    render(<ChallengeDetailPage />);
    await seccion();

    expect(screen.queryByTestId('ciclo')).toBeNull();
    expect(screen.queryByTestId('matching')).toBeNull();
    expect(screen.queryByTestId('m13')).toBeNull();
    expect(screen.queryByRole('button', { name: /Guardar borrador/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Formular proyecto/ })).toBeNull();
    expect(screen.getByText('Sólo lectura.')).toBeDefined();
    expect(getNeed).not.toHaveBeenCalled();
    for (const nombre of ['Título', 'Objetivo', 'Alcance']) {
      expect((screen.getByLabelText(nombre) as HTMLInputElement).readOnly).toBe(true);
    }
  });

  /*
   * C-5. El API de hoy manda `needId: null` a la invitada. Uno anterior —la web
   * se despliega antes que él— sí mandaba el identificador. La ficha no pide
   * nada con él ni lo enlaza: la condición es «quien revisa», no «hay needId».
   */
  it('CONTRA: si un API anterior a C-5 manda `needId` a la invitada, no se pide la necesidad ni se enlaza', async () => {
    vi.mocked(getChallenge).mockResolvedValue(comoInvitada({ needId: 'need-1' }) as never);
    render(<ChallengeDetailPage />);
    await seccion();

    expect(getNeed).not.toHaveBeenCalled();
    expect(listNeedDocuments).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /necesidad de origen/ })).toBeNull();
    expect(document.querySelector('a[href*="need-1"]')).toBeNull();
  });

  it('un estado de invitación que no se esperaba se nombra y no ofrece responder', async () => {
    // El contrato sólo entrega vigentes. Si un día llega una rechazada, se dice
    // «Rechazada», no el código, y no hay botones.
    vi.mocked(getChallenge).mockResolvedValue(
      comoInvitada({ receivedInvitations: [invitacion({ status: 'rechazada' })] }) as never,
    );
    render(<ChallengeDetailPage />);
    const s = await seccion();
    expect(within(s).getByText('Rechazada')).toBeDefined();
    expect(within(s).queryByText('rechazada')).toBeNull();
    expect(within(s).getByText('Figura como rechazada. Esta invitación ya no admite respuesta.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rechazar…' })).toBeNull();
  });
});

/**
 * El criterio de la issue: «la pantalla deja de decir "Visibilidad: Ecosistema"
 * si eso no describe quién lo ve: dice quién puede verlo». Y LEARN-056, regla 3:
 * la política que amplía quién lee (0089) lleva el rótulo de la dueña que lo dice.
 */
describe('ficha del desafío · la DUEÑA lee quién puede verlo, con las invitadas (0089, #343)', () => {
  const dePropio = (over: Record<string, unknown> = {}) => {
    const { receivedInvitations: _fuera, ...resto } = comoInvitada({
      ownedByActiveOrganization: true,
      organizationName: 'Universidad de Ñuble',
      access: 'owner',
      ...over,
    });
    return resto;
  };
  const cabecera = async (desafio: Record<string, unknown>) => {
    vi.mocked(getChallenge).mockResolvedValue(desafio as never);
    const { container } = render(<ChallengeDetailPage />);
    await screen.findByTestId('ciclo');
    return (container.textContent ?? '').replace(/\s+/g, ' ');
  };

  it('publicado con dos organizaciones invitadas: las cuenta, y no dice «Ecosistema»', async () => {
    const texto = await cabecera(
      dePropio({ visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 2 } }),
    );
    expect(texto).toContain(
      'Visibilidad: Tu organización, la Secretaría Técnica y 2 organizaciones invitadas a colaborar, que lo leen sin poder cambiarlo. Guardar no publica.',
    );
    expect(texto).not.toMatch(/Ecosistema/);
  });

  it('publicado y sin invitar a nadie: sólo su organización y la Secretaría Técnica', async () => {
    const texto = await cabecera(
      dePropio({ visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 0 } }),
    );
    expect(texto).toContain(
      'Visibilidad: Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo. Guardar no publica.',
    );
    expect(texto).not.toMatch(/Ecosistema|invitada/);
  });

  it('una sola invitada, en singular', async () => {
    const texto = await cabecera(
      dePropio({ visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 1 } }),
    );
    expect(texto).toContain('la Secretaría Técnica y 1 organización invitada a colaborar, que lo leen');
  });
});

describe('ficha del desafío · quien NO fue invitada (0089, #343)', () => {
  it('el mismo «no disponible» de un desafío que no existe, sin insinuar nada', async () => {
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    const { container } = render(<ChallengeDetailPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Desafío no disponible' })).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe(NO_EXISTE);
    expect(screen.getByRole('link', { name: 'Desafíos' }).getAttribute('href')).toBe('/challenges');
    // Ni una palabra sobre invitaciones, plazos u organizaciones: no se sabe
    // —ni se dice— si el desafío existe.
    expect(container.textContent).not.toMatch(/invit|plazo|Agrícola|venci|rechaz/i);
    expect(respondInvitation).not.toHaveBeenCalled();
  });

  it('dice qué pasó y qué hacer: la frase del servidor y una salida que es un enlace de verdad', async () => {
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    const { container } = render(<ChallengeDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Desafío no disponible' });

    expect(screen.getByText('Vuelve a Desafíos para ver los que tu organización puede leer.')).toBeDefined();
    const salida = screen.getByRole('link', { name: 'Volver a Desafíos' });
    expect(salida.tagName).toBe('A');
    expect(salida.getAttribute('href')).toBe('/challenges');
    // Ni códigos ni identificadores: sólo la frase.
    expect(container.textContent).not.toMatch(/VT_|404|ch-77/);
    expect(await axe(container)).toHaveNoViolations();
  });

  /*
   * 404 INDISTINGUIBLE. El servidor entrega la misma respuesta —estado y
   * frase— a un id inventado y a un desafío que existe y no es para esta
   * organización; eso lo mide el API (`m04-la-invitada-lee-y-responde-http`).
   * Lo que se mide AQUÍ es que la pantalla no añade ninguna diferencia propia:
   * el marcado entero depende sólo de la frase. Lo demás que viaje en el error
   * (código interno, detalles) no llega al documento.
   */
  it('el 404 se pinta igual sea cual sea el resto del error: el marcado sólo depende de la frase', async () => {
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    const primera = render(<ChallengeDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Desafío no disponible' });
    const marcado = primera.container.innerHTML;
    primera.unmount();

    // Mismo estado HTTP y misma frase, con otro código interno en el error:
    // la pantalla no pinta el código, así que no puede cambiar.
    vi.mocked(getChallenge).mockRejectedValue(
      Object.assign(new Error(NO_EXISTE), { status: 404, code: 'OTRO_CODIGO', details: [{ reason: 'x' }] }),
    );
    const segunda = render(<ChallengeDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Desafío no disponible' });
    expect(segunda.container.innerHTML).toBe(marcado);
  });

  it('sin conexión al abrir: la misma pantalla, con la frase del cliente que dice qué hacer', async () => {
    const SIN_RED =
      'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo; lo que no se guardó sigue en pantalla.';
    vi.mocked(getChallenge).mockRejectedValue(
      Object.assign(new Error(SIN_RED), { status: 0, code: 'VT_SIN_CONEXION' }),
    );
    render(<ChallengeDetailPage />);
    await screen.findByRole('heading', { level: 1, name: 'Desafío no disponible' });
    expect(screen.getByRole('alert').textContent).toBe(SIN_RED);
    expect(screen.getByRole('link', { name: 'Volver a Desafíos' })).toBeDefined();
  });
});
