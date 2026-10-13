/**
 * «Mi trabajo» — lo que fija esta prueba es la sustitucion de los inventos
 * locales por @vt/ui, no el aspecto de la pantalla.
 *
 * Esta pagina tenia las tres copias a la vez: `.btn`/`.btnPrimary` (una copia de
 * la hoja del boton del sistema), `.error` con `role="alert"` a mano, y un
 * `<section>` de vacio con su propio titulo, texto y pie. Las tres se fueron a
 * `buttonLinkProps`, `Alert` y `EmptyState`.
 *
 * Lo que se mide es lo que un refactor puede tirar sin romper el tipado —y lo
 * que la sustitucion misma podia haber roto:
 *
 *  1. Los dos CTA son ENLACES. Es el riesgo real de este cambio: la forma comoda
 *     de usar el boton del sistema es `<Button onClick={router.push}>`, que se
 *     ve identico y le cambia el rol a quien usa lector de pantalla.
 *  2. El vacio no salta de nivel de encabezado. `EmptyState` fija `<h3>` por
 *     defecto y aqui cae bajo el `<h1>` de PageHeader: con el defecto seria
 *     h1 → h3.
 *  3. «Guardar no publica» sobrevive. Es regla de producto (CLAUDE.md), no
 *     relleno: fue lo primero que se cayo al pasar por un componente que no
 *     tenia donde ponerlo.
 *
 * Y desde #346, una cuarta cosa, que no es de la sustitucion sino del producto:
 *
 *  4. Esta pantalla NO ofrece la administracion de la plataforma. Aqui vivia el
 *     boton «Reclamar administracion de la plataforma», que salia cuando nadie
 *     la administraba. Orden del dueno del 07-10-2026: «esto jamas debe y puede
 *     ser un ofrecimiento real». Se fueron el boton, el texto, la consulta al
 *     API que decidia si mostrarlo y sus dos avisos —que eran el unico `Alert`
 *     de la pagina—. La pantalla ya no le pide nada al API por su cuenta.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import HomePage from './page';
import { useSession } from '@/contexts/SessionContext';

vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
// `@/services/platform` NO se sustituye, a proposito: si la pantalla volviera a
// preguntar por el puesto, la pregunta tiene que llegar al `fetch` de abajo.
// La bandeja y la lista de borradores llaman al API y no son el sujeto de esta
// prueba: se sustituyen por marcadores para que el fallo, si lo hay, sea de
// esta pantalla y no del fetch de otra.
vi.mock('@/components/WorkQueue', () => ({ WorkQueue: () => <div /> }));
vi.mock('@/components/NeedsList', () => ({ NeedsList: () => <div /> }));

const sesion = vi.mocked(useSession);

/**
 * El API tal como contestaba con `platform_admin` VACIA, que es el estado en el
 * que el boton salia: a cualquier `GET` responde «nadie administra». Con esto
 * puesto, la pantalla de antes de #346 pinta el boton; la de ahora no pregunta.
 */
const nadieAdministra = async () => ({
  ok: true,
  status: 200,
  headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => ({ claimed: false, youAreAdmin: false, count: 0 }),
  text: async () => '',
});
const api = vi.fn(nadieAdministra);
/** Las direcciones que la pantalla le pidio al API. */
const pedidas = () => api.mock.calls.map((llamada) => String((llamada as unknown[])[0]));

/** Deja correr los efectos y las promesas que la pantalla tenga en vuelo. */
const asentar = () => act(async () => { await new Promise((hecho) => setTimeout(hecho, 25)); });

const SIN_CONTEXTO = {
  session: { platformAdmin: false, memberships: [], contexts: [] },
  refreshSession: vi.fn(),
};

const CON_CONTEXTO_QUE_REGISTRA = {
  session: {
    platformAdmin: false,
    activeContext: {
      organizationId: 'org-1',
      organizationName: 'Agrícola Las Vegas Ltda.',
      // La industria registra (C1 Brief L35, roles.ts:33). No es un rol
      // cualquiera: con otro, `canRegisterNeed` es falso y el CTA no se dibuja
      // — que es justo lo que debe pasar.
      role: 'representante_empresarial',
      // #333: registrar es rol Y tipo de organización. El campo es el que
      // manda el servidor, `organizationKind`. Aquí había un
      // `organizationType: 'industria'` que ninguna respuesta del API trae ni
      // ningún componente lee.
      organizationKind: 'empresa',
    },
  },
  refreshSession: vi.fn(),
};

/** El mismo rol, en una organización que no es una empresa, o sin tipo. */
const conElRolDeQuienRegistraEn = (organizationKind: string | undefined) => ({
  session: {
    platformAdmin: false,
    activeContext: {
      organizationId: 'org-1',
      organizationName: 'Universidad Adventista de Chile',
      role: 'representante_empresarial',
      ...(organizationKind === undefined ? {} : { organizationKind }),
    },
  },
  refreshSession: vi.fn(),
});

beforeEach(() => {
  vi.clearAllMocks();
  // `mockReset` y no sólo `clear`: el último bloque hace fallar al API, y esa
  // respuesta no puede heredarla el caso siguiente.
  api.mockReset();
  api.mockImplementation(nadieAdministra);
  vi.stubGlobal('fetch', api);
});

afterEach(() => vi.unstubAllGlobals());

describe('Mi trabajo — sin contexto activo', () => {
  beforeEach(() => sesion.mockReturnValue(SIN_CONTEXTO as never));

  /*
   * L-196 (decisión del dueño, 07-10-2026): ningún rol de organización da
   * membresías; sólo la administración de la plataforma. La bajada decía «un
   * gestor debe asignarte una membresía» (#337, H10 del CONTRA).
   */
  it('a quien no ve organizaciones le dice quién asigna las membresías: la administración de la plataforma', () => {
    render(<HomePage />);
    const principal = document.body.textContent ?? '';
    expect(principal).toContain('la administración de la plataforma debe asignarte una membresía');
    expect(principal, 'sigue diciendo que la membresía la da un gestor').not.toMatch(/un gestor debe/i);
  });

  it('«Elegir contexto» es un enlace de verdad, no un botón que navega', async () => {
    render(<HomePage />);
    const salida = await screen.findByRole('link', { name: 'Elegir contexto' });
    expect(salida.getAttribute('href')).toBe('/contexto');
  });

  it('el vacío no salta de nivel de encabezado bajo el h1 de la página', async () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Mi trabajo' })).not.toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: /contexto activo/i }),
    ).not.toBeNull();
    // Si vuelve el h3 por defecto de EmptyState, esto lo caza.
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
  });

  it('enuncia quién puede ver lo que hay — «guardar ≠ publicar»', async () => {
    render(<HomePage />);
    expect(
      await screen.findByText(/Guardar no publica\. Verás solo datos/),
    ).not.toBeNull();
  });

  // `axe` no se corre aqui: vive en `packages/ui`, que es donde el DoD lo pide
  // y donde ya cubre Alert, EmptyState y Button. Traerlo a `apps/web` seria
  // anadir una dependencia por decision propia. Lo unico que axe habria cazado
  // en esta pantalla —el salto h1 → h3 del vacio— se afirma arriba a mano.
});

describe('Mi trabajo — con contexto que registra necesidades', () => {
  beforeEach(() => sesion.mockReturnValue(CON_CONTEXTO_QUE_REGISTRA as never));

  it('«Registrar necesidad» es un enlace, y está junto al título', async () => {
    render(<HomePage />);
    const cta = await screen.findByRole('link', { name: 'Registrar necesidad' });
    expect(cta.getAttribute('href')).toBe('/needs/new');
    // La acción vive en la cabecera, no suelta debajo de la bajada: metida en
    // mitad del párrafo, con teclado se alcanza tras leer la explicación entera.
    expect(cta.closest('header')).not.toBeNull();
  });
});

/*
 * #333. El dueño vio «Registrar necesidad» dentro de una universidad: la
 * membresía tenía el rol de quien registra y la organización no era una
 * empresa. En «Mi trabajo» el botón era la acción de la cabecera.
 */
describe('Mi trabajo — con el rol de quien registra, FUERA de una empresa', () => {
  it.each(['universidad', 'operador', 'estado'])(
    'en una organización de tipo %s no hay «Registrar necesidad»',
    async (tipo) => {
      sesion.mockReturnValue(conElRolDeQuienRegistraEn(tipo) as never);
      render(<HomePage />);
      // La pantalla sí se pinta: se espera a su título antes de afirmar la ausencia.
      await screen.findByRole('heading', { level: 1, name: 'Mi trabajo' });
      expect(screen.queryByRole('link', { name: 'Registrar necesidad' })).toBeNull();
      // Y no le dice que registre: su contexto estructura.
      expect(screen.queryByText(/Registra la necesidad de/)).toBeNull();
    },
  );

  it('si el API no manda el tipo de la organización (uno anterior a #333), tampoco', async () => {
    sesion.mockReturnValue(conElRolDeQuienRegistraEn(undefined) as never);
    render(<HomePage />);
    await screen.findByRole('heading', { level: 1, name: 'Mi trabajo' });
    expect(screen.queryByRole('link', { name: 'Registrar necesidad' })).toBeNull();
    // Y no afirma nada sobre quién registra: dice que no se pudo comprobar (QA).
    expect(screen.getByText(/No se pudo comprobar el tipo de organización/)).toBeTruthy();
    expect(screen.queryByText(/las registra la industria/)).toBeNull();
  });
});

/*
 * #346. El dueño, el 07-10-2026, sobre reclamar la administración de la
 * plataforma: «esto jamás debe y puede ser un ofrecimiento real». Los textos
 * que invitaban salieron de cuatro pantallas (`94c1135`); aquí quedaba el
 * botón, que aparecía cuando el API decía que nadie la administraba.
 *
 * Se mide en el estado en el que el botón salía —el API contesta «nadie
 * administra»— y en las dos formas de la pantalla.
 */
describe('Mi trabajo — la administración de la plataforma no se ofrece', () => {
  it.each([
    ['sin contexto activo', SIN_CONTEXTO],
    ['con contexto de trabajo', CON_CONTEXTO_QUE_REGISTRA],
  ])(
    '%s: ni botón ni invitación a reclamarla, aunque nadie la administre',
    async (_forma, laSesion) => {
      sesion.mockReturnValue(laSesion as never);
      render(<HomePage />);
      await screen.findByRole('heading', { level: 1, name: 'Mi trabajo' });
      // La pantalla de antes preguntaba al montar y pintaba el botón al recibir
      // la respuesta: se espera a que no quede nada en vuelo antes de afirmar.
      await asentar();

      expect(screen.queryByRole('button', { name: /reclamar/i })).toBeNull();
      expect(screen.queryByText(/reclama(r)? (el puesto|la administración)/i)).toBeNull();
      expect(screen.queryByText(/Nadie administra la plataforma/i)).toBeNull();
      // Y no es que lo esconda: no pregunta. Sin la pregunta no hay respuesta
      // que un cambio de estilos o de condición pueda volver a enseñar.
      expect(pedidas()).toEqual([]);
    },
  );

  it('el servicio de plataforma de la web ya no sabe reclamar ni preguntar por el puesto', async () => {
    const servicio = await vi.importActual<Record<string, unknown>>('@/services/platform');
    expect(Object.keys(servicio).filter((nombre) => /claim|reclam|PlatformStatus/i.test(nombre))).toEqual([]);
    // Lo que sí hace sigue ahí: si esto sale vacío, lo de arriba no midió nada.
    expect(typeof servicio.listOrganizations).toBe('function');
  });
});

/*
 * Este bloque se llamaba «los errores son Alert del sistema» y medía el aviso
 * que salía cuando fallaba la consulta del puesto: qué pasó, qué hacer, y nunca
 * el mensaje de la excepción. La consulta se retiró con el botón (#346), y con
 * ella el único error propio de esta pantalla. Lo que queda por afirmar es eso
 * mismo, del otro lado: con el API caído, «Mi trabajo» no pinta ningún aviso
 * sobre un puesto por el que ya no pregunta. Los errores de la bandeja y de los
 * borradores son de `WorkQueue` y `NeedsList`, y los miden sus pruebas.
 */
describe('Mi trabajo — sin la consulta del puesto no hay aviso que dar', () => {
  it('con el API caído no aparece ninguna alerta sobre la administración de la plataforma', async () => {
    sesion.mockReturnValue(SIN_CONTEXTO as never);
    api.mockRejectedValue(new Error('red caída'));

    render(<HomePage />);
    await screen.findByRole('heading', { level: 1, name: 'Mi trabajo' });
    await asentar();

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/No se pudo comprobar/)).toBeNull();
    // Ni el mensaje de la excepción, que tampoco salía antes.
    expect(screen.queryByText(/red caída/)).toBeNull();
    expect(pedidas()).toEqual([]);
  });
});
