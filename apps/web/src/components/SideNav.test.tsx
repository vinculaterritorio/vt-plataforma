/**
 * La navegación — VT-UX-PR-001 y VT-UX-NAV-001.
 *
 * Estas pruebas fijan lo que el 13-09-2026 no existía y se acababa de arreglar,
 * porque nada impedía que volviera a perderse: la lista era PLANA y de TEXTO
 * PELADO, dieciséis rótulos del mismo peso sin una sola marca visual.
 *
 * No se prueba «que se vea bien» —eso no lo dice una prueba— sino las cuatro
 * cosas que sostienen que se vea bien y que un refactor puede tirar sin que
 * nadie se entere:
 *
 *   1. Cada destino lleva icono. La clase `.icon` de la hoja de estilos llevaba
 *      meses escrita y NINGÚN elemento la usaba; volver a quedarse sin iconos no
 *      rompería ni el tipado ni el build.
 *   2. Los grupos son encabezados de verdad (`<h2>`), no un `<div>` con aspecto
 *      de título. Es lo que deja saltar de sección con lector de pantalla.
 *   3. El icono NO es el nombre accesible: va `aria-hidden` y el rótulo sigue
 *      visible. Si alguien quitara el texto «para que quede más limpio», esto se
 *      pone rojo.
 *   4. La entrada activa se marca con `aria-current="page"` y no sólo con color.
 *
 * Y una quinta que es regla de casa: cero emojis como iconografía.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { SideNav } from './SideNav';

vi.mock('next/navigation', () => ({ usePathname: () => '/needs' }));

const sesion = {
  displayName: 'Carla Muñoz',
  activeContext: {
    organizationId: 'org-1',
    organizationName: 'Universidad del Biobío',
    role: 'gestor_institucional',
  },
  platformAdmin: false,
};

vi.mock('@/contexts/SessionContext', () => ({
  useSession: () => ({ session: sesion, loading: false }),
}));

const nav = () => screen.getByRole('navigation', { name: 'Principal' });

describe('la navegación del shell', () => {
  it('cada destino lleva su icono, y el icono no sustituye al rótulo', () => {
    render(<SideNav />);
    const enlaces = within(nav()).getAllByRole('link');
    expect(enlaces.length).toBeGreaterThan(0);

    for (const enlace of enlaces) {
      const icono = enlace.querySelector('svg');
      expect(icono, `«${enlace.textContent}» se quedó sin icono`).not.toBeNull();
      // Decorativo: el nombre accesible sale del texto, no del dibujo.
      expect(icono!.getAttribute('aria-hidden')).toBe('true');
      expect(enlace.textContent?.trim()).not.toBe('');
    }
  });

  it('los grupos son encabezados reales, no divs con pinta de título', () => {
    render(<SideNav />);
    const titulos = within(nav())
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);
    // El primer bloque —«Mi trabajo»— va sin encabezado a propósito: es dónde se
    // empieza, no una categoría.
    expect(titulos).toContain('Territorio');
    expect(titulos).toContain('Ejecución');
    expect(titulos).toContain('Gestión');
  });

  it('no hay grupos vacíos: un encabezado sin destinos debajo es una promesa rota', () => {
    render(<SideNav />);
    for (const encabezado of within(nav()).getAllByRole('heading', { level: 2 })) {
      const grupo = encabezado.parentElement!;
      expect(
        grupo.querySelectorAll('a').length,
        `el grupo «${encabezado.textContent}» quedó sin destinos`,
      ).toBeGreaterThan(0);
    }
  });

  it('la entrada activa se anuncia con aria-current, no sólo con color', () => {
    render(<SideNav />);
    const actuales = within(nav())
      .getAllByRole('link')
      .filter((a) => a.getAttribute('aria-current') === 'page');
    expect(actuales).toHaveLength(1);
    expect(actuales[0]!.textContent).toContain('Necesidades');
  });

  it('cero emojis: la iconografía es un set, no caracteres sueltos', () => {
    render(<SideNav />);
    // Un emoji aquí sería el antipatrón «emojis como iconografía» de CLAUDE.md.
    // Se recorre punto de código a punto de código y no con una expresión
    // regular: el linter marca los rangos Unicode anchos como regex insegura, y
    // tiene razón — comparar números es más barato y no retrocede nunca.
    const esEmoji = (c: number) =>
      (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x2600 && c <= 0x27bf);
    const hallado = [...(nav().textContent ?? '')].find((ch) => esEmoji(ch.codePointAt(0)!));
    expect(hallado, `hay un emoji en la navegación: ${hallado}`).toBeUndefined();
  });

  it('la tira del móvil lleva los mismos destinos y ningún encabezado', () => {
    render(<SideNav placement="bottom" />);
    const tira = screen.getByRole('navigation', { name: 'Principal móvil' });
    expect(within(tira).getAllByRole('link').length).toBeGreaterThan(0);
    // Títulos en una barra que se desplaza de lado son paradas que no llevan a
    // ninguna parte.
    expect(within(tira).queryAllByRole('heading')).toHaveLength(0);
  });
});
