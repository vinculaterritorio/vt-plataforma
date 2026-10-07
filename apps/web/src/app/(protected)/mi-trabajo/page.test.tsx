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
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import HomePage from './page';
import { useSession } from '@/contexts/SessionContext';
import { getPlatformStatus } from '@/services/platform';

vi.mock('@/contexts/SessionContext', () => ({ useSession: vi.fn() }));
vi.mock('@/services/platform', () => ({
  getPlatformStatus: vi.fn(),
  claimPlatform: vi.fn(),
}));
// La bandeja y la lista de borradores llaman al API y no son el sujeto de esta
// prueba: se sustituyen por marcadores para que el fallo, si lo hay, sea de
// esta pantalla y no del fetch de otra.
vi.mock('@/components/WorkQueue', () => ({ WorkQueue: () => <div /> }));
vi.mock('@/components/NeedsList', () => ({ NeedsList: () => <div /> }));

const sesion = vi.mocked(useSession);
const estadoPlataforma = vi.mocked(getPlatformStatus);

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
  estadoPlataforma.mockResolvedValue({ claimed: true, youAreAdmin: false, count: 1 });
});

describe('Mi trabajo — sin contexto activo', () => {
  beforeEach(() => sesion.mockReturnValue(SIN_CONTEXTO as never));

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

describe('Mi trabajo — los errores son Alert del sistema', () => {
  it('un fallo al consultar el puesto sale como alerta con qué pasó y qué hacer', async () => {
    sesion.mockReturnValue(SIN_CONTEXTO as never);
    estadoPlataforma.mockRejectedValue(new Error('red caída'));

    render(<HomePage />);

    const alerta = await waitFor(() => screen.getByRole('alert'));
    expect(alerta.textContent).toMatch(/No se pudo comprobar/);
    expect(alerta.textContent).toMatch(/Recarga la página/);
    // Nunca el mensaje de la excepción: ni stack, ni identificador interno.
    expect(alerta.textContent).not.toMatch(/red caída/);
  });
});
