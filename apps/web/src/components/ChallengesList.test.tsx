/**
 * La lista de desafíos — RF-007 en la tabla.
 *
 * Dos afirmaciones, y las dos se rompen sin que nada más se entere:
 *
 *  1. Estado y prioridad ocupan COLUMNAS distintas. Si compartieran celda o
 *     insignia, la tabla leería «Borrador · Alta» como una escala única, que es
 *     la confusión que el requisito prohíbe.
 *  2. Los cinco estados tienen tonos distintos. Antes eran dos —«draft» y todo
 *     lo demás—, y eso era inofensivo sólo mientras ningún desafío salía de
 *     borrador: desde 0036 un desafío CERRADO se pintaba igual que uno
 *     PUBLICADO.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { ChallengesList } from './ChallengesList';
import { listChallenges, listInvitedChallenges, type Challenge } from '@/services/challenges';

vi.mock('@/services/challenges', async () => {
  const real = await vi.importActual<typeof import('@/services/challenges')>(
    '@/services/challenges',
  );
  return { ...real, listChallenges: vi.fn(), listInvitedChallenges: vi.fn() };
});

const fila = (over: Partial<Challenge>): Challenge => ({
  id: 'ch-1',
  version: 1,
  needId: null,
  title: 'Pérdidas post-cosecha',
  objective: null,
  scope: null,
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

expect.extend(toHaveNoViolations);

beforeEach(() => {
  vi.mocked(listChallenges).mockReset();
  // 0089 (#343). Por defecto, ninguna invitación: las pruebas de arriba miden
  // la lista de propios. Sin invitaciones la segunda sección no trae tabla:
  // sólo dice, en una línea, que no hay.
  vi.mocked(listInvitedChallenges).mockReset().mockResolvedValue([]);
});

/** Los títulos de las filas, en el orden en que se pintan. */
const titulos = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getByRole('link').textContent);

const cabecera = (nombre: string) => screen.getByRole('columnheader', { name: nombre });
const botonDe = (nombre: string) => within(cabecera(nombre)).getByRole('button');

describe('lista de desafíos', () => {
  it('estado y prioridad son dos columnas, no una', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'ch-1', status: 'submitted', priority: 'alta' }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByRole('table')).toBeDefined());

    expect(screen.getByRole('columnheader', { name: 'Estado' })).toBeDefined();
    expect(screen.getByRole('columnheader', { name: 'Prioridad' })).toBeDefined();

    const celdas = screen.getAllByRole('cell');
    const estado = celdas.find((c) => c.getAttribute('data-label') === 'Estado')!;
    const prioridad = celdas.find((c) => c.getAttribute('data-label') === 'Prioridad')!;
    expect(within(estado).getByText('Enviado')).toBeDefined();
    expect(within(prioridad).getByText('Alta')).toBeDefined();
    // Y la prioridad NO se cuela en la celda del estado.
    expect(within(estado).queryByText(/alta/i)).toBeNull();
  });

  it('«sin priorizar» se dice, no se deja en blanco', async () => {
    // Una celda vacía se lee como «se me olvidó cargar el dato».
    vi.mocked(listChallenges).mockResolvedValue([fila({ priority: null })]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByText('Sin priorizar')).toBeDefined());
  });

  it('publicado y cerrado no se pintan con la misma insignia', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'ch-1', title: 'Publicado', status: 'published' }),
      fila({ id: 'ch-2', title: 'Cerrado', status: 'closed' }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByText('Publicado', { selector: 'span' })).toBeDefined());

    const publicado = screen.getByText('Publicado', { selector: 'span' });
    const cerrado = screen.getByText('Cerrado', { selector: 'span' });
    expect(publicado.className).not.toBe(cerrado.className);
  });

  it('los cinco estados se nombran en castellano, ninguno cae al id crudo', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'a', status: 'draft' }),
      fila({ id: 'b', status: 'submitted' }),
      fila({ id: 'c', status: 'admissible' }),
      fila({ id: 'd', status: 'published' }),
      fila({ id: 'e', status: 'closed' }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getAllByRole('row').length).toBe(6));
    for (const texto of ['Borrador', 'Enviado', 'Admisible', 'Publicado', 'Cerrado']) {
      expect(screen.getByText(texto, { selector: 'span' })).toBeDefined();
    }
  });
});

describe('lista de desafíos — el vacío tiene salida (#224)', () => {
  it('a quien puede convertir le ofrece un ENLACE real a las necesidades', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    render(<ChallengesList canConvert />);

    const salida = await screen.findByRole('link', { name: 'Elegir una necesidad para convertir' });
    // Un enlace y no un botón que navega: se abre en otra pestaña y se marca.
    expect(salida.tagName).toBe('A');
    expect(salida.getAttribute('href')).toBe('/needs');
    // Dentro del vacío, que es un `status` con encabezado de nivel 2 (la página
    // pone el h1): un h3 suelto bajo el h1 salta un nivel.
    const vacio = screen.getByRole('status');
    expect(within(vacio).getByRole('heading', { level: 2 }).textContent).toBe(
      'No hay desafíos en esta organización',
    );
    expect(within(vacio).getByText(/Guardar no publica/)).toBeDefined();
  });

  it('a quien NO puede convertir no le ofrece el enlace, y le dice quién lo hace', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    render(<ChallengesList canConvert={false} />);

    await screen.findByRole('status');
    expect(screen.queryByRole('link')).toBeNull();
    expect(
      screen.getByText(
        'Convierte necesidades en desafíos quien tiene rol de Representante empresarial o Gestor institucional en esta organización.',
      ),
    ).toBeDefined();
  });

  it('el vacío con salida no tiene violaciones de axe', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    const { container } = render(<ChallengesList canConvert />);
    await screen.findByRole('link', { name: 'Elegir una necesidad para convertir' });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('lista de desafíos — ordenar por columna (#225)', () => {
  const cuatro = () => [
    fila({ id: 'a', title: 'Riego tecnificado', status: 'published', priority: 'baja', createdAt: '2026-09-02T10:00:00.000Z' }),
    fila({ id: 'b', title: 'Agua potable rural', status: 'draft', priority: null, createdAt: '2026-09-03T10:00:00.000Z' }),
    fila({ id: 'c', title: 'Cadena de frío', status: 'submitted', priority: 'alta', createdAt: '2026-09-01T10:00:00.000Z' }),
    fila({ id: 'd', title: 'Éxodo juvenil', status: 'closed', priority: 'media', createdAt: '2026-08-30T10:00:00.000Z' }),
  ];

  it('por defecto manda «Creado», más reciente primero, y lo dice con aria-sort', async () => {
    // El API entrega en otro orden a propósito: si la lista no ordenara, esto
    // lo delataría.
    vi.mocked(listChallenges).mockResolvedValue(cuatro());
    render(<ChallengesList />);
    await screen.findByRole('table');

    expect(cabecera('Creado').getAttribute('aria-sort')).toBe('descending');
    // Sólo la columna que manda lleva aria-sort.
    for (const otra of ['Título', 'Estado', 'Prioridad', 'Quién puede verlo']) {
      expect(cabecera(otra).hasAttribute('aria-sort')).toBe(false);
    }
    expect(titulos()).toEqual(['Agua potable rural', 'Riego tecnificado', 'Cadena de frío', 'Éxodo juvenil']);
  });

  it('Título: A→Z al primer clic y Z→A al segundo, sin tropezar con las tildes', async () => {
    vi.mocked(listChallenges).mockResolvedValue(cuatro());
    const user = userEvent.setup();
    render(<ChallengesList />);
    await screen.findByRole('table');

    await user.click(botonDe('Título'));
    expect(cabecera('Título').getAttribute('aria-sort')).toBe('ascending');
    expect(cabecera('Creado').hasAttribute('aria-sort')).toBe(false);
    expect(titulos()).toEqual(['Agua potable rural', 'Cadena de frío', 'Éxodo juvenil', 'Riego tecnificado']);

    await user.click(botonDe('Título'));
    expect(cabecera('Título').getAttribute('aria-sort')).toBe('descending');
    expect(titulos()).toEqual(['Riego tecnificado', 'Éxodo juvenil', 'Cadena de frío', 'Agua potable rural']);
  });

  it('Título ordena en castellano: Ñ tras N, «Lote 2» antes que «Lote 10», «árbol» con la A', async () => {
    // Cada par separa el colador `es` + `numeric` de una alternativa que QA
    // midió en verde con los datos de arriba: Collator('en'), localeCompare()
    // sin idioma y un colador sin `numeric` (qa-224/mutacion-colador.txt).
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: '1', title: 'Ñirres del Laja' }),
      fila({ id: '2', title: 'Lote 10 de riego' }),
      fila({ id: '3', title: 'Zanjas de infiltración' }),
      fila({ id: '4', title: 'Nogales de secano' }),
      fila({ id: '5', title: 'árbol urbano en Chillán' }),
      fila({ id: '6', title: 'Lote 2 de riego' }),
      fila({ id: '7', title: 'Agua potable rural' }),
    ]);
    const user = userEvent.setup();
    render(<ChallengesList />);
    await screen.findByRole('table');

    await user.click(botonDe('Título'));
    expect(titulos()).toEqual([
      'Agua potable rural',
      'árbol urbano en Chillán',
      'Lote 2 de riego',
      'Lote 10 de riego',
      'Nogales de secano',
      'Ñirres del Laja',
      'Zanjas de infiltración',
    ]);
  });

  it('Estado: por el ciclo de vida, no por abecedario', async () => {
    vi.mocked(listChallenges).mockResolvedValue(cuatro());
    const user = userEvent.setup();
    render(<ChallengesList />);
    await screen.findByRole('table');

    await user.click(botonDe('Estado'));
    expect(cabecera('Estado').getAttribute('aria-sort')).toBe('ascending');
    // Borrador → Enviado → Publicado → Cerrado (el abecedario daría Borrador,
    // Cerrado, Enviado, Publicado).
    expect(titulos()).toEqual(['Agua potable rural', 'Cadena de frío', 'Riego tecnificado', 'Éxodo juvenil']);

    await user.click(botonDe('Estado'));
    expect(cabecera('Estado').getAttribute('aria-sort')).toBe('descending');
    expect(titulos()).toEqual(['Éxodo juvenil', 'Riego tecnificado', 'Cadena de frío', 'Agua potable rural']);
  });

  it('Prioridad: primero lo más prioritario, y «Sin priorizar» al final en los dos sentidos', async () => {
    vi.mocked(listChallenges).mockResolvedValue(cuatro());
    const user = userEvent.setup();
    render(<ChallengesList />);
    await screen.findByRole('table');

    await user.click(botonDe('Prioridad'));
    expect(cabecera('Prioridad').getAttribute('aria-sort')).toBe('descending');
    expect(titulos()).toEqual(['Cadena de frío', 'Éxodo juvenil', 'Riego tecnificado', 'Agua potable rural']);

    await user.click(botonDe('Prioridad'));
    expect(cabecera('Prioridad').getAttribute('aria-sort')).toBe('ascending');
    expect(titulos()).toEqual(['Riego tecnificado', 'Éxodo juvenil', 'Cadena de frío', 'Agua potable rural']);
  });

  it('Creado: pulsar la columna que ya manda invierte el sentido', async () => {
    vi.mocked(listChallenges).mockResolvedValue(cuatro());
    const user = userEvent.setup();
    render(<ChallengesList />);
    await screen.findByRole('table');

    await user.click(botonDe('Creado'));
    expect(cabecera('Creado').getAttribute('aria-sort')).toBe('ascending');
    expect(titulos()).toEqual(['Éxodo juvenil', 'Cadena de frío', 'Riego tecnificado', 'Agua potable rural']);
  });

  it('se ordena con el teclado: Tab llega al botón de la cabecera, Intro y Espacio lo activan', async () => {
    vi.mocked(listChallenges).mockResolvedValue(cuatro());
    const user = userEvent.setup();
    render(<ChallengesList />);
    await screen.findByRole('table');

    // Sin descarga, lo primero tabulable es la cabecera «Título»: el orden de
    // tabulación sigue al visual.
    await user.tab();
    expect(document.activeElement).toBe(botonDe('Título'));
    await user.keyboard('{Enter}');
    expect(cabecera('Título').getAttribute('aria-sort')).toBe('ascending');
    await user.keyboard(' ');
    expect(cabecera('Título').getAttribute('aria-sort')).toBe('descending');
  });

  it('la tabla ordenable no tiene violaciones de axe', async () => {
    vi.mocked(listChallenges).mockResolvedValue(cuatro());
    const { container } = render(<ChallengesList />);
    await screen.findByRole('table');
    expect(await axe(container)).toHaveNoViolations();
  });
});

/**
 * 0081 — en la lista de quien revisa la admisibilidad aparecen desafíos de
 * otras organizaciones, y cada uno dice quién lo presenta.
 */
describe('lista de desafíos · enviados a la revisión de esta organización (0081)', () => {
  it('el ajeno dice quién lo presenta y para qué está ahí; el propio, no', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({
        id: 'ch-ajeno',
        title: 'Frío en poscosecha',
        status: 'submitted',
        organizationName: 'Agrícola Las Vegas Ltda.',
        ownedByActiveOrganization: false,
      }),
      fila({ id: 'ch-propio', title: 'Riego tecnificado', ownedByActiveOrganization: true }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByRole('table')).toBeDefined());
    const filas = screen.getAllByRole('row').slice(1);
    const ajena = filas.find((r) => within(r).queryByRole('link', { name: 'Frío en poscosecha' }))!;
    const propia = filas.find((r) => within(r).queryByRole('link', { name: 'Riego tecnificado' }))!;
    expect(
      within(ajena).getByText('Presentado por Agrícola Las Vegas Ltda. · Para revisar su admisibilidad'),
    ).toBeDefined();
    // «Privado» a secas sería falso: lo ve su organización y quien lo revisa.
    expect(within(ajena).getByText('Su organización y quien revisa su admisibilidad')).toBeDefined();
    expect(within(propia).queryByText(/Presentado por/)).toBeNull();
    // El nombre accesible del enlace sigue siendo el título, sin el añadido.
    expect(within(ajena).getByRole('link').textContent).toBe('Frío en poscosecha');
  });

  /*
   * El otro lado de la misma verdad: a la DUEÑA se le decía «Privada · solo tu
   * organización» de un desafío que la Secretaría Técnica ya estaba leyendo.
   */
  it('a la dueña le dice quién más lo lee desde que lo envió; el borrador sigue siendo sólo suyo', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'ch-b', title: 'Borrador', status: 'draft', ownedByActiveOrganization: true }),
      fila({ id: 'ch-e', title: 'Enviado', status: 'submitted', ownedByActiveOrganization: true }),
      fila({ id: 'ch-a', title: 'Admisible', status: 'admissible', ownedByActiveOrganization: true }),
      fila({ id: 'ch-c', title: 'Cerrado', status: 'closed', ownedByActiveOrganization: true }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByRole('table')).toBeDefined());
    const celda = (titulo: string) => {
      const filaDe = screen
        .getAllByRole('row')
        .slice(1)
        .find((r) => within(r).queryByRole('link', { name: titulo }))!;
      return within(filaDe).getAllByRole('cell').at(-1)!.textContent;
    };
    expect(celda('Borrador')).toBe('Privada · solo tu organización');
    expect(celda('Enviado')).toBe(
      'Tu organización y la Secretaría Técnica, que revisa su admisibilidad',
    );
    expect(celda('Admisible')).toBe(
      'Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo',
    );
    expect(celda('Cerrado')).toBe(
      'Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo',
    );
  });

  it('pasa axe con un desafío ajeno en la lista', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ status: 'admissible', organizationName: 'Agrícola Las Vegas Ltda.', ownedByActiveOrganization: false }),
    ]);
    const { container } = render(<ChallengesList />);
    await waitFor(() => expect(screen.getByRole('table')).toBeDefined());
    expect(within(container).getByText('Presentado por Agrícola Las Vegas Ltda.')).toBeDefined();
    expect(await axe(container)).toHaveNoViolations();
  });

  /*
   * H8 del CONTRA de #350 (condición 2 del concilio del 13-10, aplicada a
   * desafíos): el dato AUSENTE no es «propio». Sólo `true` explícito lo es.
   */
  it('sin el dato de propiedad la fila no se pinta como propia: falla cerrado', async () => {
    const sinDato = fila({ id: 'ch-sin', title: 'Sin dato', status: 'submitted', organizationName: 'Agrícola Las Vegas Ltda.' });
    delete sinDato.ownedByActiveOrganization;
    vi.mocked(listChallenges).mockResolvedValue([
      sinDato,
      fila({ id: 'ch-propio', title: 'Riego tecnificado', status: 'submitted', ownedByActiveOrganization: true }),
    ]);
    render(<ChallengesList />);
    await waitFor(() => expect(screen.getByRole('table')).toBeDefined());
    const filas = screen.getAllByRole('row').slice(1);
    const deLaFila = (titulo: string) => filas.find((r) => within(r).queryByRole('link', { name: titulo }))!;
    // No se le atribuye a esta organización: dice quién lo presenta…
    expect(within(deLaFila('Sin dato')).getByText(/^Presentado por Agrícola Las Vegas Ltda\./)).toBeDefined();
    // …y «Quién puede verlo» no habla de «tu organización».
    expect(within(deLaFila('Sin dato')).queryByText(/tu organización/i)).toBeNull();
    expect(within(deLaFila('Sin dato')).getByText('Su organización y quien revisa su admisibilidad')).toBeDefined();
    // El otro lado: con `true` explícito es propia.
    expect(within(deLaFila('Riego tecnificado')).queryByText(/Presentado por/)).toBeNull();
    expect(within(deLaFila('Riego tecnificado')).queryByText(/tu organización/i)).not.toBeNull();
  });
});

/**
 * #352. El camino de la Secretaría Técnica a la herramienta de matching: en su
 * lista, la fila de un desafío ajeno dice si gestiona su matching. Lo dice el
 * servidor (`matchingAccess`), no el tipo de organización.
 */
describe('lista de desafíos · qué desafíos ajenos gestiona en su matching (#352)', () => {
  it('con `manage` lo dice en la fila; sin él, no; y el enlace sigue siendo el título', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'ch-g', title: 'Gestionado', status: 'published', ownedByActiveOrganization: false, organizationName: 'Agrícola Las Vegas Ltda.', matchingAccess: 'manage' }),
      fila({ id: 'ch-n', title: 'Sólo leído', status: 'published', ownedByActiveOrganization: false, organizationName: 'Empresa sin región', matchingAccess: null }),
    ]);
    const { container } = render(<ChallengesList />);
    await waitFor(() => expect(screen.getByRole('table')).toBeDefined());
    const filas = screen.getAllByRole('row').slice(1);
    const deLaFila = (titulo: string) => filas.find((r) => within(r).queryByRole('link', { name: titulo }))!;
    expect(
      within(deLaFila('Gestionado')).getByText('Presentado por Agrícola Las Vegas Ltda. · Tu organización gestiona su matching'),
    ).toBeDefined();
    expect(within(deLaFila('Sólo leído')).queryByText(/gestiona su matching/)).toBeNull();
    expect(within(deLaFila('Gestionado')).getByRole('link').textContent).toBe('Gestionado');
    expect(await axe(container)).toHaveNoViolations();
  });
});

/**
 * 0089 (#343), criterio de la issue: la pantalla deja de decir «Ecosistema» de
 * un desafío publicado y dice quién puede verlo. Enviar a matching pone
 * `visibility = 'ecosystem'` y ninguna política consulta esa columna; quién lo
 * lee lo calcula el servidor (`visibleTo`).
 */
describe('lista de desafíos · «Quién puede verlo» lo dice el servidor (0089, #343)', () => {
  const celdaDe = (titulo: string) => {
    const filaDe = screen
      .getAllByRole('row')
      .slice(1)
      .find((r) => within(r).queryByRole('link', { name: titulo }))!;
    return within(filaDe)
      .getAllByRole('cell')
      .find((c) => c.getAttribute('data-label') === 'Quién puede verlo')!.textContent;
  };

  it('un publicado propio nombra a quién lo lee, con las organizaciones invitadas, y no dice «Ecosistema»', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({
        id: 'ch-0',
        title: 'Publicado sin invitar',
        status: 'published',
        visibility: 'ecosystem',
        ownedByActiveOrganization: true,
        access: 'owner',
        visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 0 },
      }),
      fila({
        id: 'ch-2',
        title: 'Publicado con dos invitadas',
        status: 'published',
        visibility: 'ecosystem',
        ownedByActiveOrganization: true,
        access: 'owner',
        visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: 2 },
      }),
    ]);
    const { container } = render(<ChallengesList />);
    await screen.findByRole('table', { name: 'Desafíos' });

    expect(celdaDe('Publicado sin invitar')).toBe(
      'Tu organización y la Secretaría Técnica, que lo lee sin poder cambiarlo',
    );
    expect(celdaDe('Publicado con dos invitadas')).toBe(
      'Tu organización, la Secretaría Técnica y 2 organizaciones invitadas a colaborar, que lo leen sin poder cambiarlo',
    );
    expect(container.textContent).not.toMatch(/Ecosistema/);
  });

  it('el que se revisa desde fuera, ya publicado: la regla, sin la cifra que no se le informa', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({
        id: 'ch-ajeno',
        title: 'Frío en poscosecha',
        status: 'published',
        visibility: 'ecosystem',
        organizationName: 'Agrícola Las Vegas Ltda.',
        ownedByActiveOrganization: false,
        access: 'admissibility_review',
        visibleTo: { owner: true, admissibilityReviewer: true, invitedOrganizations: null },
      }),
    ]);
    const { container } = render(<ChallengesList />);
    await screen.findByRole('table', { name: 'Desafíos' });

    expect(celdaDe('Frío en poscosecha')).toBe(
      'Su organización, quien revisa su admisibilidad y las organizaciones que invite a colaborar',
    );
    expect(container.textContent).not.toMatch(/Ecosistema/);
  });

  it('sin `visibleTo` —un API anterior a la 0089— sigue diciendo lo de antes, sin romperse', async () => {
    vi.mocked(listChallenges).mockResolvedValue([
      fila({ id: 'ch-v', title: 'De un API viejo', status: 'published', visibility: 'ecosystem' }),
    ]);
    render(<ChallengesList />);
    await screen.findByRole('table', { name: 'Desafíos' });
    expect(celdaDe('De un API viejo')).toBe('Ecosistema');
  });
});

describe('lista de desafíos · a los que invitaron a esta organización (0089, #343)', () => {
  const invitado = (over: Partial<Challenge> = {}): Challenge =>
    fila({
      id: 'ch-inv',
      title: 'Riego tecnificado en berries',
      status: 'published',
      visibility: 'ecosystem',
      organizationName: 'Agrícola Las Vegas Ltda.',
      ownedByActiveOrganization: false,
      access: 'invitation',
      receivedInvitations: [
        {
          id: 'inv-1',
          status: 'enviada',
          message: null,
          sentAt: '2026-10-01T15:00:00.000Z',
          expiresAt: '2026-10-20T15:00:00.000Z',
          respondedAt: null,
          responseNote: null,
          capabilityId: 'cap-9',
          capabilityTitle: 'Laboratorio de poscosecha',
        },
      ],
      ...over,
    });

  const tablaDeInvitados = () =>
    screen.findByRole('table', { name: 'Desafíos a los que invitaron a tu organización' });

  it('van en su propia sección, con quién invita y en qué está la invitación, en texto', async () => {
    vi.mocked(listChallenges).mockResolvedValue([fila({ id: 'ch-1', title: 'Propio' })]);
    vi.mocked(listInvitedChallenges).mockResolvedValue([invitado()]);
    render(<ChallengesList />);

    const tabla = await tablaDeInvitados();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Desafíos a los que invitaron a tu organización' }),
    ).toBeDefined();
    const enlace = within(tabla).getByRole('link', { name: 'Riego tecnificado en berries' });
    expect(enlace.getAttribute('href')).toBe('/challenges/ch-inv');
    const celda = enlace.closest('td')!;
    expect(celda.textContent).toContain('Invitación de Agrícola Las Vegas Ltda.');
    expect(celda.textContent).toContain('No es de tu organización');
    const invitacion = within(tabla)
      .getAllByRole('cell')
      .find((c) => c.getAttribute('data-label') === 'Tu invitación')!;
    // H-02: el plazo escrito para leerse, con la fecha de máquina sólo en `dateTime`.
    expect(invitacion.textContent).toBe(
      'Por responder hasta el 20 de octubre de 2026 · por «Laboratorio de poscosecha»',
    );
    expect(invitacion.querySelector('time')!.getAttribute('datetime')).toBe('2026-10-20T15:00:00.000Z');
    // Con el peso de un dato: su clase propia, no la de la acotación «presentado
    // por» (12,5 px y secundario), que es la que llevaba. Que la clase exista
    // en la hoja lo mide `challenges/[id]/page.clases.test.ts`.
    const dato = invitacion.querySelector('span')!;
    expect(dato.className).toContain('invitacionEstado');
    expect(dato.className).not.toContain('presentadoPor');

    // Y NO se mezcla con los propios: la tabla de arriba sigue teniendo sólo el suyo.
    const propios = screen.getByRole('table', { name: 'Desafíos' });
    expect(within(propios).getAllByRole('row')).toHaveLength(2);
    expect(within(propios).queryByText('Riego tecnificado en berries')).toBeNull();
    // La invitada no recibe la prioridad ni quién más lo ve: no hay columna que lo prometa.
    expect(within(tabla).queryByRole('columnheader', { name: 'Prioridad' })).toBeNull();
    expect(within(tabla).queryByRole('columnheader', { name: 'Quién puede verlo' })).toBeNull();
  });

  it('una invitación aceptada se dice «Aceptada», no «por responder»', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    const [inv] = invitado().receivedInvitations!;
    vi.mocked(listInvitedChallenges).mockResolvedValue([
      invitado({ receivedInvitations: [{ ...inv!, status: 'aceptada' }] }),
    ]);
    render(<ChallengesList />);
    const tabla = await tablaDeInvitados();
    expect(within(tabla).getByText('Aceptada · por «Laboratorio de poscosecha»')).toBeDefined();
    expect(within(tabla).queryByText(/Por responder/)).toBeNull();
  });

  /*
   * ATRIBUCIÓN (concilio del 13-10-2026, P8; #343). En el listado la invitada
   * ve de un vistazo qué invitaciones figuran aceptadas SIN que su organización
   * las aceptara: la respuesta la registró quien invita. Con texto, en la
   * propia celda; sin el dato (`null`, o un API anterior) no se dice quién.
   */
  describe('una invitación ya aceptada dice de qué lado vino la respuesta (P8)', () => {
    const celdaCon = async (respondedBy: unknown) => {
      vi.mocked(listChallenges).mockResolvedValue([]);
      const [inv] = invitado().receivedInvitations!;
      vi.mocked(listInvitedChallenges).mockResolvedValue([
        invitado({ receivedInvitations: [{ ...inv!, status: 'aceptada', respondedBy } as never] }),
      ]);
      render(<ChallengesList />);
      const tabla = await tablaDeInvitados();
      return within(tabla)
        .getAllByRole('cell')
        .find((c) => c.getAttribute('data-label') === 'Tu invitación')!.textContent;
    };

    it('`inviter`: la registró quien invita, no la organización', async () => {
      expect(await celdaCon('inviter')).toBe(
        'Aceptada: la registró quien invita, no tu organización · por «Laboratorio de poscosecha»',
      );
    });

    it('`invited`: respondió su organización', async () => {
      expect(await celdaCon('invited')).toBe(
        'Aceptada: respondió tu organización · por «Laboratorio de poscosecha»',
      );
    });

    it.each([
      ['`null`', null],
      ['ausente (un API anterior)', undefined],
      ['un código que la web no conoce', 'quien_invita'],
    ])('%s: «Aceptada» a secas, sin decir quién', async (_caso, valor) => {
      expect(await celdaCon(valor)).toBe('Aceptada · por «Laboratorio de poscosecha»');
    });
  });

  it('una invitación POR RESPONDER no dice nada de quién respondió, aunque llegara un lado', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    const [inv] = invitado().receivedInvitations!;
    vi.mocked(listInvitedChallenges).mockResolvedValue([
      // No debería llegar con `enviada`; si llega, no se pinta.
      invitado({ receivedInvitations: [{ ...inv!, status: 'enviada', respondedBy: 'inviter' } as never] }),
    ]);
    render(<ChallengesList />);
    const tabla = await tablaDeInvitados();
    expect(tabla.textContent).toContain('Por responder hasta el 20 de octubre de 2026');
    expect(tabla.textContent).not.toMatch(/registró quien invita|respondió tu organización/);
  });

  it('sin propios pero CON invitaciones: el vacío habla sólo de los propios', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    vi.mocked(listInvitedChallenges).mockResolvedValue([invitado()]);
    render(<ChallengesList />);
    await tablaDeInvitados();
    expect(
      screen.getByRole('heading', { name: 'Esta organización no tiene desafíos propios' }),
    ).toBeDefined();
    expect(screen.queryByText(/ni invitaciones vigentes/)).toBeNull();
  });

  it('sin propios NI invitaciones: el vacío lo dice, y no hay sección de invitados', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    render(<ChallengesList />);
    expect(
      await screen.findByText(/No tiene desafíos propios ni invitaciones vigentes a colaborar/),
    ).toBeDefined();
    expect(screen.getByRole('heading', { name: 'No hay desafíos en esta organización' })).toBeDefined();
    expect(screen.queryByRole('heading', { name: /invitaron/ })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  const SIN_INVITACIONES =
    'Tu organización no tiene invitaciones vigentes a colaborar en desafíos de otra organización.';

  it('CON propios y sin invitaciones: el vacío se dice en texto, bajo su encabezado, y no hay segunda tabla', async () => {
    vi.mocked(listChallenges).mockResolvedValue([fila({ id: 'ch-1', title: 'Propio' })]);
    render(<ChallengesList />);

    expect(await screen.findByText(SIN_INVITACIONES)).toBeDefined();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Desafíos a los que invitaron a tu organización' }),
    ).toBeDefined();
    // Sólo la tabla de propios: el vacío no se pinta como una tabla sin filas.
    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Cargando las invitaciones a colaborar…')).toBeNull();
  });

  it('los tres estados de la lista de invitados son tres textos distintos: cargando, no se pudo y no tiene', async () => {
    const user = userEvent.setup();
    vi.mocked(listChallenges).mockResolvedValue([fila({ id: 'ch-1', title: 'Propio' })]);
    let fallar: (_e: Error) => void = () => {};
    vi.mocked(listInvitedChallenges).mockReturnValueOnce(
      new Promise((_resolver, rechazar) => {
        fallar = rechazar;
      }),
    );
    render(<ChallengesList />);

    // 1. Todavía no se sabe.
    expect(await screen.findByText('Cargando las invitaciones a colaborar…')).toBeDefined();
    expect(screen.queryByText(SIN_INVITACIONES)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    // 2. No se pudo leer: ni «cargando» ni «no tiene».
    fallar(new Error('El servidor no pudo atender la solicitud.'));
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('No se pudieron cargar los desafíos a los que invitaron');
    expect(screen.queryByText(SIN_INVITACIONES)).toBeNull();
    expect(screen.queryByText('Cargando las invitaciones a colaborar…')).toBeNull();

    // 3. Respondió vacía: ni «cargando» ni «no se pudo».
    await user.click(screen.getByRole('button', { name: /Reintentar/ }));
    expect(await screen.findByText(SIN_INVITACIONES)).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('si los PROPIOS fallan y no hay invitaciones, se dicen las dos cosas', async () => {
    vi.mocked(listChallenges).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    render(<ChallengesList />);

    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo conectar con el servidor.');
    expect(await screen.findByText(SIN_INVITACIONES)).toBeDefined();
  });

  it('un estado de invitación que no se esperaba se nombra, no se pinta su código', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    const [inv] = invitado().receivedInvitations!;
    vi.mocked(listInvitedChallenges).mockResolvedValue([
      // El contrato sólo entrega vigentes; si un día llega otra, no sale «expirada».
      invitado({ receivedInvitations: [{ ...inv!, status: 'expirada' as never }] }),
    ]);
    render(<ChallengesList />);
    const tabla = await tablaDeInvitados();
    expect(within(tabla).getByText('Vencida · por «Laboratorio de poscosecha»')).toBeDefined();
    expect(within(tabla).queryByText(/expirada/)).toBeNull();
  });

  /*
   * H-04 de ui-ux (#343). La prueba de arriba pasaba con un estado que el mapa
   * SÍ conoce, y de ahí salió un comentario que decía que un estado inesperado
   * «se nombra, no se pinta su código». De uno que el mapa NO conoce se pintaba
   * el código tal cual. Ésta lo mide con uno que de verdad no está.
   */
  it('un estado que la web no conoce no pinta su código: dice «Estado no reconocido»', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    const [inv] = invitado().receivedInvitations!;
    vi.mocked(listInvitedChallenges).mockResolvedValue([
      invitado({ receivedInvitations: [{ ...inv!, status: 'retirada' as never }] }),
    ]);
    render(<ChallengesList />);
    const tabla = await tablaDeInvitados();
    const celda = within(tabla)
      .getAllByRole('cell')
      .find((c) => c.getAttribute('data-label') === 'Tu invitación')!;
    expect(celda.textContent).toBe('Estado no reconocido · por «Laboratorio de poscosecha»');
    expect(tabla.textContent).not.toMatch(/retirada/);
  });

  it('pasa axe con propios y el vacío de invitaciones dicho en texto', async () => {
    vi.mocked(listChallenges).mockResolvedValue([fila({ id: 'ch-1', title: 'Propio' })]);
    const { container } = render(<ChallengesList />);
    await screen.findByText(SIN_INVITACIONES);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('si las invitaciones FALLAN no se dice «no hay»: se dice que no se pudo, con los propios a la vista, y se reintenta', async () => {
    const user = userEvent.setup();
    vi.mocked(listChallenges).mockResolvedValue([fila({ id: 'ch-1', title: 'Propio' })]);
    vi.mocked(listInvitedChallenges).mockRejectedValueOnce(new Error('El servidor no pudo atender la solicitud.'));
    render(<ChallengesList />);

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'No se pudieron cargar los desafíos a los que invitaron a tu organización.',
    );
    expect(alerta.textContent).toContain('El servidor no pudo atender la solicitud.');
    // Los propios no se tapan.
    expect(within(screen.getByRole('table', { name: 'Desafíos' })).getByRole('link', { name: 'Propio' })).toBeDefined();

    vi.mocked(listInvitedChallenges).mockResolvedValue([invitado()]);
    await user.click(screen.getByRole('button', { name: /Reintentar/ }));
    expect(await tablaDeInvitados()).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sin propios y con las invitaciones FALLADAS: no afirma «ni invitaciones»', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    vi.mocked(listInvitedChallenges).mockRejectedValue(new Error('Sin conexión.'));
    render(<ChallengesList />);
    await screen.findByRole('alert');
    expect(
      screen.getByRole('heading', { name: 'Esta organización no tiene desafíos propios' }),
    ).toBeDefined();
    expect(screen.queryByText(/ni invitaciones vigentes/)).toBeNull();
  });

  it('mientras llegan las invitaciones dice que está cargando, no que no hay', async () => {
    vi.mocked(listChallenges).mockResolvedValue([]);
    vi.mocked(listInvitedChallenges).mockReturnValue(new Promise(() => {}));
    render(<ChallengesList />);
    expect(await screen.findByText('Cargando las invitaciones a colaborar…')).toBeDefined();
    expect(screen.queryByText(/ni invitaciones vigentes/)).toBeNull();
  });

  it('se llega con el teclado al desafío invitado: es un enlace real', async () => {
    const user = userEvent.setup();
    vi.mocked(listChallenges).mockResolvedValue([]);
    vi.mocked(listInvitedChallenges).mockResolvedValue([invitado()]);
    render(<ChallengesList />);
    const enlace = within(await tablaDeInvitados()).getByRole('link');
    await user.tab();
    expect(document.activeElement).toBe(enlace);
  });

  it('pasa axe con propios e invitados, y con el fallo de las invitaciones', async () => {
    vi.mocked(listChallenges).mockResolvedValue([fila({ id: 'ch-1', title: 'Propio' })]);
    vi.mocked(listInvitedChallenges).mockResolvedValue([invitado()]);
    const { container, unmount } = render(<ChallengesList />);
    await tablaDeInvitados();
    expect(await axe(container)).toHaveNoViolations();
    unmount();

    vi.mocked(listInvitedChallenges).mockRejectedValue(new Error('Sin conexión.'));
    const otra = render(<ChallengesList />);
    await screen.findByRole('alert');
    expect(await axe(otra.container)).toHaveNoViolations();
  });
});
