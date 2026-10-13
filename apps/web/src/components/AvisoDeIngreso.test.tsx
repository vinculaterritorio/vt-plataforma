/**
 * #253 — el aviso del ingreso, visto desde la cáscara.
 *
 * Se monta `Shell` (con barra y navegación sustituidas: aquí no se prueban) para
 * medir lo que la persona ve de verdad tras el redirect del callback con
 * `?aviso=VT_INVITATION_NOT_APPLIED`: qué pasó y qué hacer, anunciado como
 * alerta, operable por teclado, y sin reflejar nada que no esté en la lista.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { Shell } from './Shell';
import { AVISOS } from './AvisoDeIngreso';

expect.extend(toHaveNoViolations);

vi.mock('./TopBar', () => ({ TopBar: () => <header>barra</header> }));
vi.mock('./SideNav', () => ({
  SideNav: ({ placement }: { placement?: string }) => (
    <nav aria-label={placement === 'bottom' ? 'inferior' : 'principal'}>nav</nav>
  ),
}));
vi.mock('./ContextSwitcher', () => ({ ContextSwitcher: () => null }));
// Desde #321 el Shell lee la clave del contexto activo (revalida el contenido
// al cambiarlo). El aviso queda FUERA de esa clave; aquí basta una sesión fija.
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: { activeContext: { membershipId: 'm-1' } }, loading: false }),
}));

const ir = (ruta: string) => window.history.replaceState(null, '', ruta);

const pintar = () =>
  render(
    <Shell>
      <h1>Mi trabajo</h1>
    </Shell>,
  );

describe('AvisoDeIngreso (#253)', () => {
  beforeEach(() => ir('/mi-trabajo'));

  it('con aviso=VT_INVITATION_NOT_APPLIED dice qué pasó y qué hacer, como alerta', async () => {
    ir('/mi-trabajo?aviso=VT_INVITATION_NOT_APPLIED');
    pintar();

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('No pudimos agregar tu membresía de la invitación');
    expect(alerta.textContent).toContain('vuelve a entrar');
    expect(alerta.textContent).toContain('avisa a quien te invitó');
    // Nunca el código crudo (CLAUDE.md: nada de códigos sin traducir).
    expect(alerta.textContent).not.toContain('VT_INVITATION_NOT_APPLIED');
  });

  it('quita el parámetro de la URL y conserva los demás', async () => {
    ir('/needs?status=draft&aviso=VT_INVITATION_NOT_APPLIED#x');
    pintar();
    await screen.findByRole('alert');
    expect(window.location.pathname).toBe('/needs');
    expect(window.location.search).toBe('?status=draft');
    expect(window.location.hash).toBe('#x');
  });

  it('un código que no está en la lista no pinta nada ni se refleja', () => {
    ir('/mi-trabajo?aviso=%3Cb%3Ehola%3C%2Fb%3E');
    pintar();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body.textContent).not.toContain('hola');
    expect(window.location.search).toBe('');
  });

  it('sin aviso, no hay alerta', () => {
    pintar();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('se cierra con teclado', async () => {
    ir('/mi-trabajo?aviso=VT_INVITATION_NOT_APPLIED');
    pintar();
    await screen.findByRole('alert');
    const usuario = userEvent.setup();
    const cerrar = screen.getByRole('button', { name: /cerrar/i });
    // Se llega tabulando, no con .focus(): salto, <main> y el botón.
    for (let i = 0; i < 5 && document.activeElement !== cerrar; i++) await usuario.tab();
    expect(document.activeElement).toBe(cerrar);
    await usuario.keyboard('{Enter}');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('axe sin violaciones con el aviso a la vista', async () => {
    ir('/mi-trabajo?aviso=VT_INVITATION_NOT_APPLIED');
    const { container } = pintar();
    await screen.findByRole('alert');
    expect(await axe(container)).toHaveNoViolations();
  });

  /*
   * N5 del CONTRA de #337. El aviso va ANTES del contenido de la página, y con
   * `headingLevel={2}` ponía un <h2> por delante del <h1>: el primer encabezado
   * de <main> era el del aviso, y quien recorre la página por encabezados
   * llegaba al aviso antes que al título de lo que estaba viendo. Un aviso
   * suelto en la cáscara no es una sección del documento: su título va como
   * párrafo (`headingLevel="none"`), igual que el del último contexto. Que es
   * un aviso lo dice `role="alert"`; que el título es el título, la negrita.
   */
  it.each([
    { caso: 'un aviso', ruta: '/mi-trabajo?aviso=VT_INVITATION_NOT_APPLIED', alertas: 1 },
    {
      caso: 'dos avisos',
      ruta: '/mi-trabajo?aviso=VT_PLATFORM_GRANT_NOT_APPLIED&aviso=VT_INVITATION_NOT_APPLIED',
      alertas: 2,
    },
  ])('con $caso, el primer encabezado de <main> es el h1 de la página y el aviso no añade ninguno', async ({ ruta, alertas }) => {
    ir(ruta);
    pintar();
    await screen.findAllByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(alertas);

    const encabezados = within(screen.getByRole('main')).getAllByRole('heading');
    expect(
      encabezados.map((e) => `${e.tagName} · ${e.textContent}`),
      'hay un encabezado por delante del h1 de la página',
    ).toEqual(['H1 · Mi trabajo']);
    // El título no se pierde: sigue siendo lo primero que dice cada aviso.
    for (const alerta of screen.getAllByRole('alert')) {
      expect(within(alerta).queryByRole('heading')).toBeNull();
      expect(alerta.textContent).toMatch(/^No pudimos /);
    }
  });

  it('#267: con aviso=VT_PLATFORM_GRANT_NOT_APPLIED dice qué pasó con el permiso y qué hacer', async () => {
    ir('/mi-trabajo?aviso=VT_PLATFORM_GRANT_NOT_APPLIED');
    pintar();

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'No pudimos activar tu permiso de administración de la plataforma',
    );
    expect(alerta.textContent).toContain('no se aplicó');
    expect(alerta.textContent).toContain('vuelve a entrar');
    expect(alerta.textContent).toContain('avisa a quien te lo otorgó');
    expect(alerta.textContent).not.toContain('VT_PLATFORM_GRANT_NOT_APPLIED');
    // No es una invitación: no se mezclan los dos mensajes.
    expect(alerta.textContent).not.toContain('invitación');
  });

  it.each([
    ['VT_INVITATION_UNCHECKED', 'No pudimos comprobar tus invitaciones'],
    [
      'VT_PLATFORM_GRANT_UNCHECKED',
      'No pudimos comprobar tu permiso de administración de la plataforma',
    ],
  ])(
    'QA #253 H1: con %s dice que no se pudo comprobar, sin afirmar que había algo pendiente',
    async (codigo, titulo) => {
      ir(`/mi-trabajo?aviso=${codigo}`);
      pintar();
      const alerta = await screen.findByRole('alert');
      expect(alerta.textContent).toContain(titulo);
      expect(alerta.textContent).toContain('no pudimos comprobar');
      expect(alerta.textContent).toContain('vuelve a entrar');
      expect(alerta.textContent).toContain('avisa a quien administra la plataforma');
      // La afirmación falsa de H1: «lo que tenías pendiente no se aplicó».
      expect(alerta.textContent).not.toContain('no se aplicó');
      expect(alerta.textContent).not.toContain(codigo);
    },
  );

  it('#267: dos avisos en el mismo ingreso pintan dos alertas, sin repetir', async () => {
    ir(
      '/mi-trabajo?aviso=VT_PLATFORM_GRANT_NOT_APPLIED&aviso=VT_INVITATION_NOT_APPLIED&aviso=VT_INVITATION_NOT_APPLIED',
    );
    pintar();
    await screen.findAllByRole('alert');
    const alertas = screen.getAllByRole('alert');
    expect(alertas).toHaveLength(2);
    expect(alertas[0]!.textContent).toContain('permiso de administración de la plataforma');
    expect(alertas[1]!.textContent).toContain('membresía de la invitación');
    expect(window.location.search).toBe('');
  });

  it('traduce TODOS los avisos que el API puede mandar al entrar', async () => {
    // Leído del API y no escrito a mano: un código nuevo en auth.events.ts sin
    // texto aquí no pintaría nada y el fallo volvería a quedar en silencio.
    // Desde process.cwd() (apps/web), como labels-projects.test.ts.
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const fuente = readFileSync(resolve(process.cwd(), '../api/src/auth/auth.events.ts'), 'utf8');
    const codigos = [...fuente.matchAll(/export const AVISO_[A-Z_]+ = "([A-Z_]+)"/g)].map(
      (m) => m[1]!,
    );
    expect(codigos.length, 'no se leyó ningún aviso: revisa la ruta').toBeGreaterThanOrEqual(4);
    for (const codigo of codigos) expect(Object.keys(AVISOS), codigo).toContain(codigo);
  });

  it('un aviso= vacío también se quita de la URL y no pinta nada', () => {
    ir('/mi-trabajo?status=draft&aviso=');
    pintar();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(window.location.search).toBe('?status=draft');
  });
});
