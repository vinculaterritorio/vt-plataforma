/**
 * Al llegar sin contexto la aplicación abre la última MEMBRESÍA, y la que dice
 * el servidor (#337).
 *
 * El defecto: la sesión sólo traía la última ORGANIZACIÓN y el cliente abría «la
 * primera membresía de esa organización». Con dos membresías en la misma, María
 * salía como gestora institucional y volvía como representante empresarial sin
 * haberlo elegido, con la pantalla diciendo «Abriendo tu último contexto…»
 * (medido en navegador el 05-10-2026, #321).
 *
 * Como en `cambiar-contexto-respuestas-tardias.test.tsx`, corren el
 * `SessionProvider`, el `Shell`, la barra y el selector de verdad. Lo único
 * doblado es el cliente HTTP, por un servidor de mentira que —como el de verdad
 * desde #337— RECUERDA cuál fue la última membresía, dice en `/session` si sigue
 * disponible y la marca en `/contexts`. Así se puede hacer que el servidor diga
 * cada cosa que puede decir y mirar qué hace la pantalla con ella.
 *
 * Esto sustituye a `session.test.ts`: siete pruebas que simulaban el servicio y
 * afirmaban sobre sus propias simulaciones, sin montar el proveedor
 * (`gobernanza/auditorias/AUDITORIA_LOCAL_GITHUB_2026-09-07.md` ya las señalaba).
 * Una de ellas tenía escrito el defecto como si fuera la regla:
 * `contexts.find((ctx) => ctx.organizationId === session.lastOrganizationId)`.
 *
 * El aviso como componente —textos, teclado, axe— se prueba junto a él, en
 * `components/AvisoDeUltimoContexto.test.tsx`. La otra mitad, que el servidor
 * diga la verdad, en `apps/api/src/ultima-membresia-http.test.ts`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { useState } from 'react';

import { SessionProvider, useSession } from '@/contexts/SessionContext';
import { SessionGuard } from '@/components/SessionGuard';
import { Shell } from '@/components/Shell';
import CallbackPage from '@/app/auth/callback/page';

const ABRIENDO = 'Abriendo tu último contexto';
const ELIGE = /Elige un contexto con el botón/;
const ACTIVAR = 'POST /contexts/actions/activate';

const { servidor, PEDIDAS, MONTAJES, ruta, enrutador } = vi.hoisted(() => {
  const PEDIDAS: string[] = [];
  /** Con qué contexto se montó el contenido, cada vez que se montó. */
  const MONTAJES: string[] = [];
  /** Dónde está el navegador, con qué parámetros, y adónde lo mandó la pantalla. */
  const ruta = { actual: '/mi-trabajo', parametros: '', reemplazos: [] as string[] };
  /*
   * UNO solo, como el de Next, que es estable entre renders. Con un objeto
   * nuevo en cada `useRouter()` los efectos que dependen de él —el del retorno
   * del acceso— se volverían a disparar en cada render, y la prueba mediría un
   * bucle que la aplicación no tiene.
   */
  const enrutador = {
    push: () => undefined,
    replace: (destino: string) => {
      ruta.reemplazos.push(destino);
    },
    refresh: () => undefined,
  };

  interface Contexto {
    membershipId: string;
    organizationId: string;
    organizationName: string;
    organizationKind: string;
    role: string;
  }

  // María: dos membresías en la MISMA organización y una en otra.
  const GESTORA: Contexto = {
    membershipId: 'm-unach-gestora',
    organizationId: 'org-unach',
    organizationName: 'Universidad Adventista de Chile',
    organizationKind: 'universidad',
    role: 'gestor_institucional',
  };
  const REPRESENTANTE: Contexto = {
    membershipId: 'm-unach-representante',
    organizationId: 'org-unach',
    organizationName: 'Universidad Adventista de Chile',
    organizationKind: 'universidad',
    role: 'representante_empresarial',
  };
  const SECRETARIA: Contexto = {
    membershipId: 'm-secretaria',
    organizationId: 'org-secretaria',
    organizationName: 'Secretaría Técnica de Ñuble',
    organizationKind: 'operador',
    role: 'gestor_regional',
  };
  // Rodrigo: OTRA persona, con su propia membresía. Está para «cerraron la
  // sesión y entró otra persona en este mismo navegador» (N3 del CONTRA).
  const DE_RODRIGO: Contexto = {
    membershipId: 'm-agricola-rodrigo',
    organizationId: 'org-agricola',
    organizationName: 'Agrícola Las Vegas Ltda.',
    organizationKind: 'empresa',
    role: 'representante_empresarial',
  };
  const TODAS = [GESTORA, REPRESENTANTE, SECRETARIA, DE_RODRIGO];

  /** De quién es la sesión: una membresía es de UNA identidad. */
  interface Persona {
    identityId: string;
    displayName: string;
    membresias: string[];
  }
  const MARIA: Persona = {
    identityId: 'id-maria',
    displayName: 'María Fuentes',
    membresias: [GESTORA.membershipId, REPRESENTANTE.membershipId, SECRETARIA.membershipId],
  };
  const RODRIGO: Persona = {
    identityId: 'id-rodrigo',
    displayName: 'Rodrigo Pérez',
    membresias: [DE_RODRIGO.membershipId],
  };

  interface Fallo {
    status: number;
    code?: string;
  }

  const fallar = (mensaje: string, fallo: Fallo): never => {
    const error = new Error(mensaje);
    Object.assign(error, fallo);
    throw error;
  };

  const servidor = {
    GESTORA,
    REPRESENTANTE,
    SECRETARIA,
    DE_RODRIGO,
    MARIA,
    RODRIGO,
    /**
     * De quién es la sesión que hay tras la cookie. Cambiarla es lo que pasa
     * cuando, en OTRA pestaña, se cierra la sesión y entra otra persona: esta
     * pestaña sigue abierta y su próxima lectura trae a alguien distinto.
     */
    persona: MARIA as Persona,
    /** En qué orden lista el servidor los contextos. */
    orden: [SECRETARIA, GESTORA, REPRESENTANTE, DE_RODRIGO] as Contexto[],
    /** Las membresías que HOY están activas: quitar una es revocarla. */
    vigentes: new Set<string>(),
    /** La membresía activa EN EL SERVIDOR. */
    activa: null as string | null,
    /** La última membresía que el servidor RECUERDA; puede no estar ya vigente. */
    ultima: null as string | null,
    /** Un API anterior a #337: sólo dice la organización y marca `false` en todas. */
    apiAnteriorA337: false,
    /** Qué marca `/contexts`, cuando tiene que contradecir a `/session`. */
    marcar: null as ((membershipId: string) => boolean) | null,
    /** Con qué falla activar; `null` = el servidor decide por sí mismo. */
    falloAlActivar: null as Fallo | null,
    /** Con qué falla listar los contextos; `null` = contesta la lista. */
    falloAlListar: null as Fallo | null,
    /**
     * Algo que pasa en el servidor JUSTO DESPUÉS de contestar una petición:
     * la respuesta ya salió con el estado de antes, y la siguiente ve el de
     * después. Es como se escribe «la revocaron entre una lectura y la otra».
     */
    despuesDe: null as ((peticion: string) => void) | null,
    retener: null as ((peticion: string) => boolean) | null,
    retenidas: [] as Array<{ peticion: string; soltar: () => void }>,

    /** Las membresías vigentes DE QUIEN TIENE LA SESIÓN: las de otra persona no existen para ella. */
    contextos(): Contexto[] {
      return servidor.orden.filter(
        (c) => servidor.vigentes.has(c.membershipId) && servidor.persona.membresias.includes(c.membershipId),
      );
    },

    sesion() {
      const lista = servidor.contextos();
      const recordada = TODAS.find((c) => c.membershipId === servidor.ultima);
      const base = {
        identityId: servidor.persona.identityId,
        displayName: servidor.persona.displayName,
        platformAdmin: false,
        availableContexts: lista.length,
        activeContext: lista.find((c) => c.membershipId === servidor.activa) ?? null,
        lastOrganizationId: recordada?.organizationId ?? null,
      };
      if (servidor.apiAnteriorA337) return base;
      return {
        ...base,
        lastMembershipId: servidor.ultima,
        lastMembershipAvailable: lista.some((c) => c.membershipId === servidor.ultima),
      };
    },

    /** Calcula YA —con el estado del servidor al llegar— y entrega cuando toque. */
    entregar<T>(peticion: string, calcular: () => T): Promise<T> {
      PEDIDAS.push(peticion);
      let resultado: { valor: T } | { error: unknown };
      try {
        resultado = { valor: calcular() };
      } catch (error) {
        resultado = { error };
      }
      servidor.despuesDe?.(peticion);
      const entrega = () =>
        'error' in resultado ? Promise.reject(resultado.error) : Promise.resolve(resultado.valor);
      if (!servidor.retener?.(peticion)) return entrega();
      return new Promise<T>((resolver, rechazar) => {
        servidor.retenidas.push({ peticion, soltar: () => void entrega().then(resolver, rechazar) });
      });
    },

    get(rutaPedida: string): Promise<unknown> {
      return servidor.entregar(`GET ${rutaPedida}`, () => {
        if (rutaPedida === '/session') return servidor.sesion();
        if (rutaPedida === '/contexts') {
          if (servidor.falloAlListar) {
            return fallar('El servidor no pudo atender la solicitud en este momento.', servidor.falloAlListar);
          }
          return servidor.contextos().map((c) => ({
            ...c,
            lastUsed: servidor.apiAnteriorA337
              ? false
              : servidor.marcar
                ? servidor.marcar(c.membershipId)
                : c.membershipId === servidor.ultima,
          }));
        }
        return [];
      });
    },

    post(rutaPedida: string, cuerpo?: { membershipId?: string }): Promise<unknown> {
      return servidor.entregar(`POST ${rutaPedida} ${cuerpo?.membershipId ?? ''}`.trim(), () => {
        if (rutaPedida !== '/contexts/actions/activate') return {};
        const pedida = cuerpo?.membershipId ?? '';
        if (servidor.falloAlActivar) {
          return fallar('El servidor no pudo atender la solicitud en este momento.', servidor.falloAlActivar);
        }
        // El servidor revalida SIEMPRE, contra las membresías vigentes de quien
        // tiene la sesión (ADR-026): ni una que ya no vale, ni una de otra persona.
        if (!servidor.contextos().some((c) => c.membershipId === pedida)) {
          return fallar('Ese contexto ya no está disponible para ti. Elige otro.', {
            status: 403,
            code: 'VT_CONTEXT_INVALID',
          });
        }
        servidor.activa = pedida;
        servidor.ultima = pedida;
        return servidor.sesion();
      });
    },
  };
  return { servidor, PEDIDAS, MONTAJES, ruta, enrutador };
});

vi.mock('@/services/api', async (original) => ({
  ...((await original()) as object),
  apiClient: {
    get: (r: string) => servidor.get(r),
    getConTotal: async (r: string) => ({ datos: await servidor.get(r), total: 0 }),
    post: (r: string, c?: { membershipId?: string }) => servidor.post(r, c),
    postForm: (r: string) => servidor.post(r),
    patch: (r: string) => servidor.post(r),
    put: (r: string) => servidor.post(r),
    delete: (r: string) => servidor.post(r),
  },
}));
vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => enrutador,
  usePathname: () => ruta.actual,
  useSearchParams: () => new URLSearchParams(ruta.parametros),
}));

const { GESTORA, REPRESENTANTE, SECRETARIA, DE_RODRIGO, MARIA, RODRIGO } = servidor;
const ETIQUETA: Record<string, string> = {
  gestor_institucional: 'Gestor institucional',
  representante_empresarial: 'Representante empresarial',
};

/** Una pantalla cualquiera: dice en qué contexto está, o pide elegir uno. */
function Pantalla() {
  const { session } = useSession();
  const contexto = session?.activeContext ?? null;
  // El inicializador corre una vez por MONTAJE, que es lo que se quiere contar
  // —no los repintados—, y apunta con qué contexto nació la pantalla.
  useState(() => MONTAJES.push(contexto?.membershipId ?? 'sin-contexto'));
  return contexto ? (
    <h1>{`Trabajando en ${contexto.organizationName} como ${contexto.role}`}</h1>
  ) : (
    <>
      <h1>Necesidades</h1>
      <p>Elige un contexto con el botón «Elegir contexto» de la barra superior.</p>
    </>
  );
}

/**
 * Como `app/(protected)/layout.tsx`: el guardia no monta el `Shell` hasta que
 * hay sesión. Sin él, el contenido se montaría una vez de más —antes de saber
 * nada— y «se monta UNA vez» mediría el arnés y no la aplicación.
 */
const monta = () =>
  render(
    <SessionProvider>
      <SessionGuard>
        <Shell>
          <Pantalla />
        </Shell>
      </SessionGuard>
    </SessionProvider>,
  );

/**
 * Un botón que activa un contexto SIN pasar por el selector, fuera del `Shell`
 * para que exista también mientras la aplicación dice «Abriendo…». Hace falta
 * para tener una activación a mano y la auto-activación en vuelo a la vez, con
 * cada respuesta soltada cuando la prueba quiere.
 */
function Sonda() {
  const { activateContext } = useSession();
  return (
    <button type="button" onClick={() => void activateContext(REPRESENTANTE.membershipId).catch(() => {})}>
      elegir representante a mano
    </button>
  );
}

const conSonda = () => (
  <SessionProvider>
    <Sonda />
    <SessionGuard>
      <Shell>
        <Pantalla />
      </Shell>
    </SessionGuard>
  </SessionProvider>
);
const montaConSonda = () => render(conSonda());

const pedidasDe = (prefijo: string) => PEDIDAS.filter((p) => p.startsWith(prefijo));
const chipConContexto = () => screen.getByRole('button', { name: /^Contexto activo:/ });
const chipSinContexto = () => screen.getByRole('button', { name: /Todavía no has elegido un contexto/ });
/** Deja correr las promesas ya resueltas y lo que React tenga pendiente. */
const asentar = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const soltar = (prefijo: string) => {
  const r = servidor.retenidas.find((x) => x.peticion.startsWith(prefijo));
  if (!r) throw new Error(`no hay ninguna petición retenida que empiece por «${prefijo}»`);
  servidor.retenidas = servidor.retenidas.filter((x) => x !== r);
  return act(async () => {
    r.soltar();
  });
};

/**
 * Apunta si un texto llegó a estar en pantalla en ALGÚN momento. Una aserción
 * al final sólo dice cómo quedó: una frase falsa que dura un parpadeo no la ve.
 */
function vigilar(texto: string) {
  let veces = 0;
  const mirar = () => {
    if (document.body.textContent?.includes(texto)) veces += 1;
  };
  const observador = new MutationObserver(mirar);
  observador.observe(document.body, { childList: true, subtree: true, characterData: true });
  return {
    /** Para afirmar «nunca»: lo que apuntó el observador, MÁS una mirada ahora. */
    veces: () => {
      mirar();
      return veces;
    },
    /**
     * Sólo lo que apuntó el OBSERVADOR, sin mirar ahora. Es lo que valida al
     * propio vigía: con la mirada de `veces()` un observador muerto pasaría
     * igual el control positivo, porque la frase sigue en pantalla.
     */
    apuntadas: () => veces,
    parar: () => observador.disconnect(),
  };
}

const focusDeVerdad = HTMLElement.prototype.focus;

beforeEach(() => {
  PEDIDAS.length = 0;
  MONTAJES.length = 0;
  ruta.actual = '/mi-trabajo';
  ruta.parametros = '';
  ruta.reemplazos.length = 0;
  servidor.persona = MARIA;
  servidor.orden = [SECRETARIA, GESTORA, REPRESENTANTE, DE_RODRIGO];
  servidor.vigentes = new Set([
    GESTORA.membershipId,
    REPRESENTANTE.membershipId,
    SECRETARIA.membershipId,
    DE_RODRIGO.membershipId,
  ]);
  servidor.activa = null;
  servidor.ultima = null;
  servidor.apiAnteriorA337 = false;
  servidor.marcar = null;
  servidor.falloAlActivar = null;
  servidor.falloAlListar = null;
  servidor.despuesDe = null;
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

describe('#337 · se abre la membresía que el servidor marca, no «la primera de esa organización»', () => {
  // En los DOS sentidos, y cada vez con la OTRA membresía de la misma
  // organización por delante en la lista: con un solo sentido, o con la usada
  // en primer lugar, el defecto también pasaría esta prueba.
  it.each([
    { usada: GESTORA, otra: REPRESENTANTE },
    { usada: REPRESENTANTE, otra: GESTORA },
  ])('salió como $usada.role: vuelve como $usada.role', async ({ usada, otra }) => {
    servidor.ultima = usada.membershipId;
    servidor.orden = [SECRETARIA, otra, usada];
    monta();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: `Trabajando en Universidad Adventista de Chile como ${usada.role}`,
      }),
    ).toBeDefined();

    // Lo que lo hace una prueba del defecto: la otra iba primero y no se abrió.
    expect(servidor.contextos().find((c) => c.organizationId === usada.organizationId)?.membershipId).toBe(
      otra.membershipId,
    );
    expect(pedidasDe(ACTIVAR), 'se activó otra membresía, o más de una vez').toEqual([
      `${ACTIVAR} ${usada.membershipId}`,
    ]);
    expect(servidor.activa).toBe(usada.membershipId);
    expect(chipConContexto().textContent).toContain(ETIQUETA[usada.role]);
    expect(chipConContexto().textContent).not.toContain(ETIQUETA[otra.role]);
    // Se abrió lo que se dijo: no hay nada que avisar.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('mientras lo abre lo dice, no pide elegir, y el contenido se monta UNA vez y ya con su contexto', async () => {
    servidor.ultima = REPRESENTANTE.membershipId;
    servidor.retener = (p) => p.startsWith(ACTIVAR);
    // Control positivo del vigía (H6 del CONTRA): las pruebas de más abajo lo
    // usan para afirmar que la frase NO se pintó nunca. Aquí SÍ se pinta, y si
    // el vigía no la apunta es que no ve, y aquellos «cero» no dicen nada.
    const abriendo = vigilar(ABRIENDO);
    monta();

    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    await asentar();
    abriendo.parar();
    expect(
      abriendo.apuntadas(),
      'el observador no apuntó una frase que está en pantalla: los «nunca» de este fichero no miden',
    ).toBeGreaterThan(0);
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toBe(`${ABRIENDO}…`);
    expect(screen.queryByText(ELIGE), 'pide elegir a mano mientras la aplicación elige sola').toBeNull();
    expect(MONTAJES, 'el contenido se montó antes de tener contexto').toEqual([]);

    await soltar(ACTIVAR);
    expect(
      await screen.findByRole('heading', { level: 1, name: /como representante_empresarial$/ }),
    ).toBeDefined();
    expect(MONTAJES).toEqual([REPRESENTANTE.membershipId]);
  });

  it('con una sola marca en otra organización abre ésa: la marca manda, no el orden ni la organización', async () => {
    servidor.ultima = SECRETARIA.membershipId;
    servidor.orden = [GESTORA, REPRESENTANTE, SECRETARIA];
    monta();

    expect(await screen.findByRole('heading', { level: 1, name: /Secretaría Técnica de Ñuble/ })).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${SECRETARIA.membershipId}`]);
  });
});

describe('#337 · si el último contexto ya no está disponible no se abre ninguno, y se dice', () => {
  it('revocada la que usó: ni la abre ni cae a la otra de la misma organización, y «Abriendo…» no se llega a decir', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.vigentes.delete(GESTORA.membershipId);
    const abriendo = vigilar(ABRIENDO);
    monta();

    const aviso = await screen.findByRole('alert');
    await asentar();
    abriendo.parar();

    // La otra membresía de la misma organización SIGUE activa: es la que el
    // defecto habría abierto sin que nadie la eligiera.
    expect(servidor.contextos().map((c) => c.membershipId)).toContain(REPRESENTANTE.membershipId);
    expect(pedidasDe(ACTIVAR), 'abrió un contexto que la persona no eligió').toEqual([]);
    expect(servidor.activa).toBeNull();

    // Qué pasó y qué hacer.
    expect(aviso.textContent).toContain('Tu último contexto ya no está disponible');
    expect(aviso.textContent).toContain('ya no está vigente');
    expect(aviso.textContent).toContain('no abrimos ningún contexto por ti');
    expect(aviso.textContent).toContain('Elige con cuál quieres trabajar ahora');
    expect(within(aviso).getByRole('button', { name: 'Elegir contexto' })).toBeDefined();
    // Nunca un identificador ni un código (CLAUDE.md, «Reglas de producto»).
    expect(aviso.textContent).not.toMatch(/VT_|m-unach|org-unach|membership/i);

    // La frase «Abriendo tu último contexto…» habría sido falsa: no se pintó
    // ni un instante, y tampoco se preguntó por los contextos para nada.
    expect(abriendo.veces(), 'se anunció que se abría un contexto que no se iba a abrir').toBe(0);
    expect(pedidasDe('GET /contexts')).toEqual([]);

    // Y la pantalla queda como la de quien tiene que elegir.
    expect(screen.getByText(ELIGE)).toBeDefined();
    expect(chipSinContexto()).toBeDefined();
    expect(MONTAJES).toEqual(['sin-contexto']);
  });

  it('la revocan ENTRE la sesión y la lista: la lista llega sin marca y no se abre nada, tampoco la otra', async () => {
    servidor.ultima = GESTORA.membershipId;
    // `/session` todavía la da por disponible; en cuanto contesta, la revocan.
    servidor.despuesDe = (peticion) => {
      if (peticion === 'GET /session') servidor.vigentes.delete(GESTORA.membershipId);
    };
    monta();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('Tu último contexto ya no está disponible');
    // Esta vez sí se preguntó —la sesión decía que estaba— y la respuesta no
    // marcó ninguna: la que queda de esa organización NO se abre en su lugar.
    expect(pedidasDe('GET /contexts')).toHaveLength(1);
    expect(servidor.contextos().map((c) => c.membershipId)).toContain(REPRESENTANTE.membershipId);
    expect(pedidasDe(ACTIVAR)).toEqual([]);
    expect(screen.getByText(ELIGE)).toBeDefined();
  });

  it('el servidor la rechaza al activar (ya no vale en ese instante): lo dice igual, sin el código', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.falloAlActivar = { status: 403, code: 'VT_CONTEXT_INVALID' };
    monta();

    const aviso = await screen.findByRole('alert');
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${GESTORA.membershipId}`]);
    expect(aviso.textContent).toContain('Tu último contexto ya no está disponible');
    expect(aviso.textContent).not.toContain('VT_CONTEXT_INVALID');
    expect(chipSinContexto()).toBeDefined();
  });

  it('si abrirlo falla por otra cosa, dice que no se pudo y qué hacer; no se queda cargando', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.falloAlActivar = { status: 503 };
    monta();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('No pudimos abrir tu último contexto');
    expect(aviso.textContent).toContain('Elige con cuál quieres trabajar');
    expect(aviso.textContent).toContain('recarga la página');
    expect(screen.queryByText(new RegExp(ABRIENDO))).toBeNull();
    expect(screen.getByText(ELIGE)).toBeDefined();
  });

  it('dos opciones marcadas: el servidor se contradice y la aplicación no elige entre ellas', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.marcar = (id) => id !== SECRETARIA.membershipId;
    monta();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('No pudimos abrir tu último contexto');
    expect(pedidasDe(ACTIVAR)).toEqual([]);
  });

  it('sin ninguna otra membresía activa no manda a elegir lo que no existe: dice a quién pedir acceso', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.vigentes.clear();
    monta();

    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('Tu último contexto ya no está disponible');
    expect(aviso.textContent).toContain('no tienes otra activa');
    expect(aviso.textContent).toContain('quien administra la plataforma');
    expect(aviso.textContent).not.toContain('Elige con cuál');
    expect(within(aviso).queryByRole('button', { name: 'Elegir contexto' })).toBeNull();
  });

  it('elegir a mano desde el aviso lo deja atrás: abre el selector, y con el contexto activo el aviso desaparece', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.vigentes.delete(GESTORA.membershipId);
    monta();

    const aviso = await screen.findByRole('alert');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Elegir contexto' }));
    const dialogo = await waitFor(() => {
      const d = document.querySelector('dialog');
      expect(d?.open).toBe(true);
      return d as HTMLDialogElement;
    });
    // La otra de la misma organización se ofrece; la revocada, no. Se espera
    // a que la lista esté antes de afirmar lo que NO trae.
    const laOtra = await within(dialogo).findByRole('button', {
      name: 'Universidad Adventista de Chile, Representante empresarial · Universidad',
    });
    expect(within(dialogo).queryByRole('button', { name: /Gestor institucional/ })).toBeNull();
    fireEvent.click(laOtra);

    await waitFor(() => expect(document.querySelector('dialog')).toBeNull());
    expect(await screen.findByRole('heading', { level: 1, name: /como representante_empresarial$/ })).toBeDefined();
    expect(screen.queryByRole('alert'), 'el aviso siguió con un contexto ya activo').toBeNull();
    // Esta vez SÍ la eligió ella.
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${REPRESENTANTE.membershipId}`]);
    // El botón que abrió el selector desapareció con el aviso: el foco no cae a <body>.
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe('#337 · sin dato no se inventa uno', () => {
  it('quien nunca activó un contexto elige, y no se le avisa de nada: no ha perdido nada', async () => {
    monta();

    expect(await screen.findByText(ELIGE)).toBeDefined();
    await asentar();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(pedidasDe('GET /contexts')).toEqual([]);
    expect(pedidasDe(ACTIVAR)).toEqual([]);
  });

  it('con un API anterior a #337 (sólo la organización) no se vuelve a buscar por organización: se pide elegir', async () => {
    servidor.apiAnteriorA337 = true;
    servidor.ultima = GESTORA.membershipId;
    monta();

    expect(await screen.findByText(ELIGE)).toBeDefined();
    await asentar();
    // La sesión SÍ trae la última organización, y hay dos membresías en ella.
    expect((servidor.sesion() as { lastOrganizationId: string | null }).lastOrganizationId).toBe('org-unach');
    expect(
      pedidasDe(ACTIVAR),
      'abrió una membresía de la última organización sin que el servidor dijera cuál',
    ).toEqual([]);
    expect(screen.queryByText(new RegExp(ABRIENDO))).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('#337 · perder el contexto a mitad de sesión no abre otro por su cuenta', () => {
  it('le revocan la membresía en la que estaba: se le dice, y NO pasa a la otra de la misma organización', async () => {
    servidor.activa = GESTORA.membershipId;
    servidor.ultima = GESTORA.membershipId;
    monta();
    expect(await screen.findByRole('heading', { level: 1, name: /como gestor_institucional$/ })).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([]);

    // El servidor deja de proyectar el contexto: la membresía ya no está viva.
    servidor.vigentes.delete(GESTORA.membershipId);
    servidor.activa = null;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    const aviso = await screen.findByRole('alert');
    await asentar();
    expect(aviso.textContent).toContain('El contexto en el que estabas ya no está disponible');
    expect(
      pedidasDe(ACTIVAR),
      'al perder su contexto la aplicación la pasó sola a otra membresía de la misma organización',
    ).toEqual([]);
    expect(chipSinContexto()).toBeDefined();
    expect(screen.getByText(ELIGE)).toBeDefined();
  });

  /*
   * H2 del CONTRA de #337. La prueba de arriba pasaba por casualidad: la
   * membresía revocada era TAMBIÉN la última usada, así que no quedaba ninguna
   * que abrir. Si otra sesión de la misma persona —otro dispositivo, otra
   * pestaña— usó después otra membresía, el servidor dice que ESA es la última
   * y que está disponible; y como esta pestaña había llegado con contexto, el
   * candado de la auto-activación seguía abierto: decía «Abriendo tu último
   * contexto…» y la pasaba sola a la otra, sin decirle que la suya se revocó.
   *
   * La auto-activación es SÓLO para la llegada sin contexto.
   */
  it('llegó con un contexto, otra sesión suya usó OTRO después y le revocan el suyo: no pasa sola al otro', async () => {
    servidor.activa = GESTORA.membershipId;
    // Lo que el servidor recuerda como último NO es lo que esta pestaña tiene abierto.
    servidor.ultima = REPRESENTANTE.membershipId;
    monta();
    expect(await screen.findByRole('heading', { level: 1, name: /como gestor_institucional$/ })).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([]);

    servidor.vigentes.delete(GESTORA.membershipId);
    servidor.activa = null;
    const abriendo = vigilar(ABRIENDO);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(pedidasDe('GET /session')).toHaveLength(2));
    await asentar();
    abriendo.parar();

    // El servidor SÍ ofrece un último contexto disponible: es lo que tentaba.
    const sesion = servidor.sesion() as { lastMembershipId: string | null; lastMembershipAvailable: boolean };
    expect(sesion.lastMembershipId).toBe(REPRESENTANTE.membershipId);
    expect(sesion.lastMembershipAvailable).toBe(true);

    // Lo primero, lo que NO puede pasar: que la cambie de contexto sola.
    expect(
      pedidasDe(ACTIVAR),
      'perdió su contexto a mitad de sesión y la aplicación la pasó sola al último que usó en otra sesión',
    ).toEqual([]);
    expect(servidor.activa).toBeNull();
    expect(abriendo.veces(), 'dijo «Abriendo tu último contexto…» a mitad de sesión').toBe(0);
    expect(pedidasDe('GET /contexts'), 'ni siquiera tenía que preguntar por los contextos').toEqual([]);

    // Qué pasó —a ESTA pestaña, no a «su último contexto»— y qué hacer.
    const aviso = await screen.findByRole('alert');
    expect(aviso.textContent).toContain('El contexto en el que estabas ya no está disponible');
    expect(aviso.textContent).toContain('dejó de estar vigente');
    expect(aviso.textContent).toContain('no abrimos otro por ti');
    expect(within(aviso).getByRole('button', { name: 'Elegir contexto' })).toBeDefined();
    expect(aviso.textContent).not.toContain('Tu último contexto');
    expect(chipSinContexto()).toBeDefined();
    expect(screen.getByText(ELIGE)).toBeDefined();
  });

  /*
   * N2 del CONTRA de #337 — SE ESCRIBE, NO SE CAMBIA. «Recargar es llegar».
   *
   * La prueba de arriba dice que la pestaña que pierde su contexto no pasa sola
   * a otro. Eso lo sabe la PESTAÑA (`tuvoContexto`), y una recarga la deja sin
   * memoria: al cargar de nuevo la sesión llega sin contexto, el servidor
   * ofrece como último el que la persona usó en otra sesión, y se le abre. El
   * aviso «no abrimos otro por ti» vale, por tanto, hasta el F5.
   *
   * Es el comportamiento de HOY, y esta prueba lo FIJA para que cambiarlo sea
   * una decisión y no un accidente. Si debe seguir así lo decide el concilio.
   * La alternativa —recordar entre cargas que ese contexto se perdió y no
   * abrir otro— necesita memoria fuera de la pestaña, o que lo diga el
   * servidor, y no se construye sin esa decisión.
   */
  it('N2 · recargar es llegar: tras perder su contexto, un F5 SÍ abre el último que usó en otra sesión', async () => {
    servidor.activa = GESTORA.membershipId;
    servidor.ultima = REPRESENTANTE.membershipId;
    const pestana = monta();
    expect(await screen.findByRole('heading', { level: 1, name: /como gestor_institucional$/ })).toBeDefined();

    servidor.vigentes.delete(GESTORA.membershipId);
    servidor.activa = null;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const aviso = await screen.findByRole('alert');
    await asentar();
    expect(aviso.textContent).toContain('El contexto en el que estabas ya no está disponible');
    expect(aviso.textContent).toContain('no abrimos otro por ti');
    expect(pedidasDe(ACTIVAR), 'antes de recargar no se abre nada: eso es H2').toEqual([]);

    // F5: la pestaña empieza de cero. Que tuvo un contexto y lo perdió no lo
    // recuerda nadie: ni ella, ni el servidor.
    pestana.unmount();
    monta();

    expect(await screen.findByRole('heading', { level: 1, name: /como representante_empresarial$/ })).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${REPRESENTANTE.membershipId}`]);
    expect(servidor.activa).toBe(REPRESENTANTE.membershipId);
    expect(screen.queryByRole('alert'), 'tras recargar no queda rastro del aviso').toBeNull();
  });
});

/*
 * N3 del CONTRA de #337. «El contexto en el que estabas ya no está disponible:
 * la membresía con la que estabas trabajando dejó de estar vigente» es una
 * frase sobre UNA persona. Lo que la pestaña recordaba —que tuvo un contexto—
 * no decía DE QUIÉN: si en otra pestaña se cerraba la sesión y entraba otra
 * persona, a ésta se le decía que había perdido una membresía que nunca tuvo.
 *
 * Todo lo que la pestaña sabe de una llegada es de una identidad: que tuvo
 * contexto, que ya se intentó abrir el último, cómo terminó ese intento. Si la
 * sesión que llega es de otra identidad, es una LLEGADA: vale la regla de quien
 * llega, y nada de lo que le pasó a la anterior.
 *
 * El servidor de mentira cambia de persona entre dos lecturas, que es lo que
 * ve una pestaña que se quedó abierta.
 */
describe('#337 · si en la pestaña entra OTRA persona es una llegada, no un contexto perdido', () => {
  const PERDIDO = 'El contexto en el que estabas';

  /** En otra pestaña cierran la sesión y entra otra persona, sin contexto. */
  const entraOtraPersona = (persona: typeof MARIA, ultima: string | null) => {
    servidor.persona = persona;
    servidor.activa = null;
    servidor.ultima = ultima;
  };
  /** Esta pestaña vuelve a estar delante y revalida la sesión. */
  const volverALaPestana = async () => {
    const lecturas = pedidasDe('GET /session').length;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(pedidasDe('GET /session')).toHaveLength(lecturas + 1));
  };
  const esLaPestanaDe = (persona: typeof MARIA) =>
    screen.findByRole('link', { name: `Cuenta de ${persona.displayName}` });

  it('la anterior tenía contexto y la que entra nunca activó ninguno: no se le dice que perdió «el suyo»', async () => {
    servidor.activa = GESTORA.membershipId;
    servidor.ultima = GESTORA.membershipId;
    monta();
    expect(await screen.findByRole('heading', { level: 1, name: /como gestor_institucional$/ })).toBeDefined();

    const perdido = vigilar(PERDIDO);
    entraOtraPersona(RODRIGO, null);
    await volverALaPestana();
    expect(await esLaPestanaDe(RODRIGO)).toBeDefined();
    await asentar();
    perdido.parar();

    expect(
      perdido.veces(),
      'a quien acaba de entrar se le dijo que la membresía con la que trabajaba dejó de estar vigente',
    ).toBe(0);
    // Nunca activó un contexto: no ha perdido nada, sólo elige.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(ELIGE)).toBeDefined();
    expect(chipSinContexto()).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([]);
  });

  it('y si la que entra tiene un último contexto disponible, se le abre EL SUYO: es una llegada', async () => {
    servidor.activa = GESTORA.membershipId;
    servidor.ultima = GESTORA.membershipId;
    monta();
    expect(await screen.findByRole('heading', { level: 1, name: /como gestor_institucional$/ })).toBeDefined();

    const perdido = vigilar(PERDIDO);
    entraOtraPersona(RODRIGO, DE_RODRIGO.membershipId);
    await volverALaPestana();

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Trabajando en Agrícola Las Vegas Ltda. como representante_empresarial',
      }),
    ).toBeDefined();
    perdido.parar();
    expect(await esLaPestanaDe(RODRIGO)).toBeDefined();
    // La que el servidor marca para ÉL; ninguna de María.
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${DE_RODRIGO.membershipId}`]);
    expect(perdido.veces()).toBe(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  /*
   * El candado de la auto-activación también es de quien llegó. Aquí María
   * llegó SIN contexto y la aplicación le abrió el último: el candado quedó
   * cerrado. Si no se repone para la persona que entra después, a ésta no se
   * le abre nada, y a la del caso de arriba —donde María llegó CON contexto y
   * el candado seguía abierto— sí: lo mismo visto desde fuera, dos resultados.
   */
  it('también si a la anterior ya se le había abierto el último: el intento de una no gasta el de la otra', async () => {
    servidor.ultima = GESTORA.membershipId;
    monta();
    expect(await screen.findByRole('heading', { level: 1, name: /como gestor_institucional$/ })).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${GESTORA.membershipId}`]);

    entraOtraPersona(RODRIGO, DE_RODRIGO.membershipId);
    servidor.retener = (p) => p.startsWith(ACTIVAR);
    await volverALaPestana();

    // Mientras se le abre, se le dice eso —y no «elige»—: que el intento de
    // María hubiera TERMINADO tampoco cuenta para él.
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    await asentar();
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toBe(`${ABRIENDO}…`);
    expect(screen.queryByText(ELIGE), 'pide elegir a mano mientras la aplicación elige sola').toBeNull();

    await soltar(ACTIVAR);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Trabajando en Agrícola Las Vegas Ltda. como representante_empresarial',
      }),
    ).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([
      `${ACTIVAR} ${GESTORA.membershipId}`,
      `${ACTIVAR} ${DE_RODRIGO.membershipId}`,
    ]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('el aviso de la llegada de una no se le enseña a la otra: «no pudimos abrir tu último contexto» era de María', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.falloAlActivar = { status: 503 };
    monta();
    expect((await screen.findByRole('alert')).textContent).toContain('No pudimos abrir tu último contexto');

    // María no elige nada. Entra Rodrigo, que nunca activó un contexto.
    servidor.falloAlActivar = null;
    entraOtraPersona(RODRIGO, null);
    await volverALaPestana();
    expect(await esLaPestanaDe(RODRIGO)).toBeDefined();
    await asentar();

    expect(
      screen.queryByRole('alert'),
      'a quien acaba de entrar se le enseñó el aviso de un intento que no fue suyo',
    ).toBeNull();
    expect(screen.getByText(ELIGE)).toBeDefined();
    // El único intento fue el de María.
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${GESTORA.membershipId}`]);
  });

  /*
   * Y lo que YA volaba para la anterior. La lista de contextos de María se
   * pidió con su sesión y llega cuando la pestaña ya es de Rodrigo. Lo que esa
   * lista diga —o que falle— no es de él: ni se activa la membresía que marca
   * (el servidor la rechazaría, y se le diría «tu último contexto ya no está
   * disponible»), ni se le avisa de su fallo.
   */
  it.each([
    { como: 'llega bien, con la de María marcada', fallo: null },
    { como: 'llega con un fallo', fallo: { status: 503 } },
  ])('la lista que se pidió para la anterior $como: a la que entró ni se le activa nada ni se le avisa', async ({ fallo }) => {
    servidor.ultima = GESTORA.membershipId;
    servidor.falloAlListar = fallo;
    servidor.retener = (p) => p === 'GET /contexts';
    monta();
    // La auto-activación de María preguntó por sus contextos, y ahí se queda.
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    servidor.falloAlListar = null;

    entraOtraPersona(RODRIGO, null);
    await volverALaPestana();
    expect(await esLaPestanaDe(RODRIGO)).toBeDefined();

    await soltar('GET /contexts');
    await asentar();

    expect(
      pedidasDe(ACTIVAR),
      'se mandó a activar, con la sesión de otra persona, la membresía que marcaba una lista vieja',
    ).toEqual([]);
    expect(screen.queryByRole('alert'), 'se le avisó de algo que le pasó a la sesión anterior').toBeNull();
    expect(screen.getByText(ELIGE)).toBeDefined();
  });

  it('y esa lista vieja tampoco corta el «Abriendo…» de la que entró, que sigue abriendo el suyo', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.retener = (p) => p === 'GET /contexts';
    monta();
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));

    entraOtraPersona(RODRIGO, DE_RODRIGO.membershipId);
    await volverALaPestana();
    // Dos listas en el aire: la de María y la de Rodrigo.
    await waitFor(() => expect(servidor.retenidas).toHaveLength(2));

    // Llega la de María. La de Rodrigo sigue volando: se le está abriendo el suyo.
    await soltar('GET /contexts');
    await asentar();
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toBe(`${ABRIENDO}…`);
    expect(screen.queryByText(ELIGE), 'pide elegir a mano mientras la aplicación elige sola').toBeNull();
    expect(pedidasDe(ACTIVAR)).toEqual([]);

    await soltar('GET /contexts');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Trabajando en Agrícola Las Vegas Ltda. como representante_empresarial',
      }),
    ).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${DE_RODRIGO.membershipId}`]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

/*
 * H3 del CONTRA de #337 (venía de antes de #337). La auto-activación pregunta
 * por los contextos y, cuando llega la lista, activa la marcada. Entre la
 * pregunta y la respuesta la persona puede elegir OTRO a mano —el chip de la
 * barra está ahí y sus opciones no se deshabilitan por esa lectura—: al llegar
 * la lista se encolaba la activación del «último» detrás de la suya, y
 * terminaba en un contexto que no era el que acababa de elegir.
 */
describe('#337 · si la persona elige a mano mientras se abre el último, manda lo que eligió', () => {
  it('por el selector de la barra, con la lista de la auto-activación en el aire: sólo se activa lo que eligió', async () => {
    servidor.ultima = GESTORA.membershipId;
    // Sólo se retiene la PRIMERA lista, la de la auto-activación; la que pide
    // el selector al abrirse pasa.
    let retenida = false;
    servidor.retener = (p) => {
      if (p !== 'GET /contexts' || retenida) return false;
      retenida = true;
      return true;
    };
    monta();
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));
    expect(within(screen.getByRole('main')).getByRole('status').textContent).toBe(`${ABRIENDO}…`);

    // Mientras tanto, la persona abre el selector y elige la OTRA.
    fireEvent.click(chipSinContexto());
    const dialogo = await waitFor(() => {
      const d = document.querySelector('dialog');
      expect(d?.open).toBe(true);
      return d as HTMLDialogElement;
    });
    fireEvent.click(
      await within(dialogo).findByRole('button', {
        name: 'Universidad Adventista de Chile, Representante empresarial · Universidad',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: /como representante_empresarial$/ })).toBeDefined();

    // Y AHORA llega la lista que se pidió antes, con la gestora marcada.
    await soltar('GET /contexts');
    await asentar();

    expect(
      pedidasDe(ACTIVAR),
      'tras elegir a mano, la auto-activación activó además el «último» y la sacó de lo que eligió',
    ).toEqual([`${ACTIVAR} ${REPRESENTANTE.membershipId}`]);
    expect(servidor.activa).toBe(REPRESENTANTE.membershipId);
    expect(chipConContexto().textContent).toContain(ETIQUETA.representante_empresarial);
    expect(screen.queryByRole('alert'), 'avisó de un último contexto que nadie quiso abrir').toBeNull();
  });

  it('y si su activación TODAVÍA vuela cuando llega la lista (la sesión sigue sin contexto), tampoco se encola la otra', async () => {
    servidor.ultima = GESTORA.membershipId;
    servidor.retener = (p) => p === 'GET /contexts' || p.startsWith(ACTIVAR);
    montaConSonda();
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'elegir representante a mano' }));
    // La lista de la auto-activación y la activación a mano, las dos en el aire.
    await waitFor(() => expect(servidor.retenidas).toHaveLength(2));

    await soltar('GET /contexts');
    await asentar();
    // Lo que se pida a partir de aquí pasa: si se encoló otra activación, saldrá.
    servidor.retener = null;
    await soltar(ACTIVAR);
    await asentar();
    await asentar();

    expect(
      pedidasDe(ACTIVAR),
      'la activación del «último» se encoló detrás de la que eligió la persona y ganó',
    ).toEqual([`${ACTIVAR} ${REPRESENTANTE.membershipId}`]);
    expect(servidor.activa).toBe(REPRESENTANTE.membershipId);
    expect(await screen.findByRole('heading', { level: 1, name: /como representante_empresarial$/ })).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  /*
   * El tercer camino: el contexto no lo elige ESTA pestaña sino otra del mismo
   * navegador —comparten cookie—, y aquí llega por una LECTURA de la sesión, no
   * por una escritura. Nadie pidió nada en esta pestaña, así que la cuenta de
   * escrituras no se mueve: lo que lo para es mirar la sesión al día.
   */
  it('y si el contexto llega por OTRA pestaña mientras la lista vuela, tampoco se pisa', async () => {
    servidor.ultima = GESTORA.membershipId;
    let retenida = false;
    servidor.retener = (p) => {
      if (p !== 'GET /contexts' || retenida) return false;
      retenida = true;
      return true;
    };
    monta();
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));

    // En otra pestaña la persona activa la representante: el servidor ya está ahí.
    servidor.activa = REPRESENTANTE.membershipId;
    servidor.ultima = REPRESENTANTE.membershipId;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await screen.findByRole('heading', { level: 1, name: /como representante_empresarial$/ })).toBeDefined();

    // Llega la lista vieja, la que se pidió antes, con la gestora marcada.
    await soltar('GET /contexts');
    await asentar();

    expect(
      pedidasDe(ACTIVAR),
      'esta pestaña activó el «último» de una lista vieja encima del contexto que ya tenía la sesión',
    ).toEqual([]);
    expect(servidor.activa).toBe(REPRESENTANTE.membershipId);
    expect(chipConContexto().textContent).toContain(ETIQUETA.representante_empresarial);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

/*
 * N6 del CONTRA de #337. Las tres pruebas de arriba miran lo que pasa MIENTRAS
 * la lista de la auto-activación vuela. Lo que la persona intentó ANTES de que
 * el efecto arrancara no lo veía nadie: el efecto comparaba las escrituras
 * pedidas con las que había al preguntar por los contextos, y un intento
 * anterior ya estaba dentro de esa línea base. Si además había fallado —la
 * sesión seguía sin contexto—, el efecto abría «el último» después.
 *
 * REGLA: cualquier intento de elegir a mano, salga bien o mal, cancela la
 * auto-activación de esa llegada.
 */
describe('#337 · un intento de elegir a mano, aunque falle, cancela la auto-activación de esa llegada', () => {
  const sonda = () => screen.getByRole('button', { name: 'elegir representante a mano' });

  it('con otra lectura de la sesión en el aire: eligió, falló, y al llegar la sesión NO se abre «el último» por ella', async () => {
    servidor.ultima = GESTORA.membershipId;
    // La SEGUNDA lectura de la sesión se queda en el aire: mientras vuela, el
    // efecto de la auto-activación no arranca.
    servidor.retener = (p) => p === 'GET /session' && pedidasDe('GET /session').length === 2;
    const abriendo = vigilar(ABRIENDO);
    montaConSonda();
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(servidor.retenidas).toHaveLength(1));

    // Elige a mano la representante, y el servidor falla.
    servidor.falloAlActivar = { status: 503 };
    fireEvent.click(sonda());
    await waitFor(() => expect(pedidasDe(ACTIVAR)).toEqual([`${ACTIVAR} ${REPRESENTANTE.membershipId}`]));
    await asentar();
    // Desde aquí activar funciona: si la aplicación abre el último, se verá.
    servidor.falloAlActivar = null;

    // La lectura retenida se cruzó con su intento, así que no se cree y se
    // vuelve a preguntar: la sesión llega con la TERCERA.
    await soltar('GET /session');
    await waitFor(() => expect(pedidasDe('GET /session')).toHaveLength(3));
    await asentar();
    await asentar();
    abriendo.parar();

    expect(
      pedidasDe(ACTIVAR),
      'intentó elegir a mano, falló, y la aplicación abrió «el último» por ella',
    ).toEqual([`${ACTIVAR} ${REPRESENTANTE.membershipId}`]);
    expect(servidor.activa).toBeNull();
    // El servidor SÍ ofrecía un último contexto disponible, y no era el que ella pidió.
    const sesion = servidor.sesion() as { lastMembershipId: string | null; lastMembershipAvailable: boolean };
    expect(sesion.lastMembershipId).toBe(GESTORA.membershipId);
    expect(sesion.lastMembershipAvailable).toBe(true);
    expect(pedidasDe('GET /contexts'), 'ni siquiera tenía que preguntar por los contextos').toEqual([]);
    expect(abriendo.veces(), 'dijo «Abriendo tu último contexto…» a quien estaba eligiendo a mano').toBe(0);
    expect(screen.getByText(ELIGE)).toBeDefined();
    expect(chipSinContexto()).toBeDefined();
  });

  /*
   * El mismo defecto por el camino que una persona sí recorre. En `/contexto`
   * el proveedor no abre nada —decide la pantalla— y el candado seguía abierto.
   * Elige ahí, falla, y se va a otra pantalla: era entonces cuando la
   * aplicación le abría «el último».
   */
  it('eligió en /contexto y falló; al pasar a otra pantalla la aplicación tampoco elige por ella', async () => {
    ruta.actual = '/contexto';
    servidor.ultima = GESTORA.membershipId;
    const { rerender } = montaConSonda();
    await waitFor(() => expect(pedidasDe('GET /session')).toHaveLength(1));
    await asentar();

    servidor.falloAlActivar = { status: 503 };
    fireEvent.click(sonda());
    await waitFor(() => expect(pedidasDe(ACTIVAR)).toHaveLength(1));
    await asentar();
    servidor.falloAlActivar = null;

    const abriendo = vigilar(ABRIENDO);
    ruta.actual = '/mi-trabajo';
    rerender(conSonda());
    await waitFor(() => expect(pedidasDe('GET /session')).toHaveLength(2));
    await asentar();
    await asentar();
    abriendo.parar();

    expect(
      pedidasDe(ACTIVAR),
      'tras fallar su elección en /contexto, la aplicación abrió «el último» al cambiar de pantalla',
    ).toEqual([`${ACTIVAR} ${REPRESENTANTE.membershipId}`]);
    expect(servidor.activa).toBeNull();
    expect(abriendo.veces(), 'dijo «Abriendo tu último contexto…» a quien ya había intentado elegir').toBe(0);
    expect(screen.getByText(ELIGE)).toBeDefined();
    expect(chipSinContexto()).toBeDefined();
  });

  it('y el intento de una persona no cancela la llegada de la que entra después: a ésa sí se le abre el suyo', async () => {
    // María nunca activó nada: no hay último que abrirle, y elige a mano.
    montaConSonda();
    expect(await screen.findByText(ELIGE)).toBeDefined();
    fireEvent.click(sonda());
    expect(await screen.findByRole('heading', { level: 1, name: /como representante_empresarial$/ })).toBeDefined();

    // En otra pestaña cierran la sesión y entra Rodrigo, con su último disponible.
    servidor.persona = RODRIGO;
    servidor.activa = null;
    servidor.ultima = DE_RODRIGO.membershipId;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Trabajando en Agrícola Las Vegas Ltda. como representante_empresarial',
      }),
    ).toBeDefined();
    expect(pedidasDe(ACTIVAR)).toEqual([
      `${ACTIVAR} ${REPRESENTANTE.membershipId}`,
      `${ACTIVAR} ${DE_RODRIGO.membershipId}`,
    ]);
  });
});

/*
 * H4 del CONTRA de #337 (sospecha, medida aquí). `/auth/callback` —el retorno
 * del acceso— lee la sesión y, si llega sin contexto, manda a
 * `/contexto?next=…`, que es donde la persona elige. Pero la auto-activación
 * sólo se excluía en `/contexto`: en `/auth/callback` el proveedor veía una
 * sesión sin contexto y abría el último por su cuenta MIENTRAS la pantalla
 * navegaba al selector. Resultado: el selector delante y un contexto abierto
 * por detrás, dos dueños para la misma decisión.
 *
 * Se monta la página de verdad con el proveedor de verdad. Los e2e no pasan
 * por aquí: acuñan la sesión y abren la pantalla directamente.
 */
describe('#337 · al volver del acceso por /auth/callback decide la pantalla, no el proveedor', () => {
  const llega = () =>
    render(
      <SessionProvider>
        <CallbackPage />
      </SessionProvider>,
    );

  it('sin contexto y con un último disponible: manda a /contexto y NO se abre nada por detrás', async () => {
    ruta.actual = '/auth/callback';
    ruta.parametros = 'status=ok';
    servidor.ultima = GESTORA.membershipId;
    llega();

    // La pantalla hace su trabajo: entrega la decisión a /contexto.
    await waitFor(() => expect(ruta.reemplazos).toEqual(['/contexto?next=%2Fmi-trabajo']));
    await asentar();

    // El servidor SÍ ofrecía un último contexto disponible: era lo que tentaba.
    const sesion = servidor.sesion() as { lastMembershipId: string | null; lastMembershipAvailable: boolean };
    expect(sesion.lastMembershipId).toBe(GESTORA.membershipId);
    expect(sesion.lastMembershipAvailable).toBe(true);

    expect(
      pedidasDe(ACTIVAR),
      'el proveedor abrió el último contexto mientras la pantalla mandaba a elegirlo',
    ).toEqual([]);
    expect(pedidasDe('GET /contexts'), 'ni siquiera tenía que preguntar por los contextos').toEqual([]);
    expect(servidor.activa).toBeNull();
  });

  it('conserva el destino que traía, y con contexto ya activo va directo a él sin pasar por /contexto', async () => {
    ruta.actual = '/auth/callback';
    ruta.parametros = 'status=ok&next=%2Fneeds';
    servidor.activa = GESTORA.membershipId;
    servidor.ultima = GESTORA.membershipId;
    llega();

    await waitFor(() => expect(ruta.reemplazos).toEqual(['/needs']));
    await asentar();
    expect(pedidasDe(ACTIVAR)).toEqual([]);
  });
});

describe('#337 · en la pantalla que elige contexto la aplicación sigue sin elegir', () => {
  it('en /contexto no abre el último ni avisa: ahí quien pregunta es la pantalla', async () => {
    ruta.actual = '/contexto';
    servidor.ultima = GESTORA.membershipId;
    monta();

    await waitFor(() => expect(pedidasDe('GET /session')).toHaveLength(1));
    await asentar();
    expect(pedidasDe(ACTIVAR)).toEqual([]);
    expect(screen.queryByText(new RegExp(ABRIENDO))).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
