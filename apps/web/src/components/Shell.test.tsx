/**
 * #271 · `main#contenido` va con tabIndex=0, y a propósito.
 *
 * Es la región que desplaza toda la aplicación (`overflow-y: auto` en
 * Shell.module.css). axe exige que una región desplazable sea alcanzable con
 * teclado (`scrollable-region-focusable`): en una pantalla sin controles, como
 * /indicators, con -1 no habría forma de bajar sin ratón. #271 propuso -1 por
 * costumbre; esta prueba existe para que nadie vuelva a «arreglarlo».
 *
 * jsdom no calcula el desplazamiento, así que axe no puede medir la regla aquí:
 * se fija el contrato (atributo y estilo) y se deja escrito el porqué.
 */
import { describe, it, expect, vi } from 'vitest';
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('./TopBar', () => ({ TopBar: () => <header>barra</header> }));
vi.mock('./SideNav', () => ({ SideNav: () => <nav aria-label="principal">nav</nav> }));
vi.mock('./ContextSwitcher', () => ({ ContextSwitcher: () => null }));

/** La sesión que ve la cáscara; cada prueba pone la suya. */
const sesion = vi.hoisted(() => ({
  actual: { activeContext: { membershipId: 'm-universidad' } } as {
    activeContext: { membershipId: string } | null;
  } | null,
  loading: false,
}));
vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: sesion.actual, loading: sesion.loading, error: null }),
}));

import { Shell } from './Shell';

/**
 * Cambiar de contexto vuelve a montar la pantalla — «tras conmutar contexto, la
 * vista se revalida contra el servidor».
 *
 * #311 dejó de desmontar las pantallas mientras la sesión se recarga, y con eso
 * las listas —que cargan al montarse— siguieron pintando las filas de la
 * organización anterior bajo el nombre de la nueva. Lo midió el e2e del
 * 02-10-2026 (`roles/gestor-institucional`: la Secretaría Técnica veía la
 * necesidad de la universidad). La prueba cuenta montajes, que es lo que
 * dispara la carga de datos de cada pantalla.
 */
describe('Shell · la pantalla es de un contexto', () => {
  function Pantalla({ alMontar }: { alMontar: () => void }) {
    useEffect(() => {
      alMontar();
    }, [alMontar]);
    return <p>pantalla</p>;
  }

  it('si la sesión sólo se recarga (mismo contexto), la pantalla NO se vuelve a montar', () => {
    const alMontar = vi.fn();
    sesion.actual = { activeContext: { membershipId: 'm-universidad' } };
    sesion.loading = false;
    const { rerender } = render(<Shell><Pantalla alMontar={alMontar} /></Shell>);
    expect(alMontar).toHaveBeenCalledTimes(1);

    sesion.loading = true;
    rerender(<Shell><Pantalla alMontar={alMontar} /></Shell>);
    sesion.loading = false;
    rerender(<Shell><Pantalla alMontar={alMontar} /></Shell>);
    expect(alMontar, 'recargar la sesión desmontó la pantalla (#311)').toHaveBeenCalledTimes(1);
  });

  it('si el contexto activo cambia, la pantalla se monta de nuevo y vuelve a pedir sus datos', () => {
    const alMontar = vi.fn();
    sesion.actual = { activeContext: { membershipId: 'm-universidad' } };
    sesion.loading = false;
    const { rerender } = render(<Shell><Pantalla alMontar={alMontar} /></Shell>);
    expect(alMontar).toHaveBeenCalledTimes(1);

    sesion.actual = { activeContext: { membershipId: 'm-secretaria-tecnica' } };
    rerender(<Shell><Pantalla alMontar={alMontar} /></Shell>);
    expect(
      alMontar,
      'cambió el contexto y la pantalla siguió montada con los datos del anterior',
    ).toHaveBeenCalledTimes(2);
  });
});

describe('Shell · la región principal', () => {
  it('main#contenido está en el orden de tabulación (tabIndex 0), porque es la región que desplaza', () => {
    render(<Shell><p>sin controles</p></Shell>);
    const main = screen.getByRole('main');
    expect(main.id).toBe('contenido');
    expect(main.getAttribute('tabindex')).toBe('0');
  });

  it('el salto «Saltar al contenido» apunta a esa región y es el primer enlace', () => {
    render(<Shell><p>x</p></Shell>);
    const enlaces = screen.getAllByRole('link');
    expect(enlaces[0].textContent).toContain('Saltar al contenido');
    expect(enlaces[0].getAttribute('href')).toBe('#contenido');
  });

  it('la región desplaza de verdad (overflow-y: auto): si dejara de hacerlo, el tabIndex 0 sobraría', () => {
    const css = readFileSync(join(__dirname, 'Shell.module.css'), 'utf8');
    const bloque = css.match(/\.main\s*\{[^}]*\}/)?.[0] ?? '';
    expect(bloque).toMatch(/overflow-y:\s*auto/);
  });
});
