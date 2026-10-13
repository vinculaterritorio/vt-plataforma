// @vitest-environment node
/**
 * Las clases que usan «Registrar capacidad» y «Editar capacidad» EXISTEN en la
 * hoja que importan (#344 punto 2, criterio 8 del paso «Web»).
 *
 * El defecto que esto cierra no lo veía nadie: las dos páginas importaban
 * `needs/new/page.module.css` y usaban `styles.form`, `styles.hint`,
 * `styles.actions` y `styles.breadcrumb`, que esa hoja no define. Un módulo CSS
 * devuelve `undefined` para una clase que no tiene —`className={undefined}` no
 * es un error ni un aviso— así que el formulario salía sin separación entre
 * campos y la página de edición lo tapaba con `style` en línea. Ni los tipos,
 * ni el lint, ni `check-tokens-existen` (que mira `var()`, no clases) lo cazan.
 *
 * Se cruza en los dos sentidos:
 *  · toda clase USADA está DEFINIDA (el defecto de arriba);
 *  · toda clase DEFINIDA está USADA por alguna de las dos páginas (una hoja
 *    con reglas que nadie pinta es la misma deriva al revés).
 *
 * Y de paso lo que el concilio del 09-10-2026 observó en P4 sobre estas
 * páginas: ni `style` en línea, ni un glifo haciendo de icono, ni la hoja de
 * otra pantalla.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const AQUI = __dirname;

/* Sólo se leen fuentes de este repositorio, con rutas armadas aquí. */
const leer = (ruta: string) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(ruta, 'utf8');

const PAGINAS = [
  { nombre: '/capabilities/new', fichero: resolve(AQUI, 'new', 'page.tsx') },
  { nombre: '/capabilities/[id]/editar', fichero: resolve(AQUI, '[id]', 'editar', 'page.tsx') },
];

/** El código sin comentarios: los comentarios nombran lo que se quitó. */
const sinComentarios = (fuente: string) =>
  fuente
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

/** Cada `import x from '….module.css'` de una fuente. */
function hojasImportadas(fuente: string): Array<{ nombre: string; ruta: string }> {
  return [...fuente.matchAll(/import\s+(\w+)\s+from\s+['"]([^'"]+\.module\.css)['"]/g)].map((m) => ({
    nombre: m[1]!,
    ruta: m[2]!,
  }));
}

/**
 * Las clases que una fuente toma de su módulo: `styles.clase` y
 * `styles['clase']`. El nombre `styles` va escrito —y la primera prueba exige
 * que el import se llame así— para no armar la expresión regular con un texto
 * leído de un fichero.
 */
function clasesUsadas(fuente: string): { fijas: string[]; dinamicas: string[] } {
  const fijas = new Set<string>();
  for (const m of fuente.matchAll(/\bstyles\.([A-Za-z_$][\w$]*)/g)) fijas.add(m[1]!);
  for (const m of fuente.matchAll(/\bstyles\[\s*['"]([^'"]+)['"]\s*\]/g)) fijas.add(m[1]!);
  // `styles[algo]` con una expresión dentro: no se puede cruzar leyendo el fichero.
  const dinamicas = [...fuente.matchAll(/\bstyles\[\s*[^'"\s][^\]]*\]/g)].map((m) => m[0]);
  return { fijas: [...fijas].sort(), dinamicas };
}

/** Las clases que una hoja define, en cualquier selector. */
function clasesDefinidas(css: string): string[] {
  const limpio = css.replace(/\/\*[\s\S]*?\*\//g, '');
  // Sólo se miran los selectores: lo que va antes de cada `{`.
  const selectores = [...limpio.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!);
  const clases = new Set<string>();
  for (const selector of selectores) {
    for (const m of selector.matchAll(/\.([A-Za-z_][\w-]*)/g)) clases.add(m[1]!);
  }
  return [...clases].sort();
}

const analizadas = PAGINAS.map((pagina) => {
  const fuente = sinComentarios(leer(pagina.fichero));
  const hojas = hojasImportadas(fuente).map((hoja) => {
    const ruta = resolve(dirname(pagina.fichero), hoja.ruta);
    return { ...hoja, ruta, definidas: clasesDefinidas(leer(ruta)), ...clasesUsadas(fuente) };
  });
  return { ...pagina, fuente, hojas };
});

describe('formulario de capacidades · clases usadas contra clases definidas', () => {
  it.each(analizadas)('$nombre importa UNA hoja de estilos, como `styles`, y es la del formulario de capacidades', (pagina) => {
    expect(pagina.hojas.map((h) => h.ruta)).toEqual([resolve(AQUI, 'formulario.module.css')]);
    // El cruce de abajo busca `styles.…`: con otro nombre no vería nada.
    expect(pagina.hojas.map((h) => h.nombre)).toEqual(['styles']);
  });

  it.each(analizadas)('$nombre no cuelga de la hoja de otra pantalla', (pagina) => {
    const importadas = [...pagina.fuente.matchAll(/from\s+['"]([^'"]+\.css)['"]/g)].map((m) => m[1]);
    expect(importadas.filter((ruta) => /needs|challenges|projects/.test(ruta ?? ''))).toEqual([]);
  });

  it.each(analizadas)('$nombre: toda clase que usa está definida en su hoja', (pagina) => {
    for (const hoja of pagina.hojas) {
      const faltan = hoja.fijas.filter((clase) => !hoja.definidas.includes(clase));
      expect(faltan, `clases que ${pagina.nombre} usa y la hoja no define`).toEqual([]);
      // Hay algo que cruzar: una página que no usara ninguna pasaría en falso.
      expect(hoja.fijas.length).toBeGreaterThan(0);
    }
  });

  it.each(analizadas)('$nombre no arma nombres de clase al vuelo: no se podrían cruzar', (pagina) => {
    expect(pagina.hojas.flatMap((h) => h.dinamicas)).toEqual([]);
  });

  it('toda clase de la hoja la usa alguna de las dos páginas', () => {
    const definidas = clasesDefinidas(leer(resolve(AQUI, 'formulario.module.css')));
    const usadas = new Set(analizadas.flatMap((p) => p.hojas.flatMap((h) => h.fijas)));
    expect(definidas.filter((clase) => !usadas.has(clase))).toEqual([]);
    expect(definidas.length).toBeGreaterThan(0);
  });

  it('el cruce caza el defecto original: `form`, `hint`, `actions` y `breadcrumb` no están en la hoja de necesidades', () => {
    // Si esto dejara de ser cierto la prueba seguiría valiendo; está para que
    // conste qué se arregló y que el cruce lo habría visto.
    const deNecesidades = clasesDefinidas(
      leer(resolve(AQUI, '..', 'needs', 'new', 'page.module.css')),
    );
    expect(['form', 'hint', 'actions', 'breadcrumb'].filter((c) => !deNecesidades.includes(c))).toEqual([
      'form',
      'hint',
      'actions',
      'breadcrumb',
    ]);
  });
});

describe('formulario de capacidades · observaciones de ui-ux (concilio del 09-10-2026, P4)', () => {
  it.each(analizadas)('$nombre no lleva ningún `style` en línea', (pagina) => {
    expect(pagina.fuente).not.toMatch(/\bstyle\s*=\s*\{/);
  });

  it.each(analizadas)('$nombre no usa un glifo como icono', (pagina) => {
    // Flechas, vistos, aspas y demás símbolos que la fuente del sistema dibuja
    // a su manera y el lector de pantalla lee en voz alta.
    expect(pagina.fuente).not.toMatch(/[←-⇿✓-✘✕⚠ℹ○-◑]/);
  });

  describe('la hoja', () => {
    const css = leer(resolve(AQUI, 'formulario.module.css')).replace(/\/\*[\s\S]*?\*\//g, '');

    it('no escribe ningún literal de color', () => {
      expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
      expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla|oklch|oklab|color-mix)\(/i);
    });

    it('no usa ningún primitivo `--vt-p-*`', () => {
      expect(css).not.toMatch(/--vt-p-/);
    });

    it('no escribe espaciados ni tamaños de letra en píxeles: van por nombre', () => {
      // Un dígito pegado a `px`: «16px», «1.5px».
      expect(css).not.toMatch(/\dpx\b/);
    });
  });
});
