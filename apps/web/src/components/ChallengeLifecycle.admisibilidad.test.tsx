/**
 * El ciclo del desafío cuando la admisibilidad la revisa OTRA organización —
 * migración 0081, decisión del dueño, ratificada el 07-10-2026:
 * enviar a revisión comparte el desafío con la Secretaría Técnica.
 *
 * El defecto que esto cierra, medido ese día: una empresa enviaba su desafío y
 * nadie podía revisarlo nunca. En pantalla hay dos lados, y los dos se miden:
 *
 *  A. LA EMPRESA. Antes de enviar tiene que leer QUIÉN lo va a ver —guardar no
 *     publica; enviar a revisión sí comparte— y después de enviar tiene que
 *     saber que está en revisión y por quién, sin botones de revisión que el
 *     servidor le va a negar.
 *  B. LA SECRETARÍA TÉCNICA. Ve el estado y los tres resultados de la revisión,
 *     y NADA de lo que es de la dueña: ni cierre, ni prioridad, ni
 *     clasificación, ni historial. Y no se piden al servidor, que respondería
 *     404.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { ChallengeLifecycle } from './ChallengeLifecycle';
import {
  listChallengeTaxonomies,
  reviewChallenge,
  submitChallenge,
  type Challenge,
} from '@/services/challenges';
import { listTaxonomy } from '@/services/capabilities';
import { getAuditLog, getTiempos } from '@/services/audit';

expect.extend(toHaveNoViolations);

vi.mock('@/services/capabilities', () => ({ listTaxonomy: vi.fn() }));
vi.mock('@/services/audit', () => ({
  getAuditLog: vi.fn(),
  getTiempos: vi.fn(async () => ({ cicloHoras: null, tramos: [] })),
}));
vi.mock('@/services/challenges', async () => {
  const real = await vi.importActual<typeof import('@/services/challenges')>(
    '@/services/challenges',
  );
  return {
    ...real,
    listChallengeTaxonomies: vi.fn(),
    addChallengeTaxonomy: vi.fn(),
    removeChallengeTaxonomy: vi.fn(),
    submitChallenge: vi.fn(),
    reviewChallenge: vi.fn(),
    sendChallengeToMatching: vi.fn(),
    closeChallenge: vi.fn(),
    setChallengePriority: vi.fn(),
  };
});

const EMPRESA = 'Agrícola Las Vegas Ltda.';
const QUIEN_LO_VE =
  'Al enviarlo, la Secretaría Técnica podrá leer este desafío, la necesidad de origen y sus documentos para revisar su admisibilidad. Nadie más.';

const desafio = (over: Partial<Challenge> = {}): Challenge => ({
  id: 'ch-81',
  version: 1,
  needId: 'need-9',
  title: 'Frío en poscosecha',
  objective: 'Reducir la pérdida de fruta',
  scope: 'Packing de Chillán',
  status: 'draft',
  visibility: 'private',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  organizationName: EMPRESA,
  ownedByActiveOrganization: true,
  ...over,
});

/** Texto visible con los espacios colapsados: los párrafos van partidos en líneas. */
const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

beforeEach(() => {
  vi.mocked(listChallengeTaxonomies).mockReset().mockResolvedValue([]);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
  vi.mocked(getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(getTiempos).mockReset().mockResolvedValue({ cicloHoras: null, tramos: [] });
  vi.mocked(reviewChallenge).mockReset();
  vi.mocked(submitChallenge).mockReset();
});

/** La empresa: escribe (`canAct`) y no revisa. */
const comoEmpresa = async (c: Challenge) => {
  const vista = render(
    <ChallengeLifecycle challenge={c} canAct canReview={false} onChanged={vi.fn()} />,
  );
  await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
  return vista;
};

/**
 * La Secretaría Técnica: no escribe lo ajeno, revisa, y el desafío es de otra organización.
 *
 * #350. Que pueda DECIDIR lo dice el servidor (`puedeDecidirAdmisibilidad`), no
 * el rol: el doble lo trae como lo entregaría el API a quien revisa y no creó
 * el desafío —`true` sólo mientras está en revisión—.
 */
const comoRevisora = (c: Challenge, onChanged = vi.fn(), canReview = true) =>
  render(
    <ChallengeLifecycle
      challenge={{
        puedeDecidirAdmisibilidad: canReview && c.status === 'submitted',
        ...c,
        ownedByActiveOrganization: false,
      }}
      canAct={false}
      canReview={canReview}
      onChanged={onChanged}
      revisionExterna={{ presentadoPor: EMPRESA }}
    />,
  );

describe('la empresa · antes de enviar sabe quién lo va a ver', () => {
  it('el texto está junto al botón, palabra por palabra, y el botón lo lleva como descripción', async () => {
    const { container } = await comoEmpresa(desafio({ status: 'draft' }));
    const boton = screen.getByRole('button', { name: 'Enviar a revisión de admisibilidad' });
    const idNota = boton.getAttribute('aria-describedby');
    expect(idNota, 'el botón tiene que describirse con el aviso').toBeTruthy();
    const nota = container.querySelector(`#${idNota}`)!;
    expect(texto(nota)).toBe(QUIEN_LO_VE);
    // Junto al botón: la nota va inmediatamente antes del grupo que lo contiene.
    expect(nota.nextElementSibling?.contains(boton)).toBe(true);
  });

  it('enviar llama a la acción y entrega el desafío actualizado', async () => {
    const enviado = desafio({ status: 'submitted' });
    vi.mocked(submitChallenge).mockResolvedValue(enviado);
    const onChanged = vi.fn();
    render(<ChallengeLifecycle challenge={desafio()} canAct canReview={false} onChanged={onChanged} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Enviar a revisión de admisibilidad' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(enviado));
    expect(submitChallenge).toHaveBeenCalledWith('ch-81');
  });

  it('el aviso no se ofrece a quien no puede enviar, ni cuando ya se envió', async () => {
    const { container, unmount } = render(
      <ChallengeLifecycle challenge={desafio()} canAct={false} canReview={false} onChanged={vi.fn()} />,
    );
    await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
    expect(texto(container)).not.toContain('Al enviarlo, la Secretaría Técnica');
    unmount();
    const enviada = await comoEmpresa(desafio({ status: 'submitted' }));
    expect(texto(enviada.container)).not.toContain('Al enviarlo, la Secretaría Técnica');
  });
});

describe('la empresa · después de enviar', () => {
  it('dice que está en revisión, por quién, y qué va a pasar', async () => {
    await comoEmpresa(desafio({ status: 'submitted' }));
    const estado = screen.getByText('En revisión por la Secretaría Técnica').closest('[role="status"]')!;
    expect(texto(estado)).toContain('Mientras lo revisa no se puede editar; su decisión aparecerá aquí.');
  });

  it('no le ofrece los botones de revisión, que el servidor le negaría', async () => {
    await comoEmpresa(desafio({ status: 'submitted' }));
    expect(screen.queryByRole('button', { name: /declarar admisible/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /pedir antecedentes/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /declarar inadmisible/i })).toBeNull();
    expect(screen.queryByLabelText(/qué falta, o por qué no es admisible/i)).toBeNull();
    // Lo que SÍ es suyo sigue ahí: retirar su propio desafío.
    expect(screen.getByRole('button', { name: 'Retirar de la revisión y cerrar' })).toBeDefined();
  });

  it('devuelto con antecedentes: lee qué se pidió y quién lo pidió, y puede reenviar', async () => {
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeInfoRequested',
        performedByAi: false,
        actorDisplayName: null,
        occurredAt: '2026-10-02T12:00:00.000Z',
        // #287: el historial trae ids y códigos; la solicitud viene del desafío.
        detail: { from: 'submitted', to: 'draft' },
        reviewerOrganizationName: 'Secretaría Técnica Ñuble',
      },
    ]);
    await comoEmpresa(desafio({ status: 'draft', infoRequest: 'Falta el volumen anual de fruta.' }));
    expect(screen.getByText('Se pidieron antecedentes')).toBeDefined();
    expect(
      await screen.findByText(
        'Lo decidió Secretaría Técnica Ñuble. Se pidió: Falta el volumen anual de fruta.',
      ),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Enviar a revisión de admisibilidad' })).toBeDefined();
  });

  it('admitido por la Secretaría Técnica: el historial dice quién decidió', async () => {
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeAdmitted',
        performedByAi: false,
        actorDisplayName: null,
        occurredAt: '2026-10-02T13:00:00.000Z',
        detail: { from: 'submitted', to: 'admissible' },
        reviewerOrganizationName: 'Secretaría Técnica Ñuble',
      },
    ]);
    await comoEmpresa(desafio({ status: 'admissible', reviewedAt: '2026-10-02T13:00:00.000Z' }));
    expect(await screen.findByText('Declarado admisible')).toBeDefined();
    expect(screen.getByText('Lo decidió Secretaría Técnica Ñuble.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Enviar a matching' })).toBeDefined();
  });

  it('admisible: junto a «Enviar a matching» no dice que sólo lo ve su organización', async () => {
    // Quien lo revisó lo sigue leyendo después de decidir: «sólo lo ve tu
    // organización» era falso justo al lado del botón que lo publica.
    const { container } = await comoEmpresa(desafio({ status: 'admissible' }));
    const pagina = texto(container);
    expect(pagina).toContain(
      'Enviarlo a matching lo hace visible para el ecosistema. Hasta entonces lo ven tu organización y la Secretaría Técnica, que puede leerlo sin cambiarlo.',
    );
    expect(pagina).not.toMatch(/s[oó]lo lo ve tu organización/i);
  });
});

describe('la Secretaría Técnica · decide la admisibilidad y nada más', () => {
  it('ve quién lo presenta y los tres resultados de la revisión', () => {
    const { container } = comoRevisora(desafio({ status: 'submitted' }));
    expect(screen.getByRole('heading', { name: 'Revisión de admisibilidad' })).toBeDefined();
    expect(texto(container)).toContain(`${EMPRESA} envió este desafío a revisión.`);
    expect(screen.getByRole('button', { name: 'Declarar admisible' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Pedir antecedentes' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Declarar inadmisible' })).toBeDefined();
    expect(texto(container)).toContain('Tu decisión queda en el historial del desafío, a nombre de tu organización');
  });

  it('lo que es de la dueña NO se muestra: cierre, envío, prioridad, clasificación, historial', () => {
    comoRevisora(desafio({ status: 'submitted' }));
    expect(screen.queryByRole('button', { name: /cerrar desafío|retirar de la revisión/i })).toBeNull();
    expect(screen.queryByLabelText(/motivo del cierre/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /enviar a revisión/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /enviar a matching/i })).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('heading', { name: /^prioridad$/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: /clasificación/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: /historial/i })).toBeNull();
    expect(screen.queryByRole('heading', { name: /^tiempos$/i })).toBeNull();
    // Sólo los tres botones de la decisión.
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('y no se le PIDE al servidor lo que respondería 404', async () => {
    comoRevisora(desafio({ status: 'submitted' }));
    // Un tic para que los efectos corran; si se pidiera, ya habría salido.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Declarar admisible' })).toBeDefined());
    expect(listChallengeTaxonomies).not.toHaveBeenCalled();
    expect(getAuditLog).not.toHaveBeenCalled();
    expect(getTiempos).not.toHaveBeenCalled();
    expect(listTaxonomy).not.toHaveBeenCalled();
  });

  it('declarar admisible registra la decisión y entrega el desafío actualizado', async () => {
    const admitido = desafio({ status: 'admissible', ownedByActiveOrganization: false });
    vi.mocked(reviewChallenge).mockResolvedValue(admitido);
    const onChanged = vi.fn();
    comoRevisora(desafio({ status: 'submitted' }), onChanged);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Declarar admisible' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(admitido));
    expect(reviewChallenge).toHaveBeenCalledWith('ch-81', 'admisible');
    // Tampoco después de decidir se pide el historial ajeno.
    expect(getAuditLog).not.toHaveBeenCalled();
    expect(getTiempos).not.toHaveBeenCalled();
  });

  it('pedir antecedentes exige decir qué falta; con el texto, lo manda recortado', async () => {
    vi.mocked(reviewChallenge).mockResolvedValue(desafio({ status: 'draft' }));
    comoRevisora(desafio({ status: 'submitted' }));
    const boton = screen.getByRole('button', { name: 'Pedir antecedentes' }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/qué falta, o por qué no es admisible/i), {
      target: { value: '  Falta el volumen anual de fruta.  ' },
    });
    expect(boton.disabled).toBe(false);
    fireEvent.click(boton);
    await waitFor(() =>
      expect(reviewChallenge).toHaveBeenCalledWith('ch-81', 'antecedentes', 'Falta el volumen anual de fruta.'),
    );
  });

  it('si el servidor rechaza la decisión, el mensaje se lee junto a los botones', async () => {
    vi.mocked(reviewChallenge).mockRejectedValue(
      new Error('Este desafío no está esperando revisión de admisibilidad: ya se decidió.'),
    );
    comoRevisora(desafio({ status: 'submitted' }));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Declarar admisible' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/ya se decidió/);
  });

  it('tras pedir antecedentes dice que el desafío volvió y que dejará de verlo', () => {
    const { container } = comoRevisora(
      desafio({ status: 'draft', infoRequest: 'Falta el volumen anual de fruta.' }),
    );
    expect(screen.getByText('Pediste antecedentes')).toBeDefined();
    expect(texto(container)).toContain(`El desafío volvió a ${EMPRESA} para que complete lo que falta.`);
    expect(texto(container)).toContain('Dejarás de verlo hasta que lo envíe otra vez a revisión');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('ya admitido: lo dice y no ofrece ningún control', () => {
    const { container } = comoRevisora(desafio({ status: 'admissible' }));
    expect(texto(container)).toContain('La admisibilidad de este desafío ya se decidió: se declaró admisible.');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('con un rol que no revisa, consulta y se le dice de quién es la decisión', () => {
    const { container } = comoRevisora(desafio({ status: 'submitted' }), vi.fn(), false);
    expect(texto(container)).toContain('Decidir su admisibilidad corresponde a quien gestiona en tu organización.');
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('teclado: nota y los tres botones, en el orden en que se leen', async () => {
    const user = userEvent.setup();
    comoRevisora(desafio({ status: 'submitted' }));
    const nota = screen.getByLabelText(/qué falta, o por qué no es admisible/i);
    await user.tab();
    expect(document.activeElement).toBe(nota);
    await user.keyboard('Falta el volumen anual de fruta.');
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Declarar admisible' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Pedir antecedentes' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Declarar inadmisible' }));
  });

  it('pasa axe en revisión, devuelto y ya decidido; y la empresa, antes y después de enviar', async () => {
    for (const estado of ['submitted', 'draft', 'admissible', 'closed'] as const) {
      const { container, unmount } = comoRevisora(
        desafio({
          status: estado,
          infoRequest: estado === 'draft' ? 'Falta el volumen anual de fruta.' : null,
          closedAt: estado === 'closed' ? '2026-10-02T10:00:00.000Z' : null,
          closureReason: estado === 'closed' ? 'No corresponde al territorio del piloto.' : null,
        }),
      );
      expect(await axe(container), `revisora · ${estado}`).toHaveNoViolations();
      unmount();
    }
    for (const estado of ['draft', 'submitted'] as const) {
      const { container, unmount } = await comoEmpresa(desafio({ status: estado }));
      expect(await axe(container), `empresa · ${estado}`).toHaveNoViolations();
      unmount();
      vi.mocked(listChallengeTaxonomies).mockClear();
    }
  });
});
