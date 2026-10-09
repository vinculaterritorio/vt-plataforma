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
  // Le llega, pero la necesidad no es suya: no se pide ni se enlaza.
  needId: 'need-1',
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

const NO_EXISTE = 'Ese desafío no existe o no está disponible.';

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
    // El `needId` viaja, pero pedir la necesidad daría un 404.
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
    expect(quien.textContent).toMatch(/las personas de Universidad de Ñuble/);
    // Y los dos botones lo llevan como descripción.
    expect(aceptar().getAttribute('aria-describedby')).toBe(quien.id);
    expect(rechazar().getAttribute('aria-describedby')).toBe(quien.id);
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

    within(s).getByLabelText(/Nota para Agrícola Las Vegas Ltda\./).focus();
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
    await user.type(within(s).getByLabelText(/Nota para/), '  Podemos partir en noviembre.  ');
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
    expect(dialogo.textContent).toMatch(/Agrícola Las Vegas Ltda\. verá que Universidad de Ñuble rechazó/);
    expect(dialogo.textContent).toMatch(/No se puede deshacer desde aquí/);
    expect(dialogo.textContent).toMatch(/dejará de leerlo/);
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

    await user.type(within(s).getByLabelText(/Nota para/), 'Sin capacidad este semestre.');
    await user.click(rechazar());
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo.textContent).toMatch(/junto con la nota que escribiste/);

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

describe('ficha del desafío · responder falla (0089, #343)', () => {
  const VENCIDA =
    'Esa invitación venció y ya no se puede responder. Si sigue interesando, pide a la organización que la envió que te invite de nuevo.';
  const YA_RESPONDIDA = 'Esa invitación ya no está pendiente.';

  it('plazo vencido: la frase del servidor, y que ya no se lee', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(409, VENCIDA));
    render(<ChallengeDetailPage />);
    await seccion();
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(aceptar());

    await screen.findByRole('heading', { level: 1, name: 'Ya no puedes leer este desafío' });
    const texto = screen.getByRole('status').textContent ?? '';
    expect(texto).toContain(VENCIDA);
    expect(texto).toMatch(/Tu respuesta no se registró/);
    expect(texto).toMatch(/contacta a Agrícola Las Vegas Ltda\./);
    expect(texto).not.toMatch(/VT_|409|404/);
  });

  it('ya respondida por otra persona (aceptada): lo dice, sin ofrecer responder otra vez', async () => {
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
    expect(aviso.textContent).toMatch(/ya estaba aceptada: alguien de Universidad de Ñuble respondió antes/);
    expect(aviso.textContent).toMatch(/Tu respuesta no se registró/);
    expect(screen.queryByRole('button', { name: 'Aceptar la invitación' })).toBeNull();
    // Y es otro texto que el del plazo vencido.
    expect(aviso.textContent).not.toContain('venció');
  });

  it('ya respondida y rechazada por otra persona: la frase del servidor, y que ya no se lee', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(409, YA_RESPONDIDA));
    render(<ChallengeDetailPage />);
    await seccion();
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(aceptar());

    await screen.findByRole('heading', { level: 1, name: 'Ya no puedes leer este desafío' });
    expect(screen.getByRole('status').textContent).toContain(YA_RESPONDIDA);
  });

  it('404 al responder: no adivina cuál fue el caso, los enumera', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(
      fallo(404, 'Esa invitación no existe o no está disponible.'),
    );
    render(<ChallengeDetailPage />);
    await seccion();
    vi.mocked(getChallenge).mockRejectedValue(fallo(404, NO_EXISTE));
    await user.click(aceptar());

    await screen.findByRole('heading', { level: 1, name: 'Ya no puedes leer este desafío' });
    expect(screen.getByRole('status').textContent).toMatch(
      /ya no está disponible: venció su plazo, ya se respondió o se retiró/,
    );
  });

  it('sin conexión: el error junto a los botones, lo escrito sigue ahí y se puede reintentar', async () => {
    const user = userEvent.setup();
    const SIN_RED = 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo; lo que no se guardó sigue en pantalla.';
    vi.mocked(respondInvitation).mockRejectedValueOnce(
      Object.assign(new Error(SIN_RED), { status: 0, code: 'VT_SIN_CONEXION' }),
    );
    render(<ChallengeDetailPage />);
    const s = await seccion();
    await user.type(within(s).getByLabelText(/Nota para/), 'Podemos.');
    await user.click(aceptar());

    const alerta = await within(s).findByRole('alert');
    expect(alerta.textContent).toBe(SIN_RED);
    await waitFor(() => expect(document.activeElement).toBe(alerta));
    // No se releyó: no hubo respuesta del servidor que revalidar.
    expect(getChallenge).toHaveBeenCalledTimes(1);
    expect((within(s).getByLabelText(/Nota para/) as HTMLTextAreaElement).value).toBe('Podemos.');

    // El reintento es un envío nuevo, y sólo uno.
    vi.mocked(respondInvitation).mockResolvedValueOnce({} as never);
    await user.click(aceptar());
    await waitFor(() => expect(respondInvitation).toHaveBeenCalledTimes(2));
    expect(respondInvitation).toHaveBeenLastCalledWith('inv-1', 'aceptada', 'Podemos.');
  });

  it('axe sin violaciones en la pantalla que explica que ya no se lee', async () => {
    const user = userEvent.setup();
    vi.mocked(respondInvitation).mockRejectedValue(fallo(409, VENCIDA));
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
        visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: null },
      }) as never,
    );
    vi.mocked(getNeed).mockRejectedValue(new Error('no importa aquí'));
    vi.mocked(listNeedDocuments).mockResolvedValue([]);
    render(<ChallengeDetailPage />);

    await waitFor(() =>
      expect(screen.getByTestId('ciclo').getAttribute('data-presentado-por')).toBe('Agrícola Las Vegas Ltda.'),
    );
    // Quien revisa SÍ lee la necesidad de origen: eso no cambió.
    expect(getNeed).toHaveBeenCalledWith('need-1');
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
});
