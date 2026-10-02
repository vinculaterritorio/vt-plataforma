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

/**
 * EP-5 (#308) — los residuos que quedaban fuera de tokens tras #277.
 *
 * La vigilancia de arriba miraba UN fichero. Estos cuatro seguían con medidas a
 * mano y nada lo decía:
 *   · `admin/page.tsx`: `style={{ marginTop: '2rem' }}`.
 *   · `memberships/page.tsx`: un `<form>` y un aviso maquetados con `style`,
 *     el segundo con `fontSize: '14px'`.
 *   · `SubstituteMembership.tsx`: el color del error en `style`.
 *   · `admin/dashboard/page.module.css`: 26 `font-size` en px, fuera de la
 *     escala `--vt-type-*` (un cambio de escala no los alcanzaba).
 *
 * Un `style` en línea con valores FIJOS es un literal con otro nombre: no pasa
 * por `check-tokens-existen` (que sólo lee CSS) ni lo ve el tema. Se prohíbe en
 * estos ficheros; quien necesite un valor calculado en ejecución (un ancho en
 * %, un color por dato) no está en esta lista y no debe entrar a ella.
 */
const WEB_SRC = resolve(__dirname, '..');

const SIN_ESTILO_EN_LINEA = [
  'app/(protected)/admin/page.tsx',
  'app/(protected)/memberships/page.tsx',
  'components/SubstituteMembership.tsx',
];

/** Hojas cuyo `font-size` sale entero de la escala tipográfica. */
const TIPOGRAFIA_POR_TOKEN = ['app/(protected)/admin/dashboard/page.module.css'];

/** Hojas nuevas de EP-5: ni una medida ni un color a mano. */
const HOJAS_SIN_LITERALES = ['components/SubstituteMembership.module.css'];

const sinComentariosJsx = (texto: string) =>
  texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Las rutas son constantes de este fichero, no entrada de nadie. */
// eslint-disable-next-line security/detect-non-literal-fs-filename
const leer = (ruta: string) => readFileSync(resolve(WEB_SRC, ruta), 'utf8');

describe('EP-5 · los residuos de literales no vuelven', () => {
  it.each(SIN_ESTILO_EN_LINEA)('%s no maqueta con style en línea', (ruta) => {
    const fuente = sinComentariosJsx(leer(ruta));
    expect(fuente.length).toBeGreaterThan(200);
    expect(fuente.match(/\bstyle=\{\{/g) ?? []).toEqual([]);
  });

  it.each(TIPOGRAFIA_POR_TOKEN)('%s: todo font-size sale de --vt-type-*', (ruta) => {
    const tamanos = declaraciones(leer(ruta)).filter((l) => l.startsWith('font-size'));
    // Se leyó la hoja de verdad: tiene más de veinte tamaños.
    expect(tamanos.length).toBeGreaterThan(20);
    expect(tamanos.filter((l) => !/^font-size:\s*var\(--vt-type-[a-z0-9-]+\);$/.test(l))).toEqual([]);
  });

  it.each(HOJAS_SIN_LITERALES)('%s no escribe medidas ni colores a mano', (ruta) => {
    const lineas = declaraciones(leer(ruta));
    expect(lineas.length).toBeGreaterThan(0);
    expect(lineas.filter((l) => LITERAL.test(l))).toEqual([]);
  });

  it('las clases que sustituyen a los style existen y usan tokens', () => {
    const hoja = (ruta: string) => leer(ruta).replace(/\/\*[\s\S]*?\*\//g, '');
    const regla = (texto: string, clase: string) =>
      // eslint-disable-next-line security/detect-non-literal-regexp
      new RegExp(`\\.${clase}\\s*\\{([^}]*)\\}`).exec(texto)?.[1] ?? null;

    const membresias = hoja('app/(protected)/memberships/page.module.css');
    expect(regla(membresias, 'busqueda')).toMatch(/gap:\s*var\(--vt-space-md\)/);
    const elegida = regla(membresias, 'personaElegida');
    expect(elegida).toMatch(/font-size:\s*var\(--vt-type-ui\)/);
    expect(elegida).toMatch(/padding:\s*var\(--vt-space-md\)/);
    expect(LITERAL.test(elegida ?? 'x: 1px')).toBe(false);

    const admin = hoja('app/(protected)/admin/page.module.css');
    // 2rem eran 32 px: --vt-space-2xl, el mismo valor.
    expect(regla(admin, 'seccionSiguiente')).toMatch(/margin-top:\s*var\(--vt-space-2xl\)/);
  });
});
