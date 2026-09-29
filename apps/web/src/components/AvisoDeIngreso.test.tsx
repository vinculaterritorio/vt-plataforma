/**
 * #253 — el aviso del ingreso, visto desde la cáscara.
 *
 * Se monta `Shell` (con barra y navegación sustituidas: aquí no se prueban) para
 * medir lo que la persona ve de verdad tras el redirect del callback con
 * `?aviso=VT_INVITATION_NOT_APPLIED`: qué pasó y qué hacer, anunciado como
 * alerta, operable por teclado, y sin reflejar nada que no esté en la lista.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { Shell } from './Shell';

expect.extend(toHaveNoViolations);

vi.mock('./TopBar', () => ({ TopBar: () => <header>barra</header> }));
vi.mock('./SideNav', () => ({
  SideNav: ({ placement }: { placement?: string }) => (
    <nav aria-label={placement === 'bottom' ? 'inferior' : 'principal'}>nav</nav>
  ),
}));
vi.mock('./ContextSwitcher', () => ({ ContextSwitcher: () => null }));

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
});
