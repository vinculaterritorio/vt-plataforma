// @vitest-environment node
/**
 * #277 — `BloqueAlta.module.css` no escribe medidas ni colores a mano.
 *
 * El arreglo de #277 (9c109fd) cambió `.titulo { font-size: 15px }` por
 * `var(--vt-type-body)`, pero nada impedía que el literal volviera:
 * `check-tokens-existen` comprueba que los tokens citados EXISTAN, no que se
 * usen. Un `15px` es CSS válido y pasaba por todas las puertas. BloqueAlta es el
 * marco de todos los formularios de alta, así que un literal aquí se repite en
 * cada uno y un cambio de escala o de densidad no lo alcanza.
 *
 * Qué se permite: los puntos de corte de `@media` (no hay tokens en una media
 * query), `0`, y números sin unidad (`font-weight`, `1fr`, `repeat(2, …)`).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, '../components/BloqueAlta.module.css'), 'utf8');

/** Una medida con unidad (`15px`, `1.15rem`) o un color escrito (`#fff`, `rgb(…)`). */
const LITERAL = /(?<![\w-])\d*\.?\d+(?:px|rem|em|pt)\b|#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(/;

/** Las declaraciones del fichero, sin comentarios ni cabeceras de `@media`. */
const declaraciones = (texto: string) =>
  texto
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.includes(':') && !l.startsWith('@media'));

describe('#277 · BloqueAlta no escribe literales fuera de tokens.css', () => {
  it('ninguna declaración lleva una medida con unidad ni un color a mano', () => {
    const lineas = declaraciones(css);
    // Se leyó el fichero de verdad y tiene reglas que mirar.
    expect(lineas.length).toBeGreaterThan(10);
    expect(lineas.filter((l) => LITERAL.test(l))).toEqual([]);
  });

  it('el título toma su tamaño de la escala tipográfica', () => {
    const titulo = /\.titulo\s*\{([^}]*)\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ''));
    expect(titulo).not.toBeNull();
    expect(titulo![1]).toMatch(/font-size:\s*var\(--vt-type-[a-z0-9-]+\)/);
  });

  it('la regla muerde', () => {
    expect(LITERAL.test('font-size: 15px;')).toBe(true);
    expect(LITERAL.test('margin-top: 1.5rem;')).toBe(true);
    expect(LITERAL.test('color: #1a2b3c;')).toBe(true);
    expect(LITERAL.test('font-size: var(--vt-type-body);')).toBe(false);
    expect(LITERAL.test('grid-template-columns: repeat(2, minmax(0, 1fr));')).toBe(false);
    expect(LITERAL.test('font-weight: 600;')).toBe(false);
    expect(LITERAL.test('margin: 0 0 var(--vt-space-xs);')).toBe(false);
  });
});
