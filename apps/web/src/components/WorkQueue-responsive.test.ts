/**
 * H-01 de ui-ux (#343): bajo 768 px el enlace de un pendiente de «Mi trabajo»
 * mide 44 px de alto.
 *
 * jsdom no maqueta: no se puede medir un alto en una prueba de componente. Lo
 * que sí se puede fijar es la CADENA entera de la que sale ese alto, y las dos
 * mitades, porque cualquiera de las dos que se rompa lo deja en lo que dé la
 * línea de texto:
 *
 *   1. la hoja del componente le pone `min-height: var(--vt-density-control)`
 *      dentro de la media query de móvil;
 *   2. `tokens.css` fija ese token en 44px bajo 768 px, también en compact.
 *
 * El alto real se mide en un navegador a 390 px; esto no lo sustituye.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** El cuerpo de las media queries de móvil de una hoja, concatenado. */
function bajo768(css: string): string {
  const sinComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const cuerpos: string[] = [];
  const inicio = /@media\s*\(\s*max-width:\s*767px\s*\)\s*\{/g;
  for (let m = inicio.exec(sinComentarios); m; m = inicio.exec(sinComentarios)) {
    // Se avanza contando llaves: una media query lleva reglas anidadas.
    let abiertas = 1;
    let i = inicio.lastIndex;
    while (i < sinComentarios.length && abiertas > 0) {
      if (sinComentarios[i] === '{') abiertas++;
      else if (sinComentarios[i] === '}') abiertas--;
      i++;
    }
    cuerpos.push(sinComentarios.slice(inicio.lastIndex, i - 1));
  }
  return cuerpos.join('\n');
}

describe('#343 · H-01: el enlace del pendiente es un objetivo táctil de 44 px en móvil', () => {
  const hoja = readFileSync(resolve('src/components/WorkQueue.module.css'), 'utf8');
  const tokens = readFileSync(resolve('../../packages/ui/src/styles/tokens.css'), 'utf8');

  it('la hoja le da el alto del sistema dentro de la media query de móvil', () => {
    const regla = /\.titulo\s+a\s*\{([^}]+)\}/.exec(bajo768(hoja))?.[1] ?? '';
    expect(regla, 'no hay regla `.titulo a` bajo 768 px').not.toBe('');
    expect(regla).toMatch(/display:\s*inline-flex/);
    expect(regla).toMatch(/align-items:\s*center/);
    expect(regla).toMatch(/min-height:\s*var\(--vt-density-control\)/);
  });

  it('y ese token vale 44px bajo 768 px, en las dos densidades', () => {
    const movil = bajo768(tokens);
    const raiz = /:root\s*\{([^}]+)\}/.exec(movil)?.[1] ?? '';
    const compact = /\[data-vt-density="compact"\]\s*\{([^}]+)\}/.exec(movil)?.[1] ?? '';
    expect(raiz).toMatch(/--vt-density-control:\s*44px/);
    // «La densidad compact no existe en móvil»: también ahí son 44.
    expect(compact).toMatch(/--vt-density-control:\s*44px/);
  });

  it('fuera de la media query no se fuerza: en escritorio el enlace sigue en línea', () => {
    const sinComentarios = hoja.replace(/\/\*[\s\S]*?\*\//g, '');
    const fuera = sinComentarios.replace(bajo768(hoja), '');
    const regla = /\.titulo\s+a\s*\{([^}]+)\}/.exec(fuera)?.[1] ?? '';
    expect(regla).not.toMatch(/min-height/);
  });

  it('CONTROL: el lector de media queries ve lo de dentro y sólo lo de dentro', () => {
    const css = '.a { color: red; }\n@media (max-width: 767px) { .a { min-height: 1px; } .b { x: y; } }\n.c { z: w; }';
    expect(bajo768(css)).toContain('.a { min-height: 1px; }');
    expect(bajo768(css)).toContain('.b { x: y; }');
    expect(bajo768(css)).not.toContain('color: red');
    expect(bajo768(css)).not.toContain('.c');
  });
});
