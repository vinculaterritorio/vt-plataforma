/**
 * Cerrar lo propio en revisión es RETIRARLO, no declararlo inadmisible — #350,
 * E1 del concilio del 13-10-2026 (tercera ronda).
 *
 * La organización dueña puede cerrar su desafío mientras la Secretaría Técnica
 * lo revisa. Eso no cambia. Lo que cambia es lo que la pantalla dice:
 *
 *  1. ANTES de pulsar, con el desafío `submitted`: la acción se llama «Retirar
 *     de la revisión y cerrar», y se dice en texto que lo retira de la revisión
 *     de la Secretaría Técnica y que un desafío cerrado no se reabre. Sigue
 *     exigiendo el motivo.
 *  2. DESPUÉS: el aviso de «Cerrado» y el historial dicen «Retirado por su
 *     organización» cuando el servidor lo indica (`closedAs`), y nunca
 *     «inadmisible». Sin el dato —un API anterior, o quien no lee el
 *     historial— dicen «Cerrado» a secas: falla hacia lo neutro.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { ChallengeLifecycle } from './ChallengeLifecycle';
import { closeChallenge, listChallengeTaxonomies, type Challenge } from '@/services/challenges';
import { listTaxonomy } from '@/services/capabilities';
import { getAuditLog, type AuditEvent } from '@/services/audit';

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

const MOTIVO = 'La empresa retiró el encargo por cambio de temporada.';
const ROTULO_RETIRO = 'Retirar de la revisión y cerrar';
const ROTULO_CIERRE = 'Cerrar desafío';

const desafio = (over: Partial<Challenge> = {}): Challenge => ({
  id: 'ch-350',
  version: 1,
  needId: null,
  title: 'Frío en poscosecha',
  objective: 'Reducir la pérdida de fruta',
  scope: 'Packing de Chillán',
  status: 'submitted',
  visibility: 'private',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-10-01T10:00:00.000Z',
  organizationName: 'Agrícola Las Vegas Ltda.',
  ownedByActiveOrganization: true,
  access: 'owner',
  puedeDecidirAdmisibilidad: false,
  motivoNoPuedeDecidirAdmisibilidad: null,
  ...over,
});

const cerrado = (over: Partial<Challenge> = {}) =>
  desafio({
    status: 'closed',
    closedAt: '2026-10-13T15:00:00.000Z',
    closureReason: MOTIVO,
    ...over,
  });

const evento = (eventType: string, detail: Record<string, unknown>, hora: string): AuditEvent =>
  ({
    eventType,
    performedByAi: false,
    occurredAt: `2026-10-13T${hora}:00.000Z`,
    detail,
  }) as AuditEvent;

const HISTORIAL_DE_UN_RETIRO = [
  evento('ChallengeSubmitted', { from: 'draft', to: 'submitted' }, '14:00'),
  evento('ChallengeClosed', { from: 'submitted', to: 'closed' }, '15:00'),
];

const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** En la organización dueña, con permiso para operar el ciclo (la empresa). */
const montar = async (c: Challenge, onChanged: (_c: Challenge) => void = vi.fn()) => {
  const vista = render(
    <ChallengeLifecycle challenge={c} canAct canReview={false} onChanged={onChanged} />,
  );
  await waitFor(() => expect(getAuditLog).toHaveBeenCalled());
  return vista;
};
const historial = () =>
  within(screen.getByRole('heading', { name: 'Historial' }).closest('section')!);

beforeEach(() => {
  vi.mocked(listChallengeTaxonomies).mockReset().mockResolvedValue([]);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
  vi.mocked(getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(closeChallenge).mockReset();
});

describe('#350 · E1 · antes de pulsar: retirar de la revisión, no «cerrar» a secas', () => {
  it('con el desafío en revisión la acción se llama «Retirar de la revisión y cerrar»', async () => {
    await montar(desafio());
    expect(screen.getByRole('button', { name: ROTULO_RETIRO })).not.toBeNull();
    expect(screen.queryByRole('button', { name: ROTULO_CIERRE })).toBeNull();
  });

  it('y antes de pulsar dice, en texto, que lo retira de la revisión y que no se reabre', async () => {
    const { container } = await montar(desafio());
    const pagina = texto(container);
    expect(pagina).toContain('lo retiras de la revisión de la Secretaría Técnica');
    expect(pagina).toContain('Un desafío cerrado no se reabre');
    // El botón lleva ese texto como descripción: quien llega a él con lector
    // de pantalla lo oye sin tener que haber leído el párrafo.
    const boton = screen.getByRole('button', { name: ROTULO_RETIRO });
    const descripcion = (boton.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    expect(descripcion).toMatch(/lo retiras de la revisión de la Secretaría Técnica/);
    expect(descripcion).toMatch(/no se reabre/);
    // Y no se le llama inadmisible a lo que es un retiro.
    expect(pagina).not.toMatch(/inadmisible/i);
  });

  it('sigue exigiendo el motivo: sin él el botón está apagado y dice qué falta', async () => {
    await montar(desafio());
    const boton = screen.getByRole('button', { name: ROTULO_RETIRO }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    await userEvent.type(screen.getByLabelText(/motivo del cierre/i), 'ok');
    expect(boton.disabled).toBe(true);
    // Y dice qué falta, también en la descripción del botón.
    expect(boton.getAttribute('aria-describedby') ?? '').toContain('ch-motivo-cierre-minimo');
    expect(closeChallenge).not.toHaveBeenCalled();
  });

  it('con el motivo escrito retira: llama al cierre con el motivo y lo anuncia como retiro', async () => {
    const onChanged = vi.fn();
    vi.mocked(closeChallenge).mockResolvedValue(cerrado({ closedAs: 'withdrawn_from_review' }));
    await montar(desafio(), onChanged);
    await userEvent.type(screen.getByLabelText(/motivo del cierre/i), MOTIVO);
    await userEvent.click(screen.getByRole('button', { name: ROTULO_RETIRO }));
    await waitFor(() => expect(closeChallenge).toHaveBeenCalledWith('ch-350', MOTIVO));
    expect(onChanged).toHaveBeenCalled();
    expect(await screen.findByText('Desafío retirado de la revisión y cerrado.')).not.toBeNull();
  });

  it('fuera de la revisión la acción sigue siendo «Cerrar desafío», sin el aviso del retiro', async () => {
    for (const status of ['draft', 'admissible', 'published']) {
      const { container, unmount } = await montar(desafio({ status }));
      expect(screen.getByRole('button', { name: ROTULO_CIERRE }), status).not.toBeNull();
      expect(screen.queryByRole('button', { name: ROTULO_RETIRO }), status).toBeNull();
      expect(texto(container), status).not.toContain('lo retiras de la revisión');
      unmount();
      vi.mocked(getAuditLog).mockClear();
    }
  });
});

describe('#350 · E1 · después: «Retirado por su organización», nunca «inadmisible»', () => {
  it('el aviso del cierre dice «Retirado por su organización» cuando el servidor lo indica', async () => {
    vi.mocked(getAuditLog).mockResolvedValue(HISTORIAL_DE_UN_RETIRO);
    const { container } = await montar(cerrado({ closedAs: 'withdrawn_from_review' }));
    const aviso = screen.getByRole('status');
    expect(texto(aviso)).toMatch(/^Retirado por su organización el /);
    expect(texto(aviso)).toContain(MOTIVO);
    await waitFor(() => expect(historial().queryByText(/Retirado por su organización/)).not.toBeNull());
    // El historial no lo deja en un «Cerrado» que se confunda con el otro cierre.
    expect(historial().queryByText('Cerrado')).toBeNull();
    expect(texto(container)).not.toMatch(/inadmisible/i);
  });

  it('declarado inadmisible sigue diciéndolo, y no dice «retirado»', async () => {
    vi.mocked(getAuditLog).mockResolvedValue([
      evento('ChallengeSubmitted', { from: 'draft', to: 'submitted' }, '14:00'),
      evento('ChallengeRejected', { from: 'submitted', to: 'closed' }, '15:00'),
    ]);
    const { container } = await montar(cerrado({ closedAs: 'inadmissible' }));
    await waitFor(() =>
      expect(historial().queryByText('Declarado inadmisible y cerrado')).not.toBeNull(),
    );
    expect(texto(container)).not.toMatch(/retirado por su organización/i);
  });

  it('sólo el valor explícito del servidor lo enciende: ausente, null o «closed» dicen «Cerrado»', async () => {
    // Con el historial de un retiro delante: la pantalla no lo deduce por su
    // cuenta de los eventos, lo dice el servidor en la ficha.
    for (const closedAs of [undefined, null, 'closed'] as const) {
      vi.mocked(getAuditLog).mockResolvedValue(HISTORIAL_DE_UN_RETIRO);
      const { container, unmount } = await montar(cerrado({ closedAs }));
      await waitFor(() => expect(historial().queryByText('Cerrado')).not.toBeNull());
      expect(texto(screen.getByRole('status')), String(closedAs)).toMatch(/^Cerrado el /);
      expect(texto(container), String(closedAs)).not.toMatch(/retirado por su organización|inadmisible/i);
      unmount();
      vi.mocked(getAuditLog).mockClear();
    }
  });

  it('axe sin violaciones: antes de retirar, con el motivo escrito y ya retirado', async () => {
    const antes = await montar(desafio());
    expect(await axe(antes.container), 'en revisión').toHaveNoViolations();
    await userEvent.type(screen.getByLabelText(/motivo del cierre/i), MOTIVO);
    expect(await axe(antes.container), 'con el motivo').toHaveNoViolations();
    antes.unmount();

    vi.mocked(getAuditLog).mockClear().mockResolvedValue(HISTORIAL_DE_UN_RETIRO);
    const despues = await montar(cerrado({ closedAs: 'withdrawn_from_review' }));
    await waitFor(() => expect(historial().queryByText(/Retirado por su organización/)).not.toBeNull());
    expect(await axe(despues.container), 'retirado').toHaveNoViolations();
  });

  it('teclado: del motivo se llega al botón de retirar con el tabulador y se activa con Enter', async () => {
    vi.mocked(closeChallenge).mockResolvedValue(cerrado({ closedAs: 'withdrawn_from_review' }));
    await montar(desafio());
    const campo = screen.getByLabelText(/motivo del cierre/i);
    campo.focus();
    await userEvent.keyboard(MOTIVO);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: ROTULO_RETIRO }));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(closeChallenge).toHaveBeenCalledWith('ch-350', MOTIVO));
  });
});
