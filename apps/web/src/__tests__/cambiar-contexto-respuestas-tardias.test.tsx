/**
 * Cambiar de contexto con respuestas que llegan TARDE (#321).
 *
 * El `Shell` remonta el contenido al cambiar la membresía activa. Remontar tira
 * el estado de la pantalla, pero no demuestra por sí solo que no quede nada del
 * contexto anterior: quedan las respuestas que ya volaban y todo lo que vive
 * POR ENCIMA de la `key` —la sesión y la barra, con su buscador—.
 *
 * Como en `cambiar-contexto-por-la-barra.test.tsx`, corren el `SessionProvider`,
 * el `Shell`, la barra y el selector de verdad contra un servidor de mentira que
 * responde según el contexto que tiene ACTIVO. Lo que añade éste es el reloj:
 * la respuesta se CALCULA cuando la petición llega al servidor —con el contexto
 * de ese instante, como hace el de verdad— y se ENTREGA cuando la prueba la
 * suelta. Así se escribe «la respuesta de A llegó después de activar B» sin
 * depender de la suerte.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

import { SessionProvider, useSession } from '@/contexts/SessionContext';
import { Shell } from '@/components/Shell';
import NeedsPage from '@/app/(protected)/needs/page';

const FRAMBUESA = 'Pérdidas post-cosecha en productores de frambuesa';
const UNACH = 'Universidad Adventista de Chile';
const SECRETARIA = 'Secretaría Técnica de Ñuble';

const { servidor, PEDIDAS } = vi.hoisted(() => {
  const PEDIDAS: string[] = [];

  const CONTEXTOS = [
    {
      membershipId: 'm-unach-gestora',
      organizationId: 'org-unach',
      organizationName: 'Universidad Adventista de Chile',
      role: 'gestor_institucional',
    },
    {
      membershipId: 'm-secretaria',
      organizationId: 'org-secretaria',
      organizationName: 'Secretaría Técnica de Ñuble',
      role: 'gestor_regional',
    },
  ];

  const NECESIDAD = {
    id: 'n-1',
    title: 'Pérdidas post-cosecha en productores de frambuesa',
    description: 'Se pierde fruta entre la cosecha y el packing.',
    originalText: null,
    territory: null,
    status: 'draft',
    visibility: 'private',
    createdAt: '2026-09-20T12:00:00.000Z',
    updatedAt: '2026-09-21T12:00:00.000Z',
  };

  interface Retenida {
    peticion: string;
    /** Entrega la respuesta que el servidor calculó al recibir la petición. */
    soltar: () => void;
    /** La entrega como 401: el sid con el que voló ya rotó. */
    soltarCon401: () => void;
  }

  const servidor = {
    CONTEXTOS,
    /** La membresía activa EN EL SERVIDOR: de ella sale todo lo que responde. */
    activa: 'm-unach-gestora' as string | null,
    /**
     * B-04 y #337: la última MEMBRESÍA que el servidor recuerda. Puede no estar
     * ya entre las de la persona. La actualiza cada activación, como el de verdad.
     */
    ultimaMembresia: null as string | null,
    /** Qué peticiones se retienen, y las que ya están retenidas. */
    retener: null as ((peticion: string) => boolean) | null,
    retenidas: [] as Retenida[],

    sesion() {
      const ultima = servidor.ultimaMembresia;
      const vigente = CONTEXTOS.find((c) => c.membershipId === ultima);
      return {
        identityId: 'id-maria',
        displayName: 'María Fuentes',
        platformAdmin: false,
        availableContexts: CONTEXTOS.length,
        activeContext: CONTEXTOS.find((c) => c.membershipId === servidor.activa) ?? null,
        // #337: cuál fue la última membresía, y si sigue entre las activas.
        lastMembershipId: ultima,
        lastOrganizationId: ultima ? (vigente?.organizationId ?? 'org-que-ya-no-tiene') : null,
        lastMembershipAvailable: Boolean(vigente),
      };
    },
    necesidades() {
      return servidor.activa?.startsWith('m-unach') ? [NECESIDAD] : [];
    },

    /** Calcula YA (estado del servidor al llegar) y entrega cuando toque. */
    entregar<T>(peticion: string, calcular: () => T): Promise<T> {
      PEDIDAS.push(peticion);
      const respuesta = calcular();
      if (!servidor.retener?.(peticion)) return Promise.resolve(respuesta);
      return new Promise<T>((resolver, rechazar) => {
        servidor.retenidas.push({
          peticion,
          soltar: () => resolver(respuesta),
          soltarCon401: () => {
            const error = new Error('No autenticado.');
            (error as { status?: number }).status = 401;
            rechazar(error);
          },
        });
      });
    },

    get(ruta: string): Promise<unknown> {
      return servidor.entregar(`GET ${ruta}`, () => {
        if (ruta === '/session') return servidor.sesion();
        if (ruta === '/contexts') {
          return CONTEXTOS.map((c) => ({ ...c, lastUsed: c.membershipId === servidor.ultimaMembresia }));
        }
        if (ruta.startsWith('/search?')) {
          const items = servidor.necesidades().map((n) => ({
            tipo: 'need',
            etiqueta: 'Necesidad',
            id: n.id,
            titulo: n.title,
            contexto: n.status,
            enlace: `/needs/${n.id}`,
          }));
          return { items, consulta: 'frambuesa:*', minimo: 2 };
        }
        return [];
      });
    },
    getConTotal(ruta: string): Promise<{ datos: unknown; total: number | null }> {
      return servidor.entregar(`GET ${ruta}`, () => {
        if (ruta.startsWith('/needs?')) {
          const datos = servidor.necesidades();
          return { datos, total: datos.length };
        }
        return { datos: [], total: 0 };
      });
    },
    post(ruta: string, cuerpo?: { membershipId?: string }): Promise<unknown> {
      return servidor.entregar(`POST ${ruta} ${cuerpo?.membershipId ?? ''}`.trim(), () => {
        if (ruta === '/contexts/actions/activate') {
          servidor.activa = cuerpo!.membershipId!;
          servidor.ultimaMembresia = cuerpo!.membershipId!;
          return servidor.sesion();
        }
        return {};
      });
    },
  };
  return { servidor, PEDIDAS };
});

vi.mock('@/services/api', async (o) => ({
  ...((await o()) as object),
  apiClient: {
    get: (r: string) => servidor.get(r),
    getConTotal: (r: string) => servidor.getConTotal(r),
    post: (r: string, c?: { membershipId?: string }) => servidor.post(r, c),
    postForm: (r: string) => servidor.post(r),
    patch: (r: string) => servidor.post(r),
    put: (r: string) => servidor.post(r),
    delete: (r: string) => servidor.post(r),
  },
}));
vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/needs',
  useSearchParams: () => new URLSearchParams(),
}));

const focusDeVerdad = HTMLElement.prototype.focus;

beforeEach(() => {
  PEDIDAS.length = 0;
  servidor.activa = 'm-unach-gestora';
  servidor.ultimaMembresia = null;
  servidor.retener = null;
  servidor.retenidas = [];
  // El mismo modal inerte que en `cambiar-contexto-por-la-barra.test.tsx`.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
    this.setAttribute('data-modal', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
    this.removeAttribute('data-modal');
  };
  HTMLElement.prototype.focus = function (this: HTMLElement, ...args: [FocusOptions?]) {
    if (!this.isConnected) return;
    const modal = document.querySelector('dialog[data-modal]');
    if (modal && !modal.contains(this)) return;
    focusDeVerdad.apply(this, args);
  };
});

afterEach(() => {
  HTMLElement.prototype.focus = focusDeVerdad;
});

const monta = (pantalla: React.ReactElement) =>
  render(
    <SessionProvider>
      <Shell>{pantalla}</Shell>
    </SessionProvider>,
  );

const chip = () => screen.getByRole('button', { name: /Contexto activo/ });
const pedidasDe = (prefijo: string) => PEDIDAS.filter((p) => p.startsWith(prefijo));
const retenida = (prefijo: string) => {
  const r = servidor.retenidas.find((x) => x.peticion.startsWith(prefijo));
  if (!r) throw new Error(`no hay ninguna petición retenida que empiece por «${prefijo}»`);
  servidor.retenidas = servidor.retenidas.filter((x) => x !== r);
  return r;
};
/** Deja correr las promesas ya resueltas y lo que React tenga pendiente. */
const asentar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

async function activarPorLaBarra(opcion: RegExp) {
  chip().focus();
  fireEvent.click(chip());
  const dialogo = await waitFor(() => {
    const d = document.querySelector('dialog');
    expect(d?.open).toBe(true);
    return d as HTMLDialogElement;
  });
  fireEvent.click(await within(dialogo).findByRole('button', { name: opcion }));
  await waitFor(() => expect(document.querySelector('dialog')).toBeNull());
}

/** Lo que el servidor dice que está activo, con el nombre que pinta la barra. */
const organizacionDelServidor = () =>
  servidor.CONTEXTOS.find((c) => c.membershipId === servidor.activa)!.organizationName;

describe('#321 · la respuesta lenta del contexto anterior llega después de cambiar', () => {
  it('/needs: el GET lento de la universidad llega con la Secretaría activa y su fila NO se pinta', async () => {
    // La primera lista de la universidad se queda en el aire.
    servidor.retener = (p) => p.startsWith('GET /needs?') && servidor.activa === 'm-unach-gestora';
    monta(<NeedsPage />);
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    expect(screen.queryByText(FRAMBUESA)).toBeNull();

    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);
    // La pantalla nueva pidió lo suyo, con la Secretaría ya activa.
    await waitFor(() => expect(pedidasDe('GET /needs?')).toHaveLength(2));
    await asentar();
    expect(chip().textContent).toContain(SECRETARIA);

    // Y AHORA llega la respuesta de la universidad, con su necesidad dentro.
    await act(async () => {
      retenida('GET /needs?').soltar();
    });
    await asentar();

    expect(
      screen.queryByText(FRAMBUESA),
      'la fila de la universidad se pintó con la Secretaría activa: una respuesta tardía cruzó el remontaje',
    ).toBeNull();
    expect(chip().textContent).toContain(SECRETARIA);
  });
});

/**
 * Dos botones que activan SIN pasar por el selector de la barra, como hace
 * `OtroContextoLoPermite` desde el contenido. Hace falta porque el selector
 * deshabilita sus opciones mientras la sesión carga y se cierra al elegir: por
 * ahí no se llega a tener una lectura y una activación en vuelo a la vez, y por
 * el contenido (y por la auto-activación del arranque) sí.
 */
function DosCambios() {
  const { activateContext } = useSession();
  return (
    <div>
      <button type="button" onClick={() => void activateContext('m-secretaria').catch(() => {})}>
        ir a la secretaría
      </button>
      <button type="button" onClick={() => void activateContext('m-unach-gestora').catch(() => {})}>
        volver a la universidad
      </button>
      <NeedsPage />
    </div>
  );
}

describe('#321 · la sesión no retrocede por una lectura que ya volaba', () => {
  it('un GET /session lanzado ANTES de activar y entregado DESPUÉS no devuelve la barra al contexto anterior', async () => {
    monta(<DosCambios />);
    expect(await screen.findByText(FRAMBUESA)).toBeDefined();

    // Volver a la pestaña revalida la sesión; esa lectura se queda en el aire
    // con lo que el servidor sabía entonces: la universidad.
    servidor.retener = (p) => p === 'GET /session';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    const lecturaVieja = retenida('GET /session');
    servidor.retener = null;

    fireEvent.click(screen.getByRole('button', { name: 'ir a la secretaría' }));
    await waitFor(() => expect(chip().textContent).toContain(SECRETARIA));
    await waitFor(() => expect(screen.queryByText(FRAMBUESA)).toBeNull());

    await act(async () => {
      lecturaVieja.soltar();
    });
    await asentar();

    expect(servidor.activa).toBe('m-secretaria');
    expect(
      chip().textContent,
      'la barra volvió a la universidad mientras el servidor sigue en la Secretaría',
    ).toContain(SECRETARIA);
    expect(
      screen.queryByText(FRAMBUESA),
      'los datos de la universidad volvieron a pantalla',
    ).toBeNull();
  });

  it('si esa lectura vieja vuelve como 401 (su sid ya rotó), la sesión NO se borra: nadie es expulsado', async () => {
    monta(<DosCambios />);
    expect(await screen.findByText(FRAMBUESA)).toBeDefined();

    servidor.retener = (p) => p === 'GET /session';
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    const lecturaVieja = retenida('GET /session');
    servidor.retener = null;

    fireEvent.click(screen.getByRole('button', { name: 'ir a la secretaría' }));
    await waitFor(() => expect(chip().textContent).toContain(SECRETARIA));

    await act(async () => {
      lecturaVieja.soltarCon401();
    });
    await asentar();

    // Sin sesión la barra se queda con la marca sola y `SessionGuard` expulsa.
    expect(
      screen.queryByRole('button', { name: /Contexto activo/ }),
      'el 401 de una lectura que voló con el sid anterior dejó la aplicación sin sesión',
    ).not.toBeNull();
    expect(chip().textContent).toContain(SECRETARIA);
  });
});

describe('#321 · doble cambio rápido A→B→A', () => {
  it('la respuesta de la PRIMERA activación llega la última: barra y datos coinciden con el servidor', async () => {
    monta(<DosCambios />);
    expect(await screen.findByText(FRAMBUESA)).toBeDefined();

    // La activación de la Secretaría se retiene; la de vuelta, no.
    servidor.retener = (p) => p === 'POST /contexts/actions/activate m-secretaria';
    fireEvent.click(screen.getByRole('button', { name: 'ir a la secretaría' }));
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'volver a la universidad' }));
    await asentar();

    await act(async () => {
      retenida('POST /contexts/actions/activate m-secretaria').soltar();
    });
    // Lo último que la persona pidió, y lo que el servidor acabó teniendo.
    await waitFor(() => expect(servidor.activa).toBe('m-unach-gestora'));
    await asentar();
    await asentar();

    expect(
      chip().textContent,
      `la barra dice otra cosa que el servidor (${organizacionDelServidor()})`,
    ).toContain(organizacionDelServidor());
    expect(chip().textContent).toContain(UNACH);
    // Y los datos son los de ese contexto: la lista de la universidad.
    expect(await screen.findByText(FRAMBUESA)).toBeDefined();
  });

  it('mientras una activación vuela, otra lectura de sesión que termina NO reabre el selector a un segundo clic', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);

    chip().focus();
    fireEvent.click(chip());
    const dialogo = await waitFor(() => {
      const d = document.querySelector('dialog');
      expect(d?.open).toBe(true);
      return d as HTMLDialogElement;
    });
    const aLaSecretaria = await within(dialogo).findByRole('button', { name: /Secretaría Técnica de Ñuble/ });

    servidor.retener = (p) => p.startsWith('POST /contexts/actions/activate');
    fireEvent.click(aLaSecretaria);
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    expect((aLaSecretaria as HTMLButtonElement).disabled).toBe(true);

    // Una revalidación de sesión empieza y termina con la activación en vuelo.
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await asentar();

    expect(
      (aLaSecretaria as HTMLButtonElement).disabled,
      'las opciones se volvieron a habilitar con una activación en vuelo',
    ).toBe(true);

    await act(async () => {
      retenida('POST /contexts/actions/activate').soltar();
    });
    await waitFor(() => expect(document.querySelector('dialog')).toBeNull());
    await asentar();
    expect(chip().textContent).toContain(SECRETARIA);
  });
});

describe('#321 · el buscador de la barra vive FUERA de la key del contenido', () => {
  const buscarFrambuesa = async () => {
    const campo = screen.getByRole('combobox');
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: 'frambuesa' } });
    return campo;
  };

  it('los resultados de la universidad no siguen en la lista con la Secretaría activa', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);
    const campo = await buscarFrambuesa();
    const lista = await screen.findByRole('listbox', { name: 'Resultados' });
    expect(await within(lista).findByText(FRAMBUESA)).toBeDefined();

    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);
    await waitFor(() => expect(chip().textContent).toContain(SECRETARIA));

    // La persona vuelve al buscador: lo que escribió sigue ahí.
    fireEvent.focus(campo);
    expect((campo as HTMLInputElement).value).toBe('frambuesa');
    const listaAhora = screen.queryByRole('listbox', { name: 'Resultados' });
    expect(
      listaAhora ? within(listaAhora).queryByText(FRAMBUESA) : null,
      'el buscador sigue ofreciendo una necesidad de la universidad con la Secretaría activa',
    ).toBeNull();

    // Y vuelve a preguntar con el contexto nuevo, sin que nadie teclee.
    await waitFor(() => expect(pedidasDe('GET /search?')).toHaveLength(2), { timeout: 2000 });
    await asentar();
    expect(within(screen.getByRole('listbox', { name: 'Resultados' })).queryByText(FRAMBUESA)).toBeNull();
  });

  it('una búsqueda lenta de la universidad que llega tras el cambio no se pinta', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);
    servidor.retener = (p) => p.startsWith('GET /search?') && servidor.activa === 'm-unach-gestora';
    const campo = await buscarFrambuesa();
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1), { timeout: 2000 });

    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);
    await waitFor(() => expect(chip().textContent).toContain(SECRETARIA));
    fireEvent.focus(campo);

    await act(async () => {
      retenida('GET /search?').soltar();
    });
    await asentar();

    const lista = screen.queryByRole('listbox', { name: 'Resultados' });
    expect(
      lista ? within(lista).queryByText(FRAMBUESA) : null,
      'la respuesta tardía de la búsqueda de la universidad se pintó con la Secretaría activa',
    ).toBeNull();
  });
});

describe('#321 · arranque sin contexto: la sesión se auto-activa en el último (B-04)', () => {
  const ELIGE = /Elige un contexto con el botón/;

  it('mientras la auto-activación vuela NO se pinta «Elige un contexto…», y el contenido se monta UNA vez', async () => {
    servidor.activa = null;
    servidor.ultimaMembresia = 'm-unach-gestora';
    servidor.retener = (p) => p.startsWith('POST /contexts/actions/activate');
    monta(<NeedsPage />);

    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    await asentar();
    // La aplicación está eligiendo sola: decirle a la persona que elija es falso.
    expect(
      screen.queryByText(ELIGE),
      'con la auto-activación en vuelo la pantalla pide elegir contexto a mano',
    ).toBeNull();
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toMatch(/último contexto/i);
    expect(pedidasDe('GET /needs?'), 'se pidió el listado sin contexto').toHaveLength(0);

    await act(async () => {
      retenida('POST /contexts/actions/activate').soltar();
    });

    expect(await screen.findByText(FRAMBUESA)).toBeDefined();
    expect(chip().textContent).toContain(UNACH);
    // Revalida: el listado se pide con el contexto ya activo, y una sola vez.
    expect(pedidasDe('GET /needs?')).toHaveLength(1);
    expect(PEDIDAS.indexOf('POST /contexts/actions/activate m-unach-gestora')).toBeLessThan(
      PEDIDAS.findIndex((p) => p.startsWith('GET /needs?')),
    );
    expect(screen.queryByText(ELIGE)).toBeNull();
  });

  it('si el último contexto ya no está entre los suyos, ENTONCES sí se le pide elegir', async () => {
    servidor.activa = null;
    servidor.ultimaMembresia = 'm-que-ya-no-tiene';
    monta(<NeedsPage />);

    expect(await screen.findByText(ELIGE)).toBeDefined();
    expect(pedidasDe('POST /contexts/actions/activate')).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Todavía no has elegido un contexto/ })).toBeDefined();
  });

  it('si la auto-activación falla, la pantalla no se queda cargando: se le pide elegir', async () => {
    servidor.activa = null;
    servidor.ultimaMembresia = 'm-unach-gestora';
    servidor.retener = (p) => p.startsWith('POST /contexts/actions/activate');
    monta(<NeedsPage />);
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    // El servidor NO llegó a activar: la respuesta es un fallo.
    servidor.activa = null;

    await act(async () => {
      retenida('POST /contexts/actions/activate').soltarCon401();
    });

    expect(await screen.findByText(ELIGE)).toBeDefined();
  });

  it('sin último contexto recordado no hay nada que esperar: se le pide elegir en el acto', async () => {
    servidor.activa = null;
    monta(<NeedsPage />);
    expect(await screen.findByText(ELIGE)).toBeDefined();
    expect(pedidasDe('GET /contexts')).toHaveLength(0);
  });
});
