/**
 * El ciclo del desafío en pantalla — M03.
 *
 * Lo que aquí se mide NO es el grafo de estados: eso lo defiende el motor y ya
 * está probado contra PostgreSQL por los dos lados. Lo que se mide es lo que
 * sólo puede fallar en la interfaz:
 *
 *  1. RF-007. Que la pantalla no sugiera que priorizar depende de la
 *     admisibilidad. Es una regla de PRESENTACIÓN y el motor no la puede
 *     imponer: un `disabled` de más la rompe y ninguna prueba de base de datos
 *     se entera. Se comprueba con un desafío en borrador —el caso donde la
 *     tentación de bloquear es máxima— y por el otro lado con uno cerrado, que
 *     sí debe estar apagado.
 *  2. RF-004. Que las tres salidas de la revisión estén a la vista a la vez.
 *     Si «declarar inadmisible» se esconde, revisar se convierte en aprobar.
 *  3. RF-005 y RF-010. Que lo que se pidió y el motivo del cierre se lean
 *     enteros en la ficha, no que haya que ir a buscarlos.
 *  4. Que el historial se lea en palabras. Es la lección de M13: sin mapa de
 *     etiquetas la pantalla enseña «ChallengeClosed».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { MIN_MOTIVO_DESAFIO } from '@vt/contracts';
import { ChallengeLifecycle } from './ChallengeLifecycle';
import { esperaObligatorio, esperaOpcional } from '@/__tests__/obligatorio';
import {
  closeChallenge,
  listChallengeTaxonomies,
  reviewChallenge,
  setChallengePriority,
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
    // Las etiquetas y las constantes son las de verdad: si se mockearan, la
    // prueba del historial legible mediría el mock y no el mapa.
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

const desafio = (over: Partial<Challenge> = {}): Challenge => ({
  id: 'ch-77',
  version: 1,
  needId: null,
  title: 'Pérdidas de agua en canales de riego',
  objective: 'Reducir la pérdida en un 30%',
  scope: 'Comuna de San Carlos',
  status: 'draft',
  visibility: 'private',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-09-01T10:00:00.000Z',
  ...over,
});

/**
 * El desplegable de prioridad, por su rol y su nombre exacto. `getByLabelText`
 * no sirve: la <section> lleva `aria-labelledby` con el mismo texto y devuelve
 * dos elementos. Ese fallo salió al ejecutar, no al leer.
 */
const selectDePrioridad = () =>
  screen.getByRole('combobox', { name: /^prioridad$/i }) as HTMLSelectElement;

const pintar = async (c: Challenge, canAct = true, canReview = canAct) => {
  // `canReview` toma por omisión el valor de `canAct` para no reescribir las
  // pruebas que ya había: describen el ciclo con quien puede todo. Las dos que
  // separan los permisos lo pasan explícito.
  //
  // #350. Los controles de la decisión ya no salen del rol: los enciende
  // `puedeDecidirAdmisibilidad`, que calcula el servidor. Estas pruebas
  // describen a quien revisa y NO creó el desafío, así que el doble dice lo
  // que el servidor le diría: `true` mientras está en revisión. El caso de la
  // autora, el del campo ausente y el del rol que no revisa están en
  // `ChallengeLifecycle.quien-decide.test.tsx`.
  const comoLoEntregaElServidor: Challenge = {
    puedeDecidirAdmisibilidad: canReview && c.status === 'submitted',
    ...c,
  };
  render(
    <ChallengeLifecycle
      challenge={comoLoEntregaElServidor}
      canAct={canAct}
      canReview={canReview}
      onChanged={vi.fn()}
    />,
  );
  // El componente arranca con dos llamadas de apoyo; sin esperarlas, cada
  // aserción correría sobre el primer render y mediría el estado vacío.
  await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
};

beforeEach(() => {
  vi.mocked(listChallengeTaxonomies).mockReset().mockResolvedValue([]);
  vi.mocked(listTaxonomy).mockReset().mockResolvedValue([]);
  vi.mocked(getAuditLog).mockReset().mockResolvedValue([]);
  vi.mocked(getTiempos).mockReset().mockResolvedValue({ cicloHoras: null, tramos: [] });
  vi.mocked(setChallengePriority).mockReset();
});

describe('RF-007 · la pantalla no confunde prioridad con admisibilidad', () => {
  it('un borrador se puede priorizar: el control NO está deshabilitado', async () => {
    await pintar(desafio({ status: 'draft' }));
    const select = selectDePrioridad();
    expect(select.disabled).toBe(false);
  });

  it('uno enviado a revisión, tampoco', async () => {
    await pintar(desafio({ status: 'submitted' }));
    expect((selectDePrioridad()).disabled).toBe(false);
  });

  it('uno admisible puede seguir «sin priorizar» sin que la pantalla lo corrija', async () => {
    await pintar(desafio({ status: 'admissible', priority: null }));
    const select = selectDePrioridad();
    expect(select.value).toBe('');
    expect(select.disabled).toBe(false);
  });

  it('el otro lado: uno cerrado sí está apagado, y por estar cerrado', async () => {
    await pintar(
      desafio({ status: 'closed', closedAt: '2026-09-02T10:00:00.000Z', closureReason: 'ya no aplica' }),
    );
    expect((selectDePrioridad()).disabled).toBe(true);
  });

  it('los dos bloques son secciones distintas con su propio encabezado', async () => {
    // Si vivieran en la misma tarjeta, la pantalla ya estaría sugiriendo que
    // son la misma escala aunque ningún control lo dijera.
    await pintar(desafio());
    expect(screen.getByRole('heading', { name: /admisibilidad y avance/i })).toBeDefined();
    expect(screen.getByRole('heading', { name: /^prioridad$/i })).toBeDefined();
  });

  it('el texto lo dice en palabras, que es donde se resuelve la confusión', async () => {
    await pintar(desafio());
    expect(screen.getByText(/independiente de la admisibilidad/i)).toBeDefined();
  });
});

describe('RF-004 · las tres salidas de la revisión están a la vista', () => {
  it('un desafío enviado ofrece admisible, antecedentes e inadmisible', async () => {
    await pintar(desafio({ status: 'submitted' }));
    expect(screen.getByRole('button', { name: /declarar admisible/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /pedir antecedentes/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /declarar inadmisible/i })).toBeDefined();
  });

  it('un borrador no ofrece revisión: primero hay que enviarlo', async () => {
    await pintar(desafio({ status: 'draft' }));
    expect(screen.queryByRole('button', { name: /declarar admisible/i })).toBeNull();
    expect(screen.getByRole('button', { name: /enviar a revisión/i })).toBeDefined();
  });

  it('uno cerrado no ofrece ninguna acción del ciclo', async () => {
    await pintar(desafio({ status: 'closed', closedAt: 'x', closureReason: 'ya no aplica nada' }));
    expect(screen.queryByRole('button', { name: /enviar a revisión/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /cerrar desafío/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /enviar a matching/i })).toBeNull();
  });
});

describe('RF-005 y RF-010 · lo pedido y lo cerrado se leen en la ficha', () => {
  it('la solicitud de antecedentes se lee entera', async () => {
    await pintar(
      desafio({
        status: 'draft',
        infoRequest: 'falta el volumen anual y quién es la contraparte técnica',
      }),
    );
    expect(
      screen.getByText(/falta el volumen anual y quién es la contraparte técnica/),
    ).toBeDefined();
  });

  it('y no se enseña cuando ya se resolvió y volvió a enviarse', async () => {
    // El otro lado: el aviso cuelga del estado y no sólo de que el campo tenga
    // texto. Sin esta comprobación quedaría pegado para siempre.
    await pintar(desafio({ status: 'submitted', infoRequest: 'falta el volumen anual' }));
    expect(screen.queryByText(/se pidieron antecedentes/i)).toBeNull();
  });

  it('el motivo del cierre se lee sin abrir el historial', async () => {
    await pintar(
      desafio({
        status: 'closed',
        closedAt: '2026-09-02T10:00:00.000Z',
        closureReason: 'la empresa retiró el encargo por cambio de temporada',
      }),
    );
    expect(
      screen.getByText(/la empresa retiró el encargo por cambio de temporada/),
    ).toBeDefined();
  });
});

describe('el historial se lee en palabras', () => {
  it('traduce los eventos del ciclo y enseña el motivo', async () => {
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeClosed',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
        // #287: el evento NO trae el motivo. Sale de `challenge.closureReason`.
        detail: { from: 'published', to: 'closed' },
      },
    ]);
    await pintar(
      desafio({ status: 'closed', closedAt: 'x', closureReason: 'la empresa retiró el encargo' }),
    );
    // «Cerrado» aparece dos veces a propósito —el aviso de arriba y la línea
    // del historial— y las dos son deseables: getAllByText y no getByText.
    await waitFor(() => expect(screen.getAllByText(/^Cerrado/).length).toBeGreaterThan(0));
    // Y no el identificador crudo: el defecto que M13 pagó una vez.
    expect(screen.queryByText('ChallengeClosed')).toBeNull();
    expect(screen.getByText(/Motivo: la empresa retiró el encargo/)).toBeDefined();
  });

  it('#287: un texto que llegue dentro de detail NO se pinta; manda el desafío', async () => {
    // El otro lado. Un API viejo —o una fila anterior a la regla— podría traer
    // `detail.reason`: la pantalla no lo usa. El motivo es el del recurso.
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeClosed',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
        detail: { from: 'published', to: 'closed', reason: 'texto colado en la bitácora' },
      },
    ]);
    await pintar(
      desafio({ status: 'closed', closedAt: 'x', closureReason: 'la empresa retiró el encargo' }),
    );
    expect(await screen.findByText('Motivo: la empresa retiró el encargo')).toBeDefined();
    expect(screen.queryByText(/texto colado en la bitácora/)).toBeNull();
  });

  it('#287: dos solicitudes de antecedentes; la vigente va sólo en la última', async () => {
    // El desafío guarda UNA solicitud, la vigente. La primera, ya respondida,
    // no se reescribe con las palabras de la segunda.
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeInfoRequested',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
        detail: { from: 'submitted', to: 'draft' },
      },
      {
        eventType: 'ChallengeSubmitted',
        performedByAi: false,
        occurredAt: '2026-09-03T10:00:00.000Z',
        detail: { from: 'draft', to: 'submitted' },
      },
      {
        eventType: 'ChallengeInfoRequested',
        performedByAi: false,
        occurredAt: '2026-09-04T10:00:00.000Z',
        detail: { from: 'submitted', to: 'draft' },
      },
    ]);
    await pintar(
      desafio({
        status: 'draft',
        infoRequest: 'Falta la contraparte técnica.',
        infoRequestedAt: '2026-09-04T10:00:00.000Z',
      }),
    );
    const vigente = await screen.findByText(/Se pidió: Falta la contraparte técnica\./);
    expect(screen.getAllByText(/Se pidió: Falta la contraparte técnica\./)).toHaveLength(1);
    // En CUÁL: la vigente es la del 04-09, la última. La del 02-09 dice que su
    // texto no se conserva; no toma prestadas las palabras de la siguiente.
    const anterior = screen.getByText(/Solicitud anterior; su texto no se conserva\./);
    expect(
      anterior.compareDocumentPosition(vigente) & Node.DOCUMENT_POSITION_FOLLOWING,
      'la solicitud anterior va antes que la vigente en el historial',
    ).toBeTruthy();
  });

  it('#287: el texto nuevo no se pinta en un evento anterior a su marca', async () => {
    // Tras pedir antecedentes por segunda vez la ficha recibe el desafío nuevo
    // antes de releer el historial: la lista aún termina en la solicitud vieja.
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeInfoRequested',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
        detail: { from: 'submitted', to: 'draft' },
      },
    ]);
    await pintar(
      desafio({
        status: 'draft',
        infoRequest: 'Texto de la SEGUNDA solicitud.',
        infoRequestedAt: '2026-09-04T10:00:00.000Z',
      }),
    );
    await screen.findAllByText(/Solicitó antecedentes|antecedentes/i);
    // El texto vigente puede salir en el aviso del desafío; lo que no puede es
    // colgarse del evento del 02-09 con el rótulo del historial.
    expect(screen.queryByText(/Se pidió: Texto de la SEGUNDA solicitud\./)).toBeNull();
  });

  it('un evento de otro módulo no se queda sin traducir', async () => {
    // El mapa de M03 delega en `auditEventLabel` para todo lo demás. Sin esa
    // caída, el historial de un desafío pre-evaluado enseñaría el id crudo.
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'FundingPrescreenRecorded',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
        detail: {},
      },
    ]);
    await pintar(desafio());
    await waitFor(() =>
      expect(screen.getByText(/Pre-evaluación registrada/i)).toBeDefined(),
    );
  });

  it('el evento de prioridad deja escrito que el estado no se movió', async () => {
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengePrioritized',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
        detail: { priority: 'alta', previous: null, status: 'submitted' },
      },
    ]);
    await pintar(desafio({ status: 'submitted', priority: 'alta' }));
    await waitFor(() =>
      expect(screen.getByText(/El estado siguió siendo «Enviado»/)).toBeDefined(),
    );
  });
});

describe('RF-006 · la clasificación', () => {
  it('lista las categorías con su nombre y su código', async () => {
    vi.mocked(listChallengeTaxonomies).mockResolvedValue([
      { taxonomyId: 't1', code: 'AGRO', label: 'Agroindustria', addedAt: '2026-09-01T10:00:00.000Z' },
    ]);
    await pintar(desafio());
    await waitFor(() => expect(screen.getByText('AGRO')).toBeDefined());
    expect(screen.getByText(/Agroindustria/)).toBeDefined();
  });

  it('un desafío cerrado no ofrece añadir ni quitar', async () => {
    vi.mocked(listChallengeTaxonomies).mockResolvedValue([
      { taxonomyId: 't1', code: 'AGRO', label: 'Agroindustria', addedAt: '2026-09-01T10:00:00.000Z' },
    ]);
    await pintar(desafio({ status: 'closed', closedAt: 'x', closureReason: 'ya no aplica nada' }));
    await waitFor(() => expect(screen.getByText('AGRO')).toBeDefined());
    expect(screen.queryByRole('button', { name: /quitar/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^añadir$/i })).toBeNull();
  });

  it('se puede clasificar un desafío que no es admisible', async () => {
    // Las dos dimensiones, otra vez: clasificar no espera a la admisibilidad.
    vi.mocked(listTaxonomy).mockResolvedValue([
      { id: 't1', code: 'AGRO', label: 'Agroindustria', parentId: null },
    ]);
    await pintar(desafio({ status: 'draft' }));
    const alta = () =>
      screen.getByRole('combobox', { name: /añadir categoría/i }) as HTMLSelectElement;
    await waitFor(() => expect(alta()).toBeDefined());
    expect(alta().disabled).toBe(false);
  });

  it('sin categorías en el catálogo dice «No hay categorías en el catálogo» y no «No queda ninguna por añadir» (#345)', async () => {
    vi.mocked(listTaxonomy).mockResolvedValue([]);
    await pintar(desafio({ status: 'draft' }));
    const alta = () =>
      screen.getByRole('combobox', { name: /añadir categoría/i }) as HTMLSelectElement;
    await waitFor(() => expect(alta()).toBeDefined());
    expect(alta().disabled).toBe(true);
    expect(screen.getByText('No hay categorías en el catálogo')).toBeDefined();
    expect(screen.queryByText('No queda ninguna por añadir')).toBeNull();
  });

  it('cuando se añadieron todas las del catálogo dice «No queda ninguna por añadir»', async () => {
    vi.mocked(listTaxonomy).mockResolvedValue([
      { id: 't1', code: 'AGRO', label: 'Agroindustria', parentId: null },
    ]);
    vi.mocked(listChallengeTaxonomies).mockResolvedValue([
      { taxonomyId: 't1', code: 'AGRO', label: 'Agroindustria', addedAt: '2026-09-01T10:00:00.000Z' },
    ]);
    await pintar(desafio({ status: 'draft' }));
    const alta = () =>
      screen.getByRole('combobox', { name: /añadir categoría/i }) as HTMLSelectElement;
    await waitFor(() => expect(alta()).toBeDefined());
    expect(alta().disabled).toBe(true);
    expect(screen.getByText('No queda ninguna por añadir')).toBeDefined();
  });
});

describe('quien sólo consulta ve el estado pero no lo mueve', () => {
  it('sin permiso de escritura no hay botones del ciclo ni prioridad editable', async () => {
    await pintar(desafio({ status: 'submitted' }), false);
    expect(screen.queryByRole('button', { name: /declarar admisible/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /cerrar desafío|retirar de la revisión/i })).toBeNull();
    expect(selectDePrioridad().disabled).toBe(true);
    expect(screen.getByText(/corresponde a quien registra o estructura/i)).toBeDefined();
  });

  it('pero sí ve el estado, el motivo del cierre y el historial', async () => {
    // El otro lado. Apagar los botones es fácil; apagar de más —esconderle a
    // quien consulta POR QUÉ se cerró— es el defecto que este test caza.
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeClosed',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
        detail: { from: 'published', to: 'closed' },
      },
    ]);
    await pintar(
      desafio({
        status: 'closed',
        closedAt: '2026-09-02T10:00:00.000Z',
        closureReason: 'la empresa retiró el encargo',
      }),
      false,
    );
    expect(screen.getAllByText(/la empresa retiró el encargo/).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getAllByText(/^Cerrado/).length).toBeGreaterThan(1));
  });
});

/**
 * El historial, por sus tres lados.
 *
 * El primero es el que faltaba: hasta el 08-09-2026, si `getAuditLog` fallaba se
 * guardaba un array vacío y la pantalla AFIRMABA «aún no hay eventos de negocio
 * en este desafío». En un producto cuyo propósito es la trazabilidad, eso no es
 * una ausencia de datos: es una declaración falsa sobre la bitácora.
 */
describe('RF-010 · el historial no se inventa un vacío', () => {
  it('si no se pudo leer, LO DICE en vez de decir que no ha pasado nada', async () => {
    vi.mocked(getAuditLog).mockRejectedValue(new Error('se cayó la red'));
    await pintar(desafio({ status: 'draft' }));

    expect(
      await screen.findByTestId('historial-sin-leer'),
      'un fallo al leer la bitácora se afirmaba como «aún no hay eventos»',
    ).toBeDefined();
    expect(
      screen.queryByText(/aún no hay eventos/i),
      'dice a la vez que falló y que no hay nada',
    ).toBeNull();
  });

  it('y si de verdad no hay eventos, lo dice como antes', async () => {
    vi.mocked(getAuditLog).mockResolvedValue([]);
    await pintar(desafio({ status: 'draft' }));

    expect(await screen.findByText(/aún no hay eventos/i)).toBeDefined();
    expect(screen.queryByTestId('historial-sin-leer')).toBeNull();
  });
});

describe('challenge.review no es challenge.create: la pantalla los separa', () => {
  /*
   * Medido el 09-09-2026 comparando el guard del API con la regla de la
   * interfaz. Los tres botones de revisión salían con `canEditNeedDraft`
   * —`[representante_empresarial, gestor_institucional]`— y el endpoint pide
   * `challenge.review` —`[gestor_regional, gestor_institucional]`—. Fallaba por
   * los dos lados, y aquí se fijan los dos.
   */
  const revisar = /declarar admisible/i;

  it('quien registra NO ve los botones de revisión: el API se los rechazaría', async () => {
    // representante_empresarial: canAct sí, canReview no.
    await pintar(desafio({ status: 'submitted' }), true, false);
    expect(
      screen.queryByRole('button', { name: revisar }),
      'ofreció una acción que el servidor responde con 403',
    ).toBeNull();
  });

  it('quien revisa SÍ los ve, aunque no pueda operar el resto del ciclo', async () => {
    // gestor_regional: canAct no, canReview sí. Antes se le escondían.
    await pintar(desafio({ status: 'submitted' }), false, true);
    expect(
      screen.getByRole('button', { name: revisar }),
      'le escondió a quien revisa sus propios botones',
    ).toBeDefined();
  });

  it('y a quien revisa NO se le dice que avanzar el desafío es de otros', async () => {
    // El aviso miraba sólo `canAct`, así que al gestor regional le negaba por
    // escrito un trabajo que sí es suyo.
    await pintar(desafio({ status: 'submitted' }), false, true);
    expect(
      screen.queryByText(/corresponde a quien registra o estructura/i),
      'le dijo al revisor que revisar no era suyo',
    ).toBeNull();
  });

  it('quien no puede nada sigue viendo el aviso de sólo consulta', async () => {
    // El lado que tiene que seguir funcionando: sin esto, el arreglo podría ser
    // «quitar el aviso» y nadie se enteraría.
    await pintar(desafio({ status: 'submitted' }), false, false);
    expect(screen.getByText(/puedes consultar este desafío/i)).toBeDefined();
    expect(screen.queryByRole('button', { name: revisar })).toBeNull();
  });
});

describe('#223 · el motivo del cierre es obligatorio; la nota de revisión, condicional', () => {
  it('cierre marcado; la nota de revisión no lleva asterisco porque admisible no la pide', async () => {
    await pintar(desafio({ status: 'submitted' }), true, true);
    // challenge.service: cerrar exige motivo >= 10. Revisar sólo lo exige si
    // no es «admisible»: eso lo dice el helpText, no un asterisco.
    esperaObligatorio(screen.getByLabelText('Motivo del cierre'));
    esperaOpcional(screen.getByLabelText('Qué falta, o por qué no es admisible'));
  });
});

/**
 * #280 (patrón de #274) — el motor exige 10 caracteres en el motivo de «pedir
 * antecedentes», «declarar inadmisible» y «cerrar». Hasta el 02-10-2026 la
 * pantalla tenía su propio `MINIMO_DE_MOTIVO = 10` y los tres botones
 * encendidos con el campo vacío: la persona pulsaba y recibía un 400 que la
 * pantalla pudo evitar. Aquí no hay `<form>`: son botones sueltos, así que no
 * existe «envío forzado» y lo que se mide es el botón, la nota y el servicio.
 */
describe('#280 · el motivo de revisar y de cerrar pide el mínimo del API', () => {
  const ids = (el: Element) =>
    (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);

  /** La nota «al menos N caracteres» a la que apunta el botón; la misma del campo. */
  const notaDe = (boton: HTMLElement, campo: HTMLElement) => {
    const notas = ids(boton)
      .map((id) => document.getElementById(id))
      .filter(
        (n): n is HTMLElement =>
          !!n && n.textContent!.includes(`al menos ${MIN_MOTIVO_DESAFIO} caracteres`),
      );
    expect(notas).toHaveLength(1);
    expect(ids(campo)).toContain(notas[0]!.id);
    return notas[0]!;
  };

  const corto = () => 'x'.repeat(MIN_MOTIVO_DESAFIO - 1);
  const justo = () => 'x'.repeat(MIN_MOTIVO_DESAFIO);

  it('revisar: antecedentes e inadmisible apagados por debajo; admisible no depende de la nota', async () => {
    vi.mocked(reviewChallenge).mockReset().mockResolvedValue(desafio({ status: 'draft' }));
    await pintar(desafio({ status: 'submitted' }));
    const campo = screen.getByLabelText(/qué falta, o por qué no es admisible/i);
    const boton = (nombre: RegExp) =>
      screen.getByRole('button', { name: nombre }) as HTMLButtonElement;

    // Vacío: las dos salidas que exigen motivo están apagadas y dicen por qué.
    expect(boton(/pedir antecedentes/i).disabled).toBe(true);
    expect(boton(/declarar inadmisible/i).disabled).toBe(true);
    expect(boton(/declarar admisible/i).disabled).toBe(false);
    const nota = notaDe(boton(/pedir antecedentes/i), campo);
    expect(ids(boton(/declarar inadmisible/i))).toContain(nota.id);
    expect(ids(boton(/declarar admisible/i))).not.toContain(nota.id);

    // Un carácter menos, y con espacios alrededor: el API recorta antes de medir.
    fireEvent.change(campo, { target: { value: `   ${corto()}   ` } });
    expect(boton(/pedir antecedentes/i).disabled).toBe(true);
    expect(boton(/declarar inadmisible/i).disabled).toBe(true);
    fireEvent.click(boton(/pedir antecedentes/i));
    expect(reviewChallenge).not.toHaveBeenCalled();

    // En el mínimo: encendidos, sin nota, y el servicio recibe el texto.
    fireEvent.change(campo, { target: { value: justo() } });
    expect(boton(/pedir antecedentes/i).disabled).toBe(false);
    expect(boton(/declarar inadmisible/i).disabled).toBe(false);
    expect(document.getElementById(nota.id)).toBeNull();
    expect(ids(campo)).not.toContain(nota.id);
    fireEvent.click(boton(/pedir antecedentes/i));
    await waitFor(() =>
      expect(reviewChallenge).toHaveBeenCalledWith('ch-77', 'antecedentes', justo()),
    );
  });

  it('cerrar: apagado por debajo, nota atada al campo y al botón; en el mínimo, sí', async () => {
    vi.mocked(closeChallenge).mockReset().mockResolvedValue(desafio({ status: 'closed' }));
    await pintar(desafio({ status: 'draft' }));
    const campo = screen.getByLabelText(/motivo del cierre/i);
    const boton = () =>
      screen.getByRole('button', { name: /cerrar desafío/i }) as HTMLButtonElement;

    expect(boton().disabled).toBe(true);
    const nota = notaDe(boton(), campo);

    fireEvent.change(campo, { target: { value: `  ${corto()}  ` } });
    expect(boton().disabled).toBe(true);
    fireEvent.click(boton());
    expect(closeChallenge).not.toHaveBeenCalled();

    fireEvent.change(campo, { target: { value: justo() } });
    expect(boton().disabled).toBe(false);
    expect(document.getElementById(nota.id)).toBeNull();
    fireEvent.click(boton());
    await waitFor(() => expect(closeChallenge).toHaveBeenCalledWith('ch-77', justo()));
  });

  it('pasa axe con los dos motivos por debajo del mínimo', async () => {
    const { container } = render(
      <ChallengeLifecycle
        challenge={desafio({ status: 'submitted', puedeDecidirAdmisibilidad: true })}
        canAct
        canReview
        onChanged={vi.fn()}
      />,
    );
    await waitFor(() => expect(listChallengeTaxonomies).toHaveBeenCalled());
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('foco y anuncios tras acciones del ciclo (#345)', () => {
  it('declarar admisible anuncia el resultado con role="status" y el foco no cae a body', async () => {
    vi.mocked(reviewChallenge).mockResolvedValue(desafio({ status: 'admissible' }));
    await pintar(desafio({ status: 'submitted' }));
    const boton = screen.getByRole('button', { name: /declarar admisible/i });
    fireEvent.click(boton);
    const aviso = await screen.findByText('Desafío declarado admisible.');
    expect(aviso.getAttribute('role')).toBe('status');
    await waitFor(() => {
      expect(document.activeElement).toBe(aviso);
      expect(document.activeElement).not.toBe(document.body);
    });
  });
});

describe('jerarquía de encabezados y regiones únicas (#345)', () => {
  it('los bloques del ciclo se encabezan con h2 y sus regiones están rotuladas sin duplicados', async () => {
    await pintar(desafio({ status: 'draft' }));
    const encabezados = screen.getAllByRole('heading', { level: 2 });
    const textos = encabezados.map((h) => h.textContent);
    expect(textos).toContain('Admisibilidad y avance');
    expect(textos).toContain('Prioridad');
    expect(textos).toContain('Clasificación');
    expect(textos).toContain('Historial');
    expect(textos).toContain('Tiempos');

    // No hay saltos a h3 en las secciones principales
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0);

    // Cada sección tiene un aria-labelledby único que apunta a su encabezado
    const regiones = document.querySelectorAll('section[aria-labelledby]');
    const labels = Array.from(regiones).map((r) => r.getAttribute('aria-labelledby'));
    expect(new Set(labels).size).toBe(labels.length);
  });
});

/**
 * S-012 (#421). Los tiempos los calcula el API. La pantalla los pide sólo del
 * desafío y no los confunde con el historial: un fallo de una lectura no borra
 * la otra, y la ausencia no se escribe como cero.
 */
describe('S-012 · tiempos por estado en el historial del desafío', () => {
  it('con un id de desafío pide GET /audit/challenge/{id}/times y muestra la duración', async () => {
    vi.mocked(getTiempos).mockResolvedValue({
      cicloHoras: 5,
      tramos: [
        {
          estado: 'submitted',
          desde: '2026-09-02T10:00:00.000Z',
          hasta: null,
          horas: 2.5,
          abierto: true,
        },
      ],
    });
    await pintar(desafio({ id: 'ch-77', status: 'draft' }));

    expect(getTiempos).toHaveBeenCalledWith('challenge', 'ch-77');
    expect(await screen.findByRole('heading', { name: /^tiempos$/i })).toBeDefined();
    expect(screen.getByText('Enviado')).toBeDefined();
    expect(screen.getByText(/2,5 horas/)).toBeDefined();
    expect(screen.getByText(/sigue en este estado/)).toBeDefined();
  });

  it('sin transiciones dice que no hay tiempos y no muestra cero', async () => {
    vi.mocked(getTiempos).mockResolvedValue({ cicloHoras: null, tramos: [] });
    await pintar(desafio({ status: 'draft' }));

    expect(await screen.findByText(/No hay tiempos por estado/)).toBeDefined();
    expect(screen.queryByText(/0 horas/)).toBeNull();
    expect(screen.queryByText(/^0$/)).toBeNull();
  });

  it('si los tiempos fallan, los eventos del historial siguen en pantalla', async () => {
    vi.mocked(getAuditLog).mockResolvedValue([
      {
        eventType: 'ChallengeSubmitted',
        performedByAi: false,
        occurredAt: '2026-09-02T10:00:00.000Z',
      },
    ]);
    vi.mocked(getTiempos).mockRejectedValue(new Error('se cayó la red'));
    await pintar(desafio({ status: 'draft' }));

    expect(await screen.findByText('Enviado a revisión de admisibilidad')).toBeDefined();
    expect(screen.getByTestId('tiempos-sin-leer')).toBeDefined();
    expect(screen.getByText(/No se pudieron leer los tiempos de este desafío/)).toBeDefined();
    expect(screen.getByText(/se cayó la red/)).toBeDefined();
    expect(screen.queryByTestId('historial-sin-leer')).toBeNull();
  });
});


