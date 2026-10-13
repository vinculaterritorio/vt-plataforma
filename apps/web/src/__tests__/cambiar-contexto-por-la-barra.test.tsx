/**
 * Cambiar de contexto por la barra, de punta a punta en el cliente (#321).
 *
 * Es el caso que puso en rojo `e2e/roles/gestor-institucional.spec.ts`: María
 * está en la Universidad Adventista viendo la necesidad en borrador «Pérdidas
 * post-cosecha en productores de frambuesa», abre el selector de la barra,
 * activa la Secretaría Técnica de Ñuble… y la necesidad de la universidad
 * seguía en pantalla. No era una fuga del servidor: la pantalla no volvía a
 * preguntar.
 *
 * Aquí NO se dobla la sesión: corren el `SessionProvider`, el `Shell`, la
 * barra y el `ContextSwitcher` de verdad. Lo único doblado es el cliente HTTP,
 * por un servidor de mentira que —como el de verdad— responde según el
 * contexto que tiene ACTIVO, no según lo que diga el navegador.
 *
 * `cambiar-contexto-revalida.test.tsx` mide lo mismo por cada pantalla del
 * árbol, con el API mudo. Esto mide lo que aquélla no puede: que el DATO de la
 * organización anterior desaparece, que la ficha de algo que ya no se puede
 * ver lo dice, y adónde va el foco.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';

import { SessionProvider } from '@/contexts/SessionContext';
import { Shell } from '@/components/Shell';
import NeedsPage from '@/app/(protected)/needs/page';
import NeedDetailPage from '@/app/(protected)/needs/[id]/page';
import MembershipsPage from '@/app/(protected)/memberships/page';

const FRAMBUESA = 'Pérdidas post-cosecha en productores de frambuesa';
const NO_DISPONIBLE = 'La necesidad no existe o no está disponible para tu organización activa.';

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
      membershipId: 'm-unach-empresa',
      organizationId: 'org-unach',
      organizationName: 'Universidad Adventista de Chile',
      role: 'representante_empresarial',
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
    // Como el API de verdad: dice de quién es. La ficha falla cerrado (#329) y
    // sin `true` explícito no pinta el formulario que esta prueba espera.
    organizationName: 'Universidad Adventista de Chile',
    ownedByActiveOrganization: true,
  };

  const servidor = {
    CONTEXTOS,
    /** La membresía activa EN EL SERVIDOR: de ella sale todo lo que responde. */
    activa: 'm-unach-gestora',
    sesion() {
      return {
        identityId: 'id-maria',
        displayName: 'María Fuentes',
        platformAdmin: false,
        availableContexts: CONTEXTOS.length,
        activeContext: CONTEXTOS.find((c) => c.membershipId === servidor.activa)!,
      };
    },
    /** Las necesidades son de la universidad: sólo se leen desde ella. */
    necesidades() {
      return servidor.activa.startsWith('m-unach') ? [NECESIDAD] : [];
    },
    async get(ruta: string): Promise<unknown> {
      PEDIDAS.push(`GET ${ruta}`);
      if (ruta === '/session') return servidor.sesion();
      if (ruta === '/contexts') return CONTEXTOS;
      if (ruta === '/needs/n-1') {
        const hay = servidor.necesidades()[0];
        // RLS: lo ajeno es un 404 indistinguible, con el texto del API.
        if (!hay) throw new Error('La necesidad no existe o no está disponible para tu organización activa.');
        return hay;
      }
      if (ruta.includes('/suggestions')) return { suggestions: [] };
      return [];
    },
    async getConTotal(ruta: string): Promise<{ datos: unknown; total: number | null }> {
      PEDIDAS.push(`GET ${ruta}`);
      if (ruta.startsWith('/needs?')) {
        const datos = servidor.necesidades();
        return { datos, total: datos.length };
      }
      return { datos: [], total: 0 };
    },
    async post(ruta: string, cuerpo?: { membershipId?: string }): Promise<unknown> {
      PEDIDAS.push(`POST ${ruta}`);
      if (ruta === '/contexts/actions/activate') {
        servidor.activa = cuerpo!.membershipId!;
        return servidor.sesion();
      }
      return {};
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
  useParams: () => ({ id: 'n-1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/needs',
  useSearchParams: () => new URLSearchParams(),
}));

/*
 * UN MODAL QUE HACE INERTE LO DE DETRÁS, como el del navegador.
 *
 * jsdom no implementa `showModal`, y el apaño habitual (`this.open = true`) deja
 * enfocable todo lo que queda detrás del diálogo. Con ese apaño esta prueba
 * afirmaba «el foco vuelve al chip» y pasaba mientras en Chrome caía a <body>
 * (medido el 05-10-2026 en el e2e, #321): el diálogo, al repetirse su efecto,
 * intentaba devolver el foco al chip —inerte, no pasa nada— y acto seguido
 * apuntaba como «quien abrió» a su propio botón «Cerrar».
 *
 * Aquí `focus()` sobre algo de fuera de un diálogo modal abierto NO hace nada,
 * que es lo que hace el navegador, y enfocar un nodo desconectado tampoco. No
 * emula la capa superior ni el `::backdrop`: sólo la inercia, que es la causa.
 */
const focusDeVerdad = HTMLElement.prototype.focus;

beforeEach(() => {
  PEDIDAS.length = 0;
  servidor.activa = 'm-unach-gestora';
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

const monta = (pantalla: React.ReactElement, { estricto = false } = {}) => {
  const arbol = (
    <SessionProvider>
      <Shell>{pantalla}</Shell>
    </SessionProvider>
  );
  return render(estricto ? <StrictMode>{arbol}</StrictMode> : arbol);
};

const chip = () => screen.getByRole('button', { name: /Contexto activo/ });
const pedidasDe = (prefijo: string) => PEDIDAS.filter((p) => p.startsWith(prefijo));

/** Abre el selector desde el chip de la barra, con el foco donde lo deja un clic. */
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

/*
 * ADÓNDE QUEDÓ EL FOCO se mira cuando el foco ya llegó (13-10-2026, #337).
 *
 * Al ELEGIR una opción, el selector se cierra desde la continuación de una
 * promesa —`await activateContext(…)` y después `onClose()`—, fuera de todo
 * `act`. El diálogo sale del DOM en el commit, y el foco lo devuelve un EFECTO
 * que corre después: la limpieza del selector y, de red, el del `Shell`. El
 * `waitFor` de arriba vuelve en cuanto el diálogo desaparece, así que afirmar
 * el foco en la línea siguiente era mirar en el hueco: unas veces el efecto ya
 * había corrido y otras no.
 *
 * Medido instrumentando estas pruebas: al instante `BODY`, 50 ms después
 * `CHIP`. De ahí los rojos intermitentes de este fichero —a solas pasa; en una
 * corrida con más ficheros cae una de las tres pruebas de foco, cada vez una
 * distinta—. Cerrar con el botón «Cerrar» no tiene el hueco: ese clic va
 * dentro de un `act`, que corre los efectos antes de volver.
 *
 * No se relaja lo que se afirma: el foco tiene que ACABAR donde se dice, y si
 * se queda en <body> o va a otro sitio esto agota el tiempo y falla. Es el
 * patrón que ya usaba la prueba de `/memberships`, más abajo.
 */
const elFocoQuedaEn = (destino: () => HTMLElement) =>
  waitFor(() =>
    expect(document.activeElement, 'el foco cayó a <body>, o no llegó adonde debía').toBe(destino()),
  );

describe('#321 · María pasa de la universidad a la Secretaría Técnica por la barra', () => {
  it('/needs: sale un GET /needs NUEVO y la necesidad de la universidad deja de estar en pantalla', async () => {
    monta(<NeedsPage />);
    expect(await screen.findByText(FRAMBUESA)).toBeDefined();
    const barra = chip().closest('header')!;
    const principal = screen.getByRole('main');
    expect(pedidasDe('GET /needs?')).toHaveLength(1);

    PEDIDAS.length = 0;
    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);

    // El orden que QA mirará en el navegador: primero activar, luego pedir.
    await waitFor(() => expect(pedidasDe('GET /needs?')).toHaveLength(1));
    expect(PEDIDAS.indexOf('POST /contexts/actions/activate')).toBeGreaterThanOrEqual(0);
    expect(PEDIDAS.indexOf('POST /contexts/actions/activate')).toBeLessThan(
      PEDIDAS.findIndex((p) => p.startsWith('GET /needs?')),
    );

    await waitFor(() =>
      expect(
        screen.queryByText(FRAMBUESA),
        'la necesidad de la universidad sigue en pantalla con la Secretaría activa',
      ).toBeNull(),
    );
    // El marco es el mismo, y ya dice dónde está.
    expect(chip().closest('header')).toBe(barra);
    expect(screen.getByRole('main')).toBe(principal);
    expect(barra.textContent).toContain('Secretaría Técnica de Ñuble');
  });

  /*
   * SIN StrictMode: es lo que corre en producción. El `Shell` se vuelve a
   * pintar cuando cambia la sesión (lee la clave de contexto desde #321); si
   * con eso `onClose` cambia de identidad, el efecto del diálogo se repite con
   * el modal abierto y pierde a quien lo abrió.
   */
  it('el foco vuelve al chip de la barra: no cae a <body> ni se queda en la pantalla desmontada', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);

    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);

    await elFocoQuedaEn(chip);
    expect(document.activeElement, 'el foco cayó a <body>').not.toBe(document.body);
  });

  /*
   * CON StrictMode: es lo que corre en desarrollo y en el e2e. React invoca
   * cada efecto dos veces al montar; la segunda vez el foco ya está DENTRO del
   * diálogo, y eso no puede pasar por «quien abrió».
   */
  it('con StrictMode (efectos dos veces al montar) el foco también vuelve al chip', async () => {
    monta(<NeedsPage />, { estricto: true });
    await screen.findByText(FRAMBUESA);

    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);

    await elFocoQuedaEn(chip);
    expect(document.activeElement, 'el foco cayó a <body>').not.toBe(document.body);
  });

  it('cerrar el selector sin elegir (botón «Cerrar») también devuelve el foco al chip', async () => {
    monta(<NeedsPage />, { estricto: true });
    await screen.findByText(FRAMBUESA);
    chip().focus();
    fireEvent.click(chip());
    const dialogo = await waitFor(() => {
      const d = document.querySelector('dialog');
      expect(d?.open).toBe(true);
      return d as HTMLDialogElement;
    });
    // Al abrir, el foco entra al diálogo.
    expect(dialogo.contains(document.activeElement)).toBe(true);

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(document.querySelector('dialog')).toBeNull());

    expect(document.activeElement).toBe(chip());
  });

  it('si quien abrió ya no está, el foco va a <main>: nunca a <body>', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);
    const abridor = chip();
    abridor.focus();
    fireEvent.click(abridor);
    const dialogo = await waitFor(() => {
      const d = document.querySelector('dialog');
      expect(d?.open).toBe(true);
      return d as HTMLDialogElement;
    });
    // El chip desaparece con el selector abierto (no debería, pero si pasa…).
    abridor.remove();

    fireEvent.click(await within(dialogo).findByRole('button', { name: /Secretaría Técnica de Ñuble/ }));
    await waitFor(() => expect(document.querySelector('dialog')).toBeNull());

    await elFocoQuedaEn(() => screen.getByRole('main'));
  });

  it('volver a la universidad vuelve a pedir y la necesidad reaparece: no se queda con el vacío de la Secretaría', async () => {
    monta(<NeedsPage />);
    await screen.findByText(FRAMBUESA);
    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);
    await waitFor(() => expect(screen.queryByText(FRAMBUESA)).toBeNull());

    PEDIDAS.length = 0;
    await activarPorLaBarra(/Universidad Adventista de Chile, Gestor institucional/i);

    expect(await screen.findByText(FRAMBUESA)).toBeDefined();
    expect(pedidasDe('GET /needs?')).toHaveLength(1);
  });
});

describe('#321 · una ficha abierta de algo que el contexto nuevo no puede ver', () => {
  it('/needs/[id]: se vuelve a pedir, el contenido de la necesidad se va y se dice que no está disponible', async () => {
    monta(<NeedDetailPage />);
    expect((await screen.findAllByDisplayValue(FRAMBUESA)).length).toBeGreaterThan(0);

    PEDIDAS.length = 0;
    await activarPorLaBarra(/Secretaría Técnica de Ñuble/);

    await waitFor(() => expect(pedidasDe('GET /needs/n-1')).not.toHaveLength(0));
    const alerta = await within(screen.getByRole('main')).findByRole('alert');
    // Lo que dice el API, en español llano; ni un código ni una traza.
    expect(alerta.textContent).toBe(NO_DISPONIBLE);
    expect(screen.queryAllByDisplayValue(FRAMBUESA), 'el título de la universidad sigue en un campo').toHaveLength(0);
    expect(screen.getByRole('main').textContent).not.toContain('frambuesa');
  });
});

describe('#321 · cambiar de contexto DESDE el contenido (`OtroContextoLoPermite`)', () => {
  it('/memberships: el botón pulsado desaparece con la pantalla y el foco va a <main>, no a <body>', async () => {
    // Representante empresarial no administra membresías; la gestora sí.
    servidor.activa = 'm-unach-empresa';
    monta(<MembershipsPage />);
    const ir = await screen.findByRole('button', {
      name: /Gestor institucional en Universidad Adventista de Chile/i,
    });
    ir.focus();
    expect(screen.getByRole('main').contains(document.activeElement)).toBe(true);

    fireEvent.click(ir);

    await waitFor(() => expect(ir.isConnected, 'la pantalla no se revalidó').toBe(false));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('main')));
    expect(chip().textContent).toContain('Universidad Adventista de Chile');
  });
});
