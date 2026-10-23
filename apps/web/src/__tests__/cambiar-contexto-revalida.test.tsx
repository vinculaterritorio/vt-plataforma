/**
 * Cambiar de contexto REVALIDA la vista: se vuelve a pedir y lo anterior se va (#321).
 *
 * La regla (CLAUDE.md): «Tras conmutar contexto, la vista se revalida contra el
 * servidor; nunca se asume continuidad de permisos».
 *
 * La regresión: #311 cambió `if (loading) return …` por `if (loading && !session)`
 * en 22 pantallas para que cambiar de contexto no desmontara nada. Aquel
 * desmontaje era, sin que nadie lo hubiera escrito, lo ÚNICO que hacía que la
 * pantalla volviera a pedir sus datos. Sin él, María pasaba de la Universidad
 * Adventista a la Secretaría Técnica y la necesidad en borrador de la
 * universidad seguía en pantalla, rotulada con la organización nueva. La
 * hermana de esta prueba (`cambiar-contexto-no-desmonta.test.tsx`) fijaba «no
 * desmonta» y no afirmaba que se volviera a pedir: por eso pasó en verde.
 *
 * Lo que se fija aquí, por CADA pantalla de `(protected)`:
 *
 *   1. mientras el cambio está en vuelo (`loading`, sesión presente) no se
 *      desmonta nada: ni el marco ni el contenido (lo que buscaba #311);
 *   2. cuando el contexto activo YA es otro, el contenido de la pantalla se
 *      remonta —ningún nodo pintado bajo el contexto anterior sigue en el
 *      documento— y cada petición que la pantalla hizo al montarse sale OTRA
 *      vez;
 *   3. la barra y `<main>` son los mismos nodos: el marco no se remonta.
 *
 * EL UNIVERSO NO SE ESCRIBE A MANO. Se lee del árbol: todo `page.tsx` bajo
 * `src/app/(protected)`. Una pantalla nueva entra sola en la tabla, y si no
 * pide nada al montarse tiene que declararse en `SIN_PETICION_AL_MONTAR`, o
 * la prueba se pone roja.
 *
 * El API no responde nunca (promesas que no terminan): lo que se mide es qué
 * se PIDE y qué queda montado, no qué se pinta con la respuesta. Esa otra
 * mitad —el dato de la organización anterior desaparece, con respuestas de
 * verdad y el selector de la barra— está en `cambiar-contexto-por-la-barra.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Component, type ComponentType, type ReactNode } from 'react';

import { Shell } from '@/components/Shell';

const RAIZ = join(__dirname, '..', 'app', '(protected)');

/** Todos los `page.tsx` de `(protected)`, como rutas relativas con `/`. */
function pantallasDelArbol(dir: string): string[] {
  // La ruta sale de `__dirname`, no de una entrada: es el árbol de este repo.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) return pantallasDelArbol(ruta);
    return e.name === 'page.tsx' ? [relative(RAIZ, ruta).split(sep).join('/')] : [];
  });
}

const PANTALLAS = pantallasDelArbol(RAIZ)
  .sort()
  .map((fichero) => ({
    fichero,
    ruta: `/${fichero.replace(/\/?page\.tsx$/, '')}`,
  }));

/**
 * Pantallas que no piden nada al montarse (con el API sin responder). Para
 * ellas la revalidación se mide sólo por el remontaje. Si una de éstas empieza
 * a pedir, o una que pedía deja de hacerlo, la prueba lo dice.
 */
const SIN_PETICION_AL_MONTAR = new Set<string>([
  '/needs/new',
  '/projects/new',
  '/canal-territorial/nueva',
  // La carga espera el archivo: no hay cola que leer al montar.
  '/canal-territorial/carga',
]);

/**
 * El framework envuelve cada segmento con su UI de «no encontrado»: cuando una
 * pantalla llama a `notFound()`, ES esa UI la que se pinta DENTRO de `<main>` y
 * el marco sobrevive. jsdom no trae ese boundary: este lo emula para las rutas
 * que se niegan a ofrecerse cuando el contexto no califica (las del canal — la
 * sesión del fixture no es territorial —, sin fuga de existencia). Como el
 * contenido lleva la `key` de la membresía (#321), al cambiar de contexto el
 * boundary se remonta entero y la frase «no existe» que pinta también: lo del
 * contexto anterior desaparece, que es lo que esta prueba mide. Cualquier OTRO
 * error sigue subiendo y rompe la prueba, como debe.
 */
class ConNotFound extends Component<{ children: ReactNode }> {
  state = { noEsta: false };
  static getDerivedStateFromError(error: unknown) {
    if ((error as { digest?: string }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404') {
      return { noEsta: true };
    }
    throw error;
  }
  render() {
    return this.state.noEsta ? <p>no existe</p> : this.props.children;
  }
}

interface SesionDePrueba {
  identityId: string;
  displayName: string;
  platformAdmin: boolean;
  availableContexts: number;
  activeContext: {
    membershipId: string;
    organizationId: string;
    organizationName: string;
    role: string;
  };
}

const MARIA = { identityId: 'id-maria', displayName: 'María Fuentes', platformAdmin: true, availableContexts: 3 };

const EN_LA_UNIVERSIDAD: SesionDePrueba = {
  ...MARIA,
  activeContext: {
    membershipId: 'm-unach-gestora',
    organizationId: 'org-unach',
    organizationName: 'Universidad Adventista de Chile',
    role: 'gestor_institucional',
  },
};

const EN_LA_SECRETARIA: SesionDePrueba = {
  ...MARIA,
  activeContext: {
    membershipId: 'm-secretaria',
    organizationId: 'org-secretaria',
    organizationName: 'Secretaría Técnica de Ñuble',
    role: 'gestor_regional',
  },
};

/** La MISMA organización con otra membresía: también es otro contexto. */
const EN_LA_UNIVERSIDAD_COMO_EMPRESA: SesionDePrueba = {
  ...MARIA,
  activeContext: { ...EN_LA_UNIVERSIDAD.activeContext, membershipId: 'm-unach-empresa', role: 'representante_empresarial' },
};

const { ESTADO, PEDIDAS, pedir } = vi.hoisted(() => {
  const PEDIDAS: string[] = [];
  /** Apunta la petición y no responde: la pantalla se queda en SU carga. */
  const pedir = (metodo: string) => (ruta: unknown) => {
    PEDIDAS.push(`${metodo} ${String(ruta)}`);
    return new Promise<never>(() => {});
  };
  return {
    PEDIDAS,
    pedir,
    ESTADO: {
      session: null as unknown,
      loading: false,
      error: null as Error | null,
      refreshSession: () => Promise.resolve(null),
      activateContext: () => Promise.resolve(),
      actAsOrganization: () => Promise.resolve(),
    },
  };
});

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ESTADO,
  // CapabilitiesSearch lee la sesión sin exigirla (#344 punto 2): el doble la sirve igual.
  useOptionalSession: () => ESTADO,
}));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'x-1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/needs',
  useSearchParams: () => new URLSearchParams(),
  // Lo que hace el de verdad: lanzar. La UI 404 la pinta el boundary del
  // segmento (emulado por `ConNotFound`), con el marco intacto.
  notFound: () => {
    throw Object.assign(new Error('NEXT_HTTP_ERROR_FALLBACK;404'), {
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    });
  },
}));
vi.mock('@/services/api', async (o) => ({
  ...((await o()) as object),
  apiClient: {
    get: pedir('GET'),
    getConTotal: pedir('GET'),
    post: pedir('POST'),
    postForm: pedir('POST'),
    patch: pedir('PATCH'),
    put: pedir('PUT'),
    delete: pedir('DELETE'),
  },
}));

beforeEach(() => {
  PEDIDAS.length = 0;
  ESTADO.session = EN_LA_UNIVERSIDAD;
  ESTADO.loading = false;
  // Lo que no pase por `apiClient` también se apunta y tampoco responde.
  globalThis.fetch = vi.fn((url: unknown) => pedir('FETCH')(url)) as unknown as typeof fetch;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
  };
});

/**
 * La barra superior: el `banner` que NO está dentro de `<main>`. Varias
 * pantallas pintan su propia cabecera (`PageHeader`) dentro del contenido.
 */
const laBarra = () => {
  const principal = screen.getByRole('main');
  const barras = screen.getAllByRole('banner').filter((b) => !principal.contains(b));
  expect(barras, 'tiene que haber UNA barra superior fuera del contenido').toHaveLength(1);
  return barras[0]!;
};

/** Deja correr los efectos y las microtareas pendientes. */
const asentar = () => act(async () => {});

const cargar = async (fichero: string): Promise<ComponentType> =>
  ((await import(/* @vite-ignore */ `@/app/(protected)/${fichero}`)) as { default: ComponentType }).default;

it('el universo sale del árbol: hay pantallas, y las exentas de petición existen', () => {
  // Un suelo, no un número exacto: el 05-10-2026 eran 30. Si la lectura del
  // árbol se rompe y devuelve cero, esta tabla pasaría en verde sin medir nada.
  expect(PANTALLAS.length).toBeGreaterThanOrEqual(30);
  const rutas = new Set(PANTALLAS.map((p) => p.ruta));
  for (const exenta of SIN_PETICION_AL_MONTAR) {
    expect(rutas.has(exenta), `${exenta} está exenta y ya no existe`).toBe(true);
  }
});

it('el marco solo (barra, navegación, avisos) no pide datos: las peticiones medidas son de la pantalla', async () => {
  render(
    <Shell>
      <p>sin pantalla</p>
    </Shell>,
  );
  await asentar();
  expect(PEDIDAS).toEqual([]);
});

describe.each(PANTALLAS)('$ruta', ({ fichero, ruta }) => {
  it('al activar otro contexto se remonta el contenido y se vuelve a pedir; el marco no se toca', async () => {
    const Pantalla = await cargar(fichero);
    const { rerender } = render(
      <Shell>
        <ConNotFound>
          <Pantalla />
        </ConNotFound>
      </Shell>,
    );
    await asentar();

    const barra = laBarra();
    const principal = screen.getByRole('main');
    const deAntes = Array.from(principal.children);
    const pedidasAlMontar = [...new Set(PEDIDAS)];
    expect(deAntes.length, 'la pantalla no pintó nada').toBeGreaterThan(0);

    if (SIN_PETICION_AL_MONTAR.has(ruta)) {
      expect(pedidasAlMontar, `${ruta} ya pide datos al montarse: sácala de SIN_PETICION_AL_MONTAR`).toEqual([]);
    } else {
      expect(
        pedidasAlMontar.length,
        `${ruta} no pide nada al montarse: si es a propósito, declárala en SIN_PETICION_AL_MONTAR`,
      ).toBeGreaterThan(0);
    }

    // 1 · El cambio está en vuelo: `loading` con la sesión todavía presente.
    ESTADO.loading = true;
    rerender(
      <Shell>
        <ConNotFound>
          <Pantalla />
        </ConNotFound>
      </Shell>,
    );
    await asentar();
    for (const nodo of deAntes) {
      expect(nodo.isConnected, 'con el cambio en vuelo la pantalla no se desmonta (#311)').toBe(true);
    }

    // 2 · El contexto activo ya es otro.
    PEDIDAS.length = 0;
    ESTADO.session = EN_LA_SECRETARIA;
    ESTADO.loading = false;
    rerender(
      <Shell>
        <ConNotFound>
          <Pantalla />
        </ConNotFound>
      </Shell>,
    );
    await asentar();

    for (const nodo of deAntes) {
      expect(
        nodo.isConnected,
        'sigue en pantalla algo pintado con el contexto ANTERIOR: la vista no se revalidó',
      ).toBe(false);
    }
    for (const peticion of pedidasAlMontar) {
      expect(PEDIDAS, `no se volvió a pedir «${peticion}» tras cambiar de contexto`).toContain(peticion);
    }

    // 3 · El marco es el mismo: ni la barra ni la región principal se remontan.
    expect(barra.isConnected, 'la barra se desmontó al cambiar de contexto').toBe(true);
    expect(laBarra()).toBe(barra);
    expect(screen.getByRole('main')).toBe(principal);
    expect(barra.textContent, 'la barra no dice el contexto nuevo').toContain('Secretaría Técnica de Ñuble');
  });
});

it('el aviso del ingreso no es dato de ningún contexto: sobrevive al cambio', async () => {
  window.history.replaceState(null, '', '/needs?aviso=VT_INVITATION_NOT_APPLIED');
  const { rerender } = render(
    <Shell>
      <p>pantalla</p>
    </Shell>,
  );
  await asentar();
  const aviso = screen.getByRole('alert');
  const pantalla = screen.getByText('pantalla');

  ESTADO.session = EN_LA_SECRETARIA;
  rerender(
    <Shell>
      <p>pantalla</p>
    </Shell>,
  );
  await asentar();

  expect(pantalla.isConnected, 'el contenido sí se remonta').toBe(false);
  expect(aviso.isConnected, 'el aviso de un ingreso a medias desapareció al cambiar de contexto').toBe(true);
});

describe('qué cuenta como «otro contexto»', () => {
  it('otra membresía en la MISMA organización también revalida: cambia lo que se puede ver', async () => {
    const Pantalla = await cargar('needs/page.tsx');
    const { rerender } = render(
      <Shell>
        <Pantalla />
      </Shell>,
    );
    await asentar();
    const deAntes = Array.from(screen.getByRole('main').children);
    expect(PEDIDAS.some((p) => p.startsWith('GET /needs'))).toBe(true);

    PEDIDAS.length = 0;
    ESTADO.session = EN_LA_UNIVERSIDAD_COMO_EMPRESA;
    rerender(
      <Shell>
        <Pantalla />
      </Shell>,
    );
    await asentar();

    expect(deAntes.every((n) => !n.isConnected)).toBe(true);
    expect(PEDIDAS.some((p) => p.startsWith('GET /needs'))).toBe(true);
  });

  it('refrescar la sesión SIN cambiar de contexto no remonta ni vuelve a pedir', async () => {
    const Pantalla = await cargar('needs/page.tsx');
    const { rerender } = render(
      <Shell>
        <Pantalla />
      </Shell>,
    );
    await asentar();
    const deAntes = Array.from(screen.getByRole('main').children);

    // Lo que hace `refreshSession` al volver a la pestaña: otro objeto de
    // sesión, el mismo contexto activo.
    PEDIDAS.length = 0;
    ESTADO.session = { ...EN_LA_UNIVERSIDAD, activeContext: { ...EN_LA_UNIVERSIDAD.activeContext } };
    rerender(
      <Shell>
        <Pantalla />
      </Shell>,
    );
    await asentar();

    expect(deAntes.every((n) => n.isConnected), 'se perdería lo que estuviera a medio escribir').toBe(true);
    expect(PEDIDAS).toEqual([]);
  });
});
