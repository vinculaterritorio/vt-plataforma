/**
 * Los cuatro estados de validación se distinguen por TEXTO y por FORMA, no
 * sólo por el tono (concilio del 09-10-2026, P4; criterio 3 del paso «Web» de
 * #344 punto 2).
 *
 * Hasta el 13-10-2026 «declarada», «en revisión» y «rechazada» compartían la
 * insignia de borrador: una capacidad rechazada se leía igual que una que
 * nadie había mirado.
 *
 * jsdom no pinta: aquí se mide que cada estado LLEVA su texto, su icono y una
 * sola clase de tono. Que los pares de color cumplen AA lo mide
 * `pnpm run check:contrast` sobre `tokens.css`, y que la hoja sólo usa tokens
 * que existen, la prueba de abajo y `pnpm check:tokens`.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { InsigniaDeValidacion } from './InsigniaDeValidacion';
import { CAPABILITY_VALIDATION_STATUSES } from '@/services/labels';

expect.extend(toHaveNoViolations);

const ESTADOS = [...CAPABILITY_VALIDATION_STATUSES];
const TEXTO: Record<string, string> = {
  declarada: 'Declarada',
  en_revision: 'En revisión',
  validada: 'Validada',
  rechazada: 'Rechazada',
};

/** La insignia de un estado, ya pintada. */
function pintar(estado: string) {
  const { container, unmount } = render(<InsigniaDeValidacion estado={estado} />);
  const insignia = container.querySelector(`[data-estado="${estado}"]`) as HTMLElement;
  const icono = insignia.querySelector('svg') as SVGElement;
  const foto = {
    texto: insignia.textContent ?? '',
    // El dibujo del icono, sin sus atributos: dos estados con el mismo trazado
    // serían la misma forma aunque cambiara la clase.
    forma: icono.innerHTML,
    tonos: Array.from(insignia.classList).filter((c) => c.includes('tono-')),
    iconoOculto: icono.getAttribute('aria-hidden'),
  };
  unmount();
  return foto;
}

describe('InsigniaDeValidacion', () => {
  it.each(ESTADOS)('«%s» lleva su texto visible, traducido, no el id del wire', (estado) => {
    const { texto } = pintar(estado);
    expect(texto).toBe(TEXTO[estado]);
    if (estado.includes('_')) expect(texto).not.toContain(estado);
  });

  it('los cuatro estados tienen cuatro textos, cuatro formas y cuatro tonos distintos', () => {
    const fotos = ESTADOS.map(pintar);
    expect(new Set(fotos.map((f) => f.texto)).size).toBe(4);
    expect(new Set(fotos.map((f) => f.forma)).size).toBe(4);
    expect(new Set(fotos.map((f) => f.tonos.join(' '))).size).toBe(4);
  });

  it.each(ESTADOS)('«%s» lleva UN solo tono', (estado) => {
    expect(pintar(estado).tonos).toHaveLength(1);
  });

  it.each(ESTADOS)('el icono de «%s» es decorativo: el nombre del estado es el texto', (estado) => {
    expect(pintar(estado).iconoOculto).toBe('true');
  });

  it('«rechazada» ya no se ve como «declarada» ni como «en revisión»', () => {
    const [declarada, enRevision, , rechazada] = ESTADOS.map(pintar);
    expect(rechazada!.forma).not.toBe(declarada!.forma);
    expect(rechazada!.tonos).not.toEqual(declarada!.tonos);
    expect(enRevision!.forma).not.toBe(declarada!.forma);
    expect(enRevision!.tonos).not.toEqual(declarada!.tonos);
  });

  it('un estado que la web no conoce no se disfraza de ninguno de los cuatro', () => {
    const conocidos = ESTADOS.map(pintar);
    const raro = pintar('suspendida');
    expect(conocidos.map((f) => f.forma)).not.toContain(raro.forma);
    expect(raro.tonos).toHaveLength(1);
  });

  it('un estado con nombre de propiedad heredada no se queda sin texto', () => {
    // `ASPECTO['toString']` y `CAPABILITY_VALIDATION_LABEL['toString']` existen
    // por herencia y son funciones: sin la comprobación de clave propia, React
    // recibía una función como hijo y la insignia salía VACÍA.
    expect(pintar('toString').texto).toBe('toString');
  });

  describe('teclado', () => {
    it('no es interactiva: el tabulador la salta', async () => {
      const user = userEvent.setup();
      render(
        <>
          <button type="button">Antes</button>
          <InsigniaDeValidacion estado="validada" />
          <button type="button">Después</button>
        </>,
      );
      expect(screen.getByText('Validada').hasAttribute('tabindex')).toBe(false);
      await user.tab();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Antes' }));
      await user.tab();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Después' }));
    });
  });

  describe('accesibilidad', () => {
    it('axe sin violaciones con los cuatro estados a la vez', async () => {
      const { container } = render(
        <p>
          {ESTADOS.map((e) => (
            <InsigniaDeValidacion key={e} estado={e} />
          ))}
        </p>,
      );
      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe('la hoja de estilos', () => {
    const css = readFileSync(resolve(__dirname, 'InsigniaDeValidacion.module.css'), 'utf8')
      // Los comentarios nombran `--vt-p-*` para decir que no se usa.
      .replace(/\/\*[\s\S]*?\*\//g, '');

    it('no escribe ningún literal de color', () => {
      expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla|oklch|oklab|color-mix)\(/i);
    });

    it('no usa ningún primitivo `--vt-p-*`', () => {
      expect(css).not.toMatch(/--vt-p-/);
    });

    it('no anima nada: una insignia de estado no se anima nunca', () => {
      expect(css).not.toMatch(/\b(transition|animation)\b/);
    });
  });
});
