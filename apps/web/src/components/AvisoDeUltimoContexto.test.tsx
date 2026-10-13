/**
 * #337 — el aviso de que el último contexto no se abrió, visto desde la cáscara.
 *
 * Se monta `Shell` con barra y navegación sustituidas —aquí no se prueban—
 * para medir lo que la persona tiene delante: qué pasó y qué hacer, anunciado
 * como alerta, operable sólo con teclado, y sin un código ni un identificador.
 *
 * CUÁNDO sale el aviso —qué dice el servidor y qué hace la aplicación con
 * ello— se prueba con el proveedor de sesión de verdad en
 * `__tests__/ultimo-contexto.test.tsx`. Aquí la sesión está fijada: lo que se
 * mide es el componente.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { Shell } from './Shell';
import { TEXTOS } from './AvisoDeUltimoContexto';

expect.extend(toHaveNoViolations);

const { sesion } = vi.hoisted(() => ({
  sesion: {
    motivo: null as 'ya-no-disponible' | 'no-se-pudo-abrir' | 'contexto-perdido' | null,
    disponibles: 2 as number | undefined,
    eligiendo: false,
    /** ¿Administra la plataforma? Lo dice el servidor en la sesión, no un rol. */
    plataforma: false,
  },
}));

vi.mock('./TopBar', () => ({ TopBar: () => <header>barra</header> }));
vi.mock('./SideNav', () => ({
  SideNav: ({ placement }: { placement?: string }) => (
    <nav aria-label={placement === 'bottom' ? 'inferior' : 'principal'}>nav</nav>
  ),
}));
// El selector de verdad se prueba en `ContextSwitcher.test.tsx`; aquí basta
// saber que se abrió, y poder cerrarlo.
vi.mock('./ContextSwitcher', () => ({
  ContextSwitcher: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="Cambiar contexto">
      <button type="button" onClick={onClose}>
        cerrar selector
      </button>
    </div>
  ),
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({
    session: {
      identityId: 'id-maria',
      displayName: 'María Fuentes',
      platformAdmin: sesion.plataforma,
      activeContext: null,
      ...(sesion.disponibles === undefined ? {} : { availableContexts: sesion.disponibles }),
    },
    loading: false,
    eligiendoContexto: sesion.eligiendo,
    ultimoContextoSinAbrir: sesion.motivo,
  }),
}));

const pintar = () =>
  render(
    <Shell>
      <h1>Necesidades</h1>
      <p>Elige un contexto con el botón «Elegir contexto» de la barra superior.</p>
    </Shell>,
  );

/** Llega tabulando, no con `.focus()`: es lo que hace quien no usa ratón. */
async function tabularHasta(usuario: ReturnType<typeof userEvent.setup>, destino: HTMLElement) {
  for (let i = 0; i < 8 && document.activeElement !== destino; i++) await usuario.tab();
  expect(document.activeElement, 'no se llega tabulando').toBe(destino);
}

describe('AvisoDeUltimoContexto (#337)', () => {
  beforeEach(() => {
    sesion.motivo = null;
    sesion.disponibles = 2;
    sesion.eligiendo = false;
    sesion.plataforma = false;
  });

  it('si el último contexto se abrió, o no había ninguno, no hay aviso', () => {
    pintar();
    expect(screen.queryByRole('alert')).toBeNull();
    // Y la pantalla sigue ahí: el aviso no sustituye al contenido.
    expect(screen.getByRole('heading', { level: 1, name: 'Necesidades' })).toBeDefined();
  });

  it('ya no disponible, con otros contextos: dice qué pasó, qué hacer, y ofrece elegir', () => {
    sesion.motivo = 'ya-no-disponible';
    pintar();

    const alerta = screen.getByRole('alert');
    expect(within(alerta).getByText('Tu último contexto ya no está disponible')).toBeDefined();
    // Qué pasó.
    expect(alerta.textContent).toContain('ya no está vigente');
    expect(alerta.textContent).toContain('no abrimos ningún contexto por ti');
    // Qué hacer.
    expect(alerta.textContent).toContain('Elige con cuál quieres trabajar ahora');
    expect(within(alerta).getByRole('button', { name: 'Elegir contexto' })).toBeDefined();
    // El contenido de la pantalla NO se tapa.
    expect(screen.getByRole('heading', { level: 1, name: 'Necesidades' })).toBeDefined();
  });

  it('ya no disponible y sin ningún otro: no manda a elegir, dice a quién pedir acceso', () => {
    sesion.motivo = 'ya-no-disponible';
    sesion.disponibles = 0;
    pintar();

    const alerta = screen.getByRole('alert');
    expect(alerta.textContent).toContain('no tienes otra activa');
    expect(alerta.textContent).toContain('Pide a quien administra la plataforma');
    expect(alerta.textContent).not.toContain('Elige con cuál');
    expect(within(alerta).queryByRole('button', { name: 'Elegir contexto' })).toBeNull();
  });

  /*
   * H8 del CONTRA de #337. Quien administra la plataforma no necesita contexto
   * para sus pantallas, así que puede no tener ninguna membresía activa. A ella
   * se le decía «Pide a quien administra la plataforma que te dé acceso», que es
   * mandarla a pedírselo a sí misma, y como alerta, en cada carga.
   */
  describe('a quien administra la plataforma y no tiene ninguna membresía activa', () => {
    it.each(['ya-no-disponible', 'contexto-perdido', 'no-se-pudo-abrir'] as const)(
      '%s: no se le manda a pedirse acceso a sí misma; se le dice qué puede hacer y adónde ir',
      (motivo) => {
        sesion.motivo = motivo;
        sesion.disponibles = 0;
        sesion.plataforma = true;
        pintar();

        // No es una alerta: no hay nada roto que tenga que arreglar ya.
        expect(screen.queryByRole('alert'), 'interrumpe como alerta a quien no necesita contexto').toBeNull();
        const aviso = screen.getByRole('status');
        expect(aviso.textContent).not.toContain('Pide a quien administra la plataforma');
        expect(aviso.textContent).not.toContain('avisa a quien administra la plataforma');
        expect(aviso.textContent).not.toContain('Elige con cuál');
        // Qué puede seguir haciendo, y qué hace falta para lo otro.
        expect(aviso.textContent).toContain('Las pantallas de Administración no necesitan contexto');
        expect(aviso.textContent).toContain('hace falta una membresía en ella');
        // Adónde: un ENLACE de verdad, no un botón que navega.
        const enlace = within(aviso).getByRole('link', { name: 'Ir al directorio de personas' });
        expect(enlace.getAttribute('href')).toBe('/admin/users');
        expect(within(aviso).queryByRole('button', { name: 'Elegir contexto' })).toBeNull();
      },
    );

    it('si SÍ tiene otras membresías activas es como cualquiera: elige', () => {
      sesion.motivo = 'ya-no-disponible';
      sesion.disponibles = 1;
      sesion.plataforma = true;
      pintar();

      const alerta = screen.getByRole('alert');
      expect(alerta.textContent).toContain('Elige con cuál quieres trabajar ahora');
      expect(within(alerta).getByRole('button', { name: 'Elegir contexto' })).toBeDefined();
      expect(within(alerta).queryByRole('link')).toBeNull();
    });

    it('quien NO administra y no tiene ninguna sigue leyendo a quién pedir acceso', () => {
      sesion.motivo = 'ya-no-disponible';
      sesion.disponibles = 0;
      pintar();

      const alerta = screen.getByRole('alert');
      expect(alerta.textContent).toContain('Pide a quien administra la plataforma');
      expect(within(alerta).queryByRole('link')).toBeNull();
    });

    it('se llega al enlace con teclado, se puede cerrar, y axe no encuentra nada', async () => {
      sesion.motivo = 'ya-no-disponible';
      sesion.disponibles = 0;
      sesion.plataforma = true;
      const { container } = pintar();
      const usuario = userEvent.setup();
      const aviso = screen.getByRole('status');
      expect(await axe(container)).toHaveNoViolations();

      await tabularHasta(usuario, within(aviso).getByRole('link', { name: 'Ir al directorio de personas' }));
      const cerrar = within(aviso).getByRole('button', { name: /cerrar/i });
      await tabularHasta(usuario, cerrar);
      await usuario.keyboard('{Enter}');
      expect(screen.queryByRole('status')).toBeNull();
      expect(document.activeElement).not.toBe(document.body);
    });
  });

  it('no se pudo abrir: lo dice como fallo de la aplicación, no como algo que hizo la persona', () => {
    sesion.motivo = 'no-se-pudo-abrir';
    pintar();

    const alerta = screen.getByRole('alert');
    expect(within(alerta).getByText('No pudimos abrir tu último contexto')).toBeDefined();
    expect(alerta.textContent).toContain('Algo falló al abrirlo');
    expect(alerta.textContent).toContain('si se repite, recarga la página');
    expect(within(alerta).getByRole('button', { name: 'Elegir contexto' })).toBeDefined();
  });

  /*
   * CONTRA de #337: el aviso va ANTES del `<h1>` de la página, así que con su
   * título como `<h2>` quien navega por encabezados encontraba un apartado por
   * delante del título de la pantalla, colgando de nada. `axe` no lo marca
   * —sólo mira que no se salte un nivel al bajar—, por eso se afirma aquí la
   * estructura: el primer encabezado de la pantalla es su `h1`, y no hay otro.
   */
  it.each([
    { caso: 'con otros contextos', disponibles: 2, plataforma: false, papel: 'alert' },
    { caso: 'sin ninguno', disponibles: 0, plataforma: false, papel: 'alert' },
    { caso: 'sin ninguno y administrando la plataforma', disponibles: 0, plataforma: true, papel: 'status' },
  ] as const)(
    'el título del aviso no es un encabezado ($caso): nada se adelanta al h1 de la página',
    async ({ disponibles, plataforma, papel }) => {
      sesion.motivo = 'ya-no-disponible';
      sesion.disponibles = disponibles;
      sesion.plataforma = plataforma;
      const { container } = pintar();

      const encabezados = within(screen.getByRole('main')).getAllByRole('heading');
      expect(
        encabezados.map((h) => `${h.tagName} · ${h.textContent}`),
        'hay un encabezado por delante del h1 de la página',
      ).toEqual(['H1 · Necesidades']);
      // El título sigue ahí, dentro del aviso, y se anuncia con él.
      expect(within(screen.getByRole(papel)).getByText('Tu último contexto ya no está disponible')).toBeDefined();
      expect(await axe(container)).toHaveNoViolations();
    },
  );

  it('contexto perdido a mitad de sesión: dice lo que le pasó a ESTA pantalla, no «tu último contexto»', () => {
    // H2 del CONTRA de #337: el último que recuerda el servidor puede ser otro
    // y estar disponible; hablar de él aquí sería decir algo que no es verdad.
    sesion.motivo = 'contexto-perdido';
    pintar();

    const alerta = screen.getByRole('alert');
    expect(alerta.textContent).toContain('El contexto en el que estabas ya no está disponible');
    expect(alerta.textContent).toContain('dejó de estar vigente');
    expect(alerta.textContent).toContain('no abrimos otro por ti');
    expect(alerta.textContent).toContain('Elige con cuál quieres seguir');
    expect(alerta.textContent).not.toContain('último contexto');
    expect(within(alerta).getByRole('button', { name: 'Elegir contexto' })).toBeDefined();
  });

  it('si el servidor no dijo cuántos contextos hay, no se afirma que no quede ninguno', () => {
    sesion.motivo = 'ya-no-disponible';
    sesion.disponibles = undefined;
    pintar();

    const alerta = screen.getByRole('alert');
    expect(alerta.textContent).toContain('Elige con cuál quieres trabajar ahora');
    expect(alerta.textContent).not.toContain('no tienes otra activa');
  });

  it.each(Object.entries(TEXTOS))('%s: ningún texto lleva códigos ni identificadores', (_motivo, texto) => {
    for (const frase of [texto.titulo, texto.conOtros, texto.sinOtros, texto.sinOtrosEnPlataforma]) {
      expect(frase).not.toMatch(/VT_|membership|lastUsed|uuid|\b[0-9a-f]{8}-[0-9a-f]{4}\b/i);
      // Cada frase termina: no es un rótulo suelto.
      expect(frase.trim().length).toBeGreaterThan(20);
    }
  });

  it('«Elegir contexto» abre el selector, sólo con teclado', async () => {
    sesion.motivo = 'ya-no-disponible';
    pintar();
    const usuario = userEvent.setup();
    const elegir = within(screen.getByRole('alert')).getByRole('button', { name: 'Elegir contexto' });

    expect(screen.queryByRole('dialog')).toBeNull();
    // Salto al contenido, <main> y el botón.
    await tabularHasta(usuario, elegir);
    await usuario.keyboard('{Enter}');

    expect(screen.getByRole('dialog', { name: 'Cambiar contexto' })).toBeDefined();
  });

  it('se cierra con teclado y el foco no cae a <body>', async () => {
    sesion.motivo = 'ya-no-disponible';
    pintar();
    const usuario = userEvent.setup();
    const cerrar = within(screen.getByRole('alert')).getByRole('button', { name: /cerrar/i });

    await tabularHasta(usuario, cerrar);
    await usuario.keyboard('{Enter}');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    // La pantalla sigue pidiendo lo mismo: cerrar el aviso no elige por nadie.
    expect(screen.getByText(/Elige un contexto con el botón/)).toBeDefined();
  });

  it('si se cerró y el motivo cambia, vuelve a salir: es otro aviso', async () => {
    sesion.motivo = 'no-se-pudo-abrir';
    const { rerender } = pintar();
    const usuario = userEvent.setup();
    await usuario.click(within(screen.getByRole('alert')).getByRole('button', { name: /cerrar/i }));
    expect(screen.queryByRole('alert')).toBeNull();

    sesion.motivo = 'ya-no-disponible';
    rerender(
      <Shell>
        <h1>Necesidades</h1>
      </Shell>,
    );
    expect(screen.getByRole('alert').textContent).toContain('Tu último contexto ya no está disponible');
  });

  it.each([
    ['ya-no-disponible', 2],
    ['ya-no-disponible', 0],
    ['no-se-pudo-abrir', 2],
  ] as const)('axe sin violaciones con el aviso a la vista (%s, %i contextos)', async (motivo, disponibles) => {
    sesion.motivo = motivo;
    sesion.disponibles = disponibles;
    const { container } = pintar();
    expect(screen.getByRole('alert')).toBeDefined();
    expect(await axe(container)).toHaveNoViolations();
  });
});
