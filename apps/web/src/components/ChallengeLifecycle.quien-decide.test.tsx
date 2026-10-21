/**
 * Quién decide la admisibilidad lo dice el SERVIDOR — #350, concilio del
 * 13-10-2026 (noche).
 *
 * Hasta ese día los tres botones de la revisión salían del ROL de quien mira
 * (`canReviewChallenge`). El rol no sabe quién creó el desafío: a la autora se
 * le ofrecían los tres, y pulsarlos terminaba en un rechazo. El servidor
 * entrega ahora `puedeDecidirAdmisibilidad` y `motivoNoPuedeDecidirAdmisibilidad`
 * en la ficha, y la pantalla decide con eso.
 *
 * Lo que se mide, y por los dos lados:
 *
 *  1. Los controles se pintan SÓLO con `true` explícito. Ausente —un API
 *     anterior— es «no puede»: falla cerrado.
 *  2. La autora no ve controles; lee el motivo que entrega el servidor, en el
 *     aviso que ya existía (uno, no dos).
 *  3. Ese motivo sólo se le dice a quien su rol revisa. A la empresa le
 *     llegaría un motivo de rol que le pide enviar lo ya enviado.
 *  4. La nota no se guarda al declarar admisible, y se dice ANTES de pulsar.
 *  5. Tras un 409 —otra persona decidió antes— la ficha se relee y los
 *     controles dejan de ofrecerse.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { ChallengeLifecycle } from './ChallengeLifecycle';
import {
  listChallengeTaxonomies,
  reviewChallenge,
  type Challenge,
} from '@/services/challenges';
import { listTaxonomy } from '@/services/capabilities';
import { getAuditLog } from '@/services/audit';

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

/** El texto del servidor para la autora, literal (`quien-decide-admisibilidad.ts`). */
const MOTIVO_AUTORA =
  'Quien registró la necesidad o el desafío no decide su admisibilidad. La tiene que decidir otra persona de la Secretaría Técnica. No necesitas hacer nada más: mientras el desafío esté en revisión, espera esa decisión.';

/** Un motivo de ROL, como el que el guard le daría a quien no revisa. */
const MOTIVO_DE_ROL =
  'Tu rol en esta organización no revisa la admisibilidad. Envíalo a revisión para que lo decida la Secretaría Técnica.';

const AVISO_NOTA_NO_SE_GUARDA =
  'Lo que escribiste arriba no se usará ni se guardará al declararlo admisible.';

const desafio = (over: Partial<Challenge> = {}): Challenge => ({
  id: 'ch-350',
  version: 1,
  needId: 'need-9',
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
  organizationName: EMPRESA,
  ownedByActiveOrganization: true,
  ...over,
});

const texto = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

const campoDeLaNota = () => screen.queryByLabelText(/qué falta, o por qué no es admisible/i);
const boton = (nombre: string) => screen.queryByRole('button', { name: nombre });
const TRES = ['Declarar admisible', 'Pedir antecedentes', 'Declarar inadmisible'];

const esperaLosControles = () => {
  expect(campoDeLaNota(), 'falta el campo de la nota').not.toBeNull();
  for (const n of TRES) expect(boton(n), `falta «${n}»`).not.toBeNull();
};
const esperaSinControles = () => {
  expect(campoDeLaNota(), 'sobra el campo de la nota').toBeNull();
  for (const n of TRES) expect(boton(n), `sobra «${n}»`).toBeNull();
};

interface Como {
  canAct?: boolean;
  canReview?: boolean;
  onChanged?: (_c: Challenge) => void;
  onRecargar?: () => Promise<unknown>;
}

/** En la organización dueña: se piden la clasificación y el historial. */
const enLaDuena = async (c: Challenge, como: Como = {}) => {
  const vista = render(
    <ChallengeLifecycle
      challenge={c}
      canAct={como.canAct ?? false}
      canReview={como.canReview ?? true}
      onChanged={como.onChanged ?? vi.fn()}
      onRecargar={como.onRecargar}
    />,
  );
  await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
  return vista;
};

/** Desde la Secretaría Técnica: el desafío es de otra organización. */
const desdeFuera = (c: Challenge, como: Como = {}) =>
  render(
    <ChallengeLifecycle
      challenge={{ ...c, ownedByActiveOrganization: false }}
      canAct={false}
      canReview={como.canReview ?? true}
      onChanged={como.onChanged ?? vi.fn()}
      onRecargar={como.onRecargar}
      revisionExterna={{ presentadoPor: EMPRESA }}
    />,
  );

const PUEDE = { puedeDecidirAdmisibilidad: true, motivoNoPuedeDecidirAdmisibilidad: null };
const AUTORA = {
  puedeDecidirAdmisibilidad: false,
  motivoNoPuedeDecidirAdmisibilidad: MOTIVO_AUTORA,
};

beforeEach(() => {
  vi.mocked(listChallengeTaxonomies).mockReset().mockResolvedValue([]);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
  vi.mocked(getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(reviewChallenge).mockReset();
});

describe('#350 · 1 · los controles de la decisión sólo con `true` explícito', () => {
  it('con `true`: el campo y los tres botones, en la dueña y desde fuera', async () => {
    const { unmount } = await enLaDuena(desafio(PUEDE));
    esperaLosControles();
    unmount();
    desdeFuera(desafio(PUEDE));
    esperaLosControles();
  });

  it('campo AUSENTE (un API anterior): sin controles, aunque el rol revise', async () => {
    const { unmount } = await enLaDuena(desafio(), { canReview: true });
    esperaSinControles();
    unmount();
    desdeFuera(desafio(), { canReview: true });
    esperaSinControles();
  });

  it('con `false`: sin controles, aunque el rol revise', async () => {
    await enLaDuena(desafio({ puedeDecidirAdmisibilidad: false }), { canReview: true });
    esperaSinControles();
  });

  it('un valor que no es el booleano `true` no enciende nada', async () => {
    for (const valor of ['true', 1, null, {}]) {
      const { unmount } = await enLaDuena(
        desafio({ puedeDecidirAdmisibilidad: valor as unknown as boolean }),
      );
      esperaSinControles();
      unmount();
      vi.mocked(listChallengeTaxonomies).mockClear();
    }
  });

  it('`true` no los enciende fuera de «en revisión»: lo decide el estado que se lee', async () => {
    await enLaDuena(desafio({ ...PUEDE, status: 'admissible' }));
    esperaSinControles();
  });

  it('el rol solo ya no basta, ni hace falta: manda lo que dijo el servidor', async () => {
    // `canReview` es el rol; aquí va en `false` y el servidor dijo `true`.
    await enLaDuena(desafio(PUEDE), { canReview: false });
    esperaLosControles();
  });
});

describe('#350 · 2 · la autora lee el motivo del servidor y no tiene controles', () => {
  it('en su organización: UN aviso con `role="status"`, el de «en revisión», con el motivo literal', async () => {
    const { container } = await enLaDuena(desafio(AUTORA), { canReview: true });
    esperaSinControles();
    const avisos = screen.getAllByRole('status');
    expect(avisos, 'tiene que ser un solo aviso, no dos').toHaveLength(1);
    const aviso = avisos[0]!;
    // El estado va en texto y con título propio: el color no lo lleva solo.
    expect(aviso.querySelector('strong')?.textContent).toBe('En revisión por la Secretaría Técnica');
    expect(texto(aviso)).toContain(MOTIVO_AUTORA);
    // El texto de antes hablaba de «otra persona de tu organización»: sobra.
    expect(texto(container)).not.toContain('También puede decidirla otra persona de tu organización');
  });

  it('actuando como la Secretaría Técnica (desafío ajeno): el mismo motivo, y ningún botón', () => {
    const { container } = desdeFuera(desafio(AUTORA), { canReview: true });
    esperaSinControles();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    const avisos = screen.getAllByRole('status');
    expect(avisos).toHaveLength(1);
    expect(texto(avisos[0]!)).toContain(MOTIVO_AUTORA);
    // La cabecera no puede decirle «aquí decides» a quien no decide.
    expect(texto(container)).not.toContain('Aquí decides su admisibilidad');
    // Ni la nota de quien sí decide.
    expect(texto(container)).not.toContain('Tu decisión queda en el historial');
  });

  it('el otro lado: quien SÍ puede no lee ningún motivo', async () => {
    const { container, unmount } = await enLaDuena(desafio(PUEDE));
    expect(texto(container)).not.toContain('no decide su admisibilidad');
    unmount();
    const fuera = desdeFuera(desafio(PUEDE));
    expect(texto(fuera.container)).not.toContain('no decide su admisibilidad');
    expect(texto(fuera.container)).toContain('Aquí decides su admisibilidad');
  });

  it('el motivo no se muestra cuando ya no hay nada que decidir', async () => {
    const { container } = await enLaDuena(
      desafio({ ...AUTORA, status: 'admissible' }),
      { canReview: true },
    );
    expect(texto(container)).not.toContain('no decide su admisibilidad');
  });
});

describe('#350 · 3 · el motivo del servidor sólo se le dice a quien su rol revisa', () => {
  const DE_ROL = {
    puedeDecidirAdmisibilidad: false,
    motivoNoPuedeDecidirAdmisibilidad: MOTIVO_DE_ROL,
  };

  it('la representante de la empresa: sin controles, sin ese motivo, y con el aviso que ya tenía', async () => {
    const { container } = await enLaDuena(desafio(DE_ROL), { canAct: true, canReview: false });
    esperaSinControles();
    expect(texto(container)).not.toContain(MOTIVO_DE_ROL);
    expect(texto(container)).not.toMatch(/envíalo a revisión/i);
    const aviso = screen.getByText('En revisión por la Secretaría Técnica').closest('[role="status"]')!;
    expect(texto(aviso)).toContain('Mientras lo revisa no se puede editar; su decisión aparecerá aquí.');
  });

  it('desde fuera con un rol que no revisa: lo de siempre, sin el motivo', () => {
    const { container } = desdeFuera(desafio(DE_ROL), { canReview: false });
    esperaSinControles();
    expect(texto(container)).not.toContain(MOTIVO_DE_ROL);
    expect(texto(container)).toContain(
      'Decidir su admisibilidad corresponde a quien gestiona en tu organización.',
    );
  });
});

describe('#350 · 4 · la nota no se guarda al declarar admisible, y se dice antes de pulsar', () => {
  const descripciones = (el: Element) =>
    (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);

  it('la ayuda del campo dice para qué es el texto y que con «admisible» no se guarda', () => {
    const { container } = desdeFuera(desafio(PUEDE));
    const campo = campoDeLaNota()!;
    const ayuda = descripciones(campo)
      .map((id) => texto(container.querySelector(`#${id}`)!))
      .join(' ');
    expect(ayuda).toContain('Para pedir antecedentes o declararlo inadmisible');
    expect(ayuda).toMatch(/admisible[^.]*no se usa ni se guarda/i);
  });

  it('sin texto escrito no hay aviso junto a «Declarar admisible»', () => {
    const { container } = desdeFuera(desafio(PUEDE));
    expect(texto(container)).not.toContain(AVISO_NOTA_NO_SE_GUARDA);
    expect(descripciones(boton('Declarar admisible')!)).toHaveLength(0);
  });

  it('con texto escrito: el aviso, atado al botón por `aria-describedby`, y el botón sigue encendido', () => {
    const { container } = desdeFuera(desafio(PUEDE));
    fireEvent.change(campoDeLaNota()!, { target: { value: 'Falta el volumen anual de fruta.' } });
    const admisible = boton('Declarar admisible') as HTMLButtonElement;
    const ids = descripciones(admisible);
    expect(ids, 'el botón tiene que describirse con el aviso').toHaveLength(1);
    expect(texto(container.querySelector(`#${ids[0]}`)!)).toBe(AVISO_NOTA_NO_SE_GUARDA);
    expect(admisible.disabled).toBe(false);
    // Antes del botón, en el orden en que se lee.
    const aviso = container.querySelector(`#${ids[0]}`)!;
    expect(
      aviso.compareDocumentPosition(admisible) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('sólo espacios no es «texto escrito»', () => {
    const { container } = desdeFuera(desafio(PUEDE));
    fireEvent.change(campoDeLaNota()!, { target: { value: '   ' } });
    expect(texto(container)).not.toContain(AVISO_NOTA_NO_SE_GUARDA);
  });

  it('con texto escrito, «Declarar admisible» envía el resultado y NADA más', async () => {
    vi.mocked(reviewChallenge).mockResolvedValue(desafio({ status: 'admissible' }));
    desdeFuera(desafio(PUEDE));
    fireEvent.change(campoDeLaNota()!, { target: { value: 'Falta el volumen anual de fruta.' } });
    fireEvent.click(boton('Declarar admisible')!);
    await waitFor(() => expect(reviewChallenge).toHaveBeenCalledTimes(1));
    // Dos argumentos: el desafío y el resultado. La nota no viaja.
    expect(vi.mocked(reviewChallenge).mock.calls[0]).toEqual(['ch-350', 'admisible']);
  });

  it('axe sin violaciones con el aviso de la nota a la vista', async () => {
    const { container } = desdeFuera(desafio(PUEDE));
    fireEvent.change(campoDeLaNota()!, { target: { value: 'Falta el volumen anual de fruta.' } });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('#350 · 5 · tras un 409 la ficha se relee y deja de ofrecer los controles', () => {
  const conflicto = () =>
    Object.assign(
      new Error('Este desafío no está esperando revisión de admisibilidad: ya se decidió.'),
      { status: 409 },
    );

  it('pide la relectura, deja el mensaje del servidor con el foco y retira los controles', async () => {
    vi.mocked(reviewChallenge).mockRejectedValue(conflicto());
    const onRecargar = vi.fn().mockResolvedValue(undefined);
    desdeFuera(desafio(PUEDE), { onRecargar });
    await userEvent.setup().click(boton('Declarar admisible')!);
    await waitFor(() => expect(onRecargar).toHaveBeenCalledTimes(1));
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toMatch(/ya se decidió/);
    await waitFor(() => esperaSinControles());
    // El botón que tenía el foco ya no está: el foco va al mensaje, no a <body>.
    await waitFor(() => expect(document.activeElement).toBe(alerta));
  });

  it('aunque la relectura falle, los controles no se vuelven a ofrecer', async () => {
    vi.mocked(reviewChallenge).mockRejectedValue(conflicto());
    const onRecargar = vi.fn().mockRejectedValue(new Error('sin red'));
    desdeFuera(desafio(PUEDE), { onRecargar });
    await userEvent.setup().click(boton('Declarar admisible')!);
    await waitFor(() => expect(onRecargar).toHaveBeenCalledTimes(1));
    await waitFor(() => esperaSinControles());
    expect((await screen.findByRole('alert')).textContent).toMatch(/ya se decidió/);
  });

  it('vale para los tres resultados', async () => {
    for (const nombre of ['Pedir antecedentes', 'Declarar inadmisible']) {
      vi.mocked(reviewChallenge).mockReset().mockRejectedValue(conflicto());
      const onRecargar = vi.fn().mockResolvedValue(undefined);
      const { unmount } = desdeFuera(desafio(PUEDE), { onRecargar });
      fireEvent.change(campoDeLaNota()!, { target: { value: 'Falta el volumen anual de fruta.' } });
      fireEvent.click(boton(nombre)!);
      await waitFor(() => expect(onRecargar, nombre).toHaveBeenCalledTimes(1));
      await waitFor(() => esperaSinControles());
      unmount();
    }
  });

  it('el otro lado: un fallo que NO es 409 no relee ni retira nada', async () => {
    vi.mocked(reviewChallenge).mockRejectedValue(
      Object.assign(new Error('El servicio no respondió. Intenta de nuevo.'), { status: 503 }),
    );
    const onRecargar = vi.fn().mockResolvedValue(undefined);
    desdeFuera(desafio(PUEDE), { onRecargar });
    await userEvent.setup().click(boton('Declarar admisible')!);
    expect((await screen.findByRole('alert')).textContent).toMatch(/no respondió/);
    expect(onRecargar).not.toHaveBeenCalled();
    esperaLosControles();
  });
});

describe('#350 · accesibilidad', () => {
  it('axe sin violaciones: quien decide, la autora (dueña y desde fuera), la empresa y el campo ausente', async () => {
    const casos: Array<[string, () => Promise<{ container: HTMLElement; unmount: () => void }>]> = [
      ['decide · dueña', () => enLaDuena(desafio(PUEDE))],
      ['decide · desde fuera', async () => desdeFuera(desafio(PUEDE))],
      ['autora · dueña', () => enLaDuena(desafio(AUTORA))],
      ['autora · desde fuera', async () => desdeFuera(desafio(AUTORA))],
      ['empresa', () => enLaDuena(desafio(AUTORA), { canAct: true, canReview: false })],
      ['campo ausente', () => enLaDuena(desafio())],
      ['campo ausente · desde fuera', async () => desdeFuera(desafio())],
    ];
    for (const [nombre, montar] of casos) {
      const { container, unmount } = await montar();
      expect(await axe(container), nombre).toHaveNoViolations();
      unmount();
      vi.mocked(listChallengeTaxonomies).mockClear();
    }
  });
});
