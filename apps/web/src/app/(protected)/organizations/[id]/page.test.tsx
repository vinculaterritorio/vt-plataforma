/**
 * VT-M13-RF-005 en la ficha de una ORGANIZACIÓN — el sujeto «empresas» del
 * requisito, que es el que menos sitio tenía dónde vivir.
 *
 * El requisito nombra tres sujetos; el API acepta los tres; el producto sólo
 * ofrecía uno. Un desafío tenía al menos su ficha donde montar la sección; una
 * organización no tenía ficha ninguna: el único listado que existía era
 * `/admin`, que exige `platform.admin` y que un gestor institucional no puede
 * abrir. Por eso esta pantalla nace aquí, sobre el directorio que ya existía
 * (`GET /organizations`, ADR-045: id y nombre, sin RLS, con contexto activo).
 *
 * Lo que se mide, y por los dos lados:
 *
 *  1. La sección se monta con ESTA organización como sujeto —tipo
 *     `organization` e id de la ruta—, y no con `project`.
 *  2. Que el directorio no traiga esta organización NO deja la pantalla en
 *     blanco. El directorio corta en 50 filas (`MAXIMO` en
 *     organizations.controller.ts) y no hay `GET /organizations/:id`: si el
 *     nombre fuera condición para pintar, la pre-evaluación desaparecería para
 *     la organización número 51 sin que nadie supiera por qué.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import OrganizationDetailPage from './page';
import { obtenerOrganizacion } from '@/services/organizations';
import { useSession } from '@/contexts/SessionContext';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'org-42' }),
}));

vi.mock('@/services/organizations', () => ({
  obtenerOrganizacion: vi.fn(),
  // El componente de mantenimiento la importa del mismo modulo, y `vi.mock`
  // reemplaza el modulo ENTERO: sin esta linea el import queda undefined.
  actualizarMiOrganizacion: vi.fn(),
  // Y lo mismo con la cobertura territorial (ADR-075), que cuelga de esta misma
  // pantalla: al añadirla, esta suite se puso roja aquí y no en su archivo. Es
  // el precio de mockear un modulo entero, y por eso el aviso de arriba existe.
  getCobertura: vi.fn(async () => ({ cobertura: [] })),
  fijarCobertura: vi.fn(),
}));

vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/services/territorio', () => ({
  getComunas: vi.fn(async () => []),
  getRegiones: vi.fn(async () => []),
}));

const sesion = vi.mocked(useSession);

/** Sin contexto activo: la pantalla es la de siempre, sin formulario. */
const SIN_CONTEXTO = {
  session: { platformAdmin: false, memberships: [], contexts: [], activeContext: null },
  refreshSession: vi.fn(),
  loading: false,
} as unknown as ReturnType<typeof useSession>;

/** Esta organizacion es la del contexto y el rol la gestiona. */
const MANTENEDORA = {
  session: {
    platformAdmin: false,
    memberships: [],
    contexts: [],
    activeContext: { organizationId: 'org-42', role: 'gestor_institucional' },
  },
  refreshSession: vi.fn(),
  loading: false,
} as unknown as ReturnType<typeof useSession>;

vi.mock('@/components/SubjectFundingPrescreens', () => ({
  SubjectFundingPrescreens: ({
    subjectType,
    subjectId,
  }: {
    subjectType: string;
    subjectId: string;
  }) => <div data-testid="m13-sujeto" data-tipo={subjectType} data-id={subjectId} />,
}));

const ficha = vi.mocked(obtenerOrganizacion);

/** Una ficha completa; los campos vacíos van `null`, no ausentes. */
const comoFicha = (id: string, legalName: string) => ({
  id,
  legalName,
  kind: 'empresa',
  abbreviation: null,
  region: null,
  email: null,
  comuna: null,
  comunaCut: null,
  website: null,
  description: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

beforeEach(() => {
  // Se pide ESTA organización, no el directorio entero. Antes la pantalla
  // llamaba al listado y buscaba el id dentro: el listado corta en 50 y a
  // partir de la 51 la ficha enseñaba un rótulo genérico como si fuera el
  // nombre. Eso ya no puede pasar, y estas pruebas lo fijan.
  ficha.mockReset().mockResolvedValue(comoFicha('org-42', 'Agrícola Las Vegas Ltda.'));
  // Por defecto, quien mira NO es de esta organizacion: la pantalla es la del
  // directorio. El mantenimiento se prueba aparte, con su propia sesion.
  sesion.mockReturnValue(SIN_CONTEXTO);
});

describe('Ficha de organización — RF-005 de M13', () => {
  it('enseña la comuna y la región cuando la organización las declara', async () => {
    /*
     * El API resuelve la región por el catálogo del Estado desde el 19-09-2026, y
     * hasta entonces esta pantalla no enseñaba territorio NINGUNO: decía «nombre
     * legal y nada más». Con el catálogo puesto, saber dónde está una institución
     * es la mitad de para qué existe el directorio.
     */
    ficha.mockResolvedValue({
      ...comoFicha('org-42', 'Universidad Adventista de Chile'),
      comuna: 'Chillán',
      comunaCut: '16101',
      region: 'Ñuble',
    });
    render(<OrganizationDetailPage />);
    expect(await screen.findByText(/Chillán, Ñuble/)).toBeDefined();
  });

  it('y si no declara comuna lo DICE, en vez de callar', async () => {
    // Una organización sin comuna es una que no sale en el mapa. Callarlo deja a
    // quien lee la ficha sin saber que puede ir a arreglarlo.
    render(<OrganizationDetailPage />);
    expect(await screen.findByText(/no aparece en el mapa/)).toBeDefined();
  });

  it('monta la pre-evaluación con ESTA organización como sujeto', async () => {
    render(<OrganizationDetailPage />);
    const seccion = await screen.findByTestId('m13-sujeto');
    expect(seccion.getAttribute('data-tipo')).toBe('organization');
    expect(seccion.getAttribute('data-id')).toBe('org-42');
    expect(seccion.getAttribute('data-tipo')).not.toBe('project');
  });

  it('enseña el nombre legal que devuelve su ficha', async () => {
    render(<OrganizationDetailPage />);
    expect(
      await screen.findByRole('heading', { name: /Agrícola Las Vegas Ltda\./ }),
    ).toBeDefined();
  });

  /*
   * ─── Cuatro estados, no una ficha para todo (#310) ───────────────────────
   *
   * Hasta el 01-10-2026 el fallo guardaba `null` y la pantalla pintaba una
   * ficha «válida» —«Organización del ecosistema · Sin territorio declarado:
   * no aparece en el mapa»— mientras cargaba, cuando el servidor fallaba y
   * cuando la organización no existía. Las dos pruebas que había aquí daban
   * las dos por buenas: sólo miraban que la pre-evaluación siguiera montada.
   */
  const SIN_TERRITORIO = /Sin territorio declarado|no aparece en el mapa/;
  const comoError = (status: number, mensaje: string) =>
    Object.assign(new Error(mensaje), { status });

  it('mientras carga dice que está cargando, y NO afirma nada del territorio', () => {
    ficha.mockReturnValue(new Promise(() => {}));
    const { container } = render(<OrganizationDetailPage />);
    expect(screen.getByRole('status').textContent).toBe('Cargando organización…');
    expect(container.textContent ?? '').not.toMatch(SIN_TERRITORIO);
    expect(screen.queryByRole('heading', { name: /Organización del ecosistema/ })).toBeNull();
  });

  it('si la organización NO EXISTE (404) lo dice en sitio y no pinta una ficha', async () => {
    ficha.mockRejectedValue(comoError(404, 'La organización no existe.'));
    const { container } = render(<OrganizationDetailPage />);

    expect(
      await screen.findByRole('heading', { name: 'Organización no encontrada' }),
    ).toBeDefined();
    expect(screen.getByRole('alert').textContent).toMatch(/no existe en el directorio/);
    expect(container.textContent ?? '').not.toMatch(SIN_TERRITORIO);
    // No se estima financiamiento sobre una organización que no hay.
    expect(screen.queryByTestId('m13-sujeto')).toBeNull();
    // Y hay por dónde salir: de vuelta al directorio.
    expect(screen.getByRole('link', { name: 'Organizaciones' })).toBeDefined();
  });

  it('si la ficha FALLA dice que no se pudo cargar: ni «no existe» ni «sin territorio»', async () => {
    ficha.mockRejectedValue(
      comoError(500, 'El servidor no pudo atender la solicitud en este momento.'),
    );
    const { container } = render(<OrganizationDetailPage />);

    expect(
      await screen.findByText(/No se pudo cargar la ficha de esta organización/),
    ).toBeDefined();
    expect(container.textContent ?? '').toContain('El servidor no pudo atender la solicitud');
    expect(container.textContent ?? '').not.toMatch(SIN_TERRITORIO);
    expect(container.textContent ?? '').not.toMatch(/no encontrada|no existe/i);
  });

  it('si la ficha falla la pre-evaluación sigue estando', async () => {
    // Que no se sepa el nombre no puede esconder el requisito: la sección sólo
    // necesita el id de la ruta.
    ficha.mockRejectedValue(comoError(500, 'caído'));
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(screen.getByTestId('m13-sujeto')).toBeDefined());
    expect(screen.getByTestId('m13-sujeto').getAttribute('data-id')).toBe('org-42');
  });

  it('un fallo de red (sin estado HTTP) tampoco se lee como «no existe»', async () => {
    ficha.mockRejectedValue(comoError(0, 'No se pudo conectar con el servidor.'));
    const { container } = render(<OrganizationDetailPage />);
    expect(
      await screen.findByText(/No se pudo cargar la ficha de esta organización/),
    ).toBeDefined();
    expect(container.textContent ?? '').not.toMatch(/no encontrada/i);
  });

  it('«Reintentar» vuelve a pedir la ficha y, si llega, la pinta', async () => {
    ficha.mockRejectedValueOnce(comoError(503, 'caído'));
    render(<OrganizationDetailPage />);
    await screen.findByText(/No se pudo cargar la ficha de esta organización/);

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(
      await screen.findByRole('heading', { name: /Agrícola Las Vegas Ltda\./ }),
    ).toBeDefined();
    expect(screen.queryByText(/No se pudo cargar la ficha/)).toBeNull();
  });

  it('el vocabulario es el de una estimación, no el de una decisión', async () => {
    const { container } = render(<OrganizationDetailPage />);
    await screen.findByTestId('m13-sujeto');
    expect(
      container.textContent ?? '',
      `la pantalla usa vocabulario de decisión: ${JSON.stringify(container.textContent)}`,
    ).not.toMatch(/aprob|adjudic|rechaz|denegar|veredicto/i);
  });

  /* ───────────── Mantener la ficha propia — VT-M01-RF-002 ───────────── */

  it('quien NO es de esta organizacion no ve el formulario', async () => {
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(ficha).toHaveBeenCalled());
    expect(screen.queryByText('Mantener esta ficha')).toBeNull();
  });

  it('estando en OTRA organizacion tampoco, aunque el rol lo permita', async () => {
    /*
     * El caso que de verdad importa: el rol es el correcto, pero el contexto
     * activo es otra organizacion. Pintar el formulario aqui invitaria a escribir
     * un cambio que el servidor va a rechazar --y que, si el servidor no lo
     * rechazara, caeria en la organizacion equivocada--.
     */
    sesion.mockReturnValue({
      ...MANTENEDORA,
      session: {
        ...MANTENEDORA.session,
        activeContext: { organizationId: 'otra-org', role: 'gestor_institucional' },
      },
    } as unknown as ReturnType<typeof useSession>);
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(ficha).toHaveBeenCalled());
    expect(screen.queryByText('Mantener esta ficha')).toBeNull();
  });

  it('con el rol equivocado en la PROPIA organizacion, tampoco', async () => {
    sesion.mockReturnValue({
      ...MANTENEDORA,
      session: {
        ...MANTENEDORA.session,
        activeContext: { organizationId: 'org-42', role: 'representante_empresarial' },
      },
    } as unknown as ReturnType<typeof useSession>);
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(ficha).toHaveBeenCalled());
    expect(screen.queryByText('Mantener esta ficha')).toBeNull();
  });

  // Desde #342 (decisión del dueño, L-196) la ficha no la mantiene ningún rol de
  // la organización: la mantiene la administración de la plataforma.
  it('una gestora de la propia organizacion ya NO lo ve: mantener la ficha es de la plataforma', async () => {
    sesion.mockReturnValue(MANTENEDORA);
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(ficha).toHaveBeenCalled());
    expect(screen.queryByText('Mantener esta ficha')).toBeNull();
  });

  it('y a esa gestora la pantalla le dice QUIÉN la mantiene y qué hacer (#342)', async () => {
    // Quitar el formulario sin decir nada deja a quien lo usaba ayer buscando
    // dónde se fue. Se dice de quién es y a quién pedírselo.
    sesion.mockReturnValue(MANTENEDORA);
    render(<OrganizationDetailPage />);
    expect(
      await screen.findByText(/la mantiene la administración de VinculaTerritorio/),
    ).toBeTruthy();
    expect(screen.getByText(/pídeselo/)).toBeTruthy();
  });

  it('a quien NO es de esta organizacion no se le dice nada de quién la mantiene', async () => {
    render(<OrganizationDetailPage />);
    await waitFor(() => expect(ficha).toHaveBeenCalled());
    expect(screen.queryByText(/la mantiene la administración de VinculaTerritorio/)).toBeNull();
  });

  it('a la administracion no se le dice que la organizacion «es suya y la mantiene ella» (#342)', async () => {
    sesion.mockReturnValue({
      ...MANTENEDORA,
      session: { ...MANTENEDORA.session, platformAdmin: true },
    } as unknown as ReturnType<typeof useSession>);
    render(<OrganizationDetailPage />);
    await screen.findByText('Mantener esta ficha');
    const texto = document.body.textContent ?? '';
    expect(texto).not.toMatch(/Es tu organización y la mantienes tú/);
    expect(texto).toMatch(/como administración de la plataforma/);
  });

  it('la administracion de la plataforma, con esa organizacion de contexto, SI lo ve', async () => {
    sesion.mockReturnValue({
      ...MANTENEDORA,
      session: { ...MANTENEDORA.session, platformAdmin: true },
    } as unknown as ReturnType<typeof useSession>);
    render(<OrganizationDetailPage />);
    expect(await screen.findByText('Mantener esta ficha')).toBeTruthy();
    // Y dice lo que NO se puede cambiar desde ahi, en vez de esconder los campos.
    expect(screen.getByText(/no se cambian desde aquí/)).toBeTruthy();
  });
});
