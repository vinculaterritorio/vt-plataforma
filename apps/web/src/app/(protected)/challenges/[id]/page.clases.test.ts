/**
 * Toda clase de CSS Modules que la pantalla de la invitada usa EXISTE en la
 * hoja de la que la importa — #343.
 *
 * Por qué hace falta. Con CSS Modules, `styles.algo` sobre una clase que la
 * hoja no define vale `undefined`: React no escribe el atributo, el elemento
 * sale con el estilo por defecto del navegador, y ni `tsc` ni una prueba de
 * componente dicen nada. Pasó de verdad: la ficha del desafío tomaba
 * `.caption`, `.form`, `.actions`, `.section` y `.sectionTitle` de la hoja de
 * la ficha de la necesidad, el commit `3838c15` (01-10-2026) las retiró de
 * ahí, y la ficha estuvo doce días sin ellas con los tipos en 0 y sus pruebas
 * en verde. Se vio leyendo la hoja, no en una suite.
 *
 * Alcance: los ficheros de esta pantalla. No recorre toda la web a propósito.
 * Medido el 13-10-2026 con esta misma regla sobre los 103 `.tsx` de `src` que
 * no son pruebas: fuera de esta pantalla hay 46 usos de clases que su hoja no
 * define, en 13 ficheros y contra cuatro hojas: las tres compartidas de
 * `(protected)/needs` (`[id]`, la del listado y `new`) y una huérfana,
 * `app/needs/new`, a la que una página llega con un `..` de más. Arreglarlos
 * no es de #343, y una prueba general los pondría en rojo aquí. Cuando se
 * arreglen, esta prueba es la que hay que ampliar a toda la web.
 *
 * Lee desde `process.cwd()` (vitest corre en `apps/web`): bajo jsdom la url del
 * módulo no es de esquema `file` y `readFileSync` la rechaza.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const FICHEROS = [
  'src/app/(protected)/challenges/[id]/page.tsx',
  'src/components/InvitacionesRecibidas.tsx',
  'src/components/ConfirmarRechazoDeInvitacion.tsx',
  'src/components/ChallengesList.tsx',
  'src/components/WorkQueue.tsx',
];

interface Hoja {
  alias: string;
  ruta: string;
  usadas: string[];
  faltan: string[];
}

/*
 * Sólo se leen fuentes del propio repositorio: las rutas salen de `FICHEROS`,
 * que está escrito aquí arriba, y de los `import` de esos mismos ficheros.
 * Ninguna llega de fuera. Misma exención y mismo motivo que
 * `__tests__/encabezados-vacios.test.ts`.
 */
const leer = (ruta: string) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(ruta, 'utf8');

/** Todo `objeto.propiedad` de un texto. Fija: no se arma con ningún dato. */
const ACCESOS = /\b([A-Za-z_]\w*)\.([A-Za-z_]\w*)/g;

/**
 * El código sin sus comentarios. Una clase NOMBRADA en un comentario no es un
 * uso: contarla daría un rojo falso (medido el 13-10-2026 al recorrer toda la
 * web: `styles.salir` sólo existe en un comentario de `TopBar.tsx`). Se quitan
 * los de bloque —los de JSX lo son— y las líneas enteras de `//`; un `//` a
 * mitad de línea se deja, para no cortar una URL dentro de una cadena.
 */
const sinComentarios = (fuente: string): string =>
  fuente.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Las clases que `fuente` le pide a `alias`: `alias.caption` → `caption`. */
const clasesUsadas = (fuente: string, alias: string): string[] => [
  ...new Set(
    [...sinComentarios(fuente).matchAll(ACCESOS)].filter((m) => m[1] === alias).map((m) => m[2]!),
  ),
];

/** Las clases que una hoja DEFINE. */
function clasesDefinidas(css: string): Set<string> {
  // Sin comentarios: una clase NOMBRADA en un comentario («la antigua
  // `.caption`») no está definida, y contarla taparía justo este defecto.
  return new Set([...sinComentarios(css).matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]!));
}

/** Las hojas de módulo que importa un fichero, con las clases que usa de cada una. */
function hojasDe(fichero: string): Hoja[] {
  const absoluto = resolve(process.cwd(), fichero);
  const fuente = leer(absoluto);
  // Comillas simples o dobles: los dos estilos conviven en la web.
  const imports = [...fuente.matchAll(/import\s+(\w+)\s+from\s+['"]([^'"]+\.module\.css)['"]/g)];
  return imports.map(([, alias, ruta]) => {
    const definidas = clasesDefinidas(leer(resolve(dirname(absoluto), ruta!)));
    const usadas = clasesUsadas(fuente, alias!);
    return { alias: alias!, ruta: ruta!, usadas, faltan: usadas.filter((c) => !definidas.has(c)) };
  });
}

describe('clases de CSS Modules de la pantalla de la invitada (#343)', () => {
  it.each(FICHEROS)('%s no usa ninguna clase que su hoja no defina', (fichero) => {
    const hojas = hojasDe(fichero);
    // Que el patrón mida algo: un fichero sin hoja, o sin usos, daría verde
    // sin haber comprobado nada.
    expect(hojas.length, `${fichero} no importa ninguna hoja de módulo`).toBeGreaterThan(0);
    for (const hoja of hojas) {
      expect(hoja.usadas.length, `${fichero}: no se encontró ningún uso de «${hoja.alias}.»`).toBeGreaterThan(0);
      expect(hoja.faltan, `${fichero} usa de ${hoja.ruta} clases que no existen`).toEqual([]);
    }
  });

  it('la ficha toma de su hoja propia las cinco clases que la compartida dejó de definir', () => {
    const [compartida, propia] = hojasDe('src/app/(protected)/challenges/[id]/page.tsx');
    expect(compartida!.ruta).toBe('../../needs/[id]/page.module.css');
    expect(propia!.ruta).toBe('./page.module.css');
    expect([...propia!.usadas].sort()).toEqual(['actions', 'caption', 'form', 'section', 'sectionTitle']);
    // Y ninguna de las cinco se le pide ya a la hoja de la necesidad.
    for (const clase of propia!.usadas) expect(compartida!.usadas).not.toContain(clase);
  });

  /*
   * CONTROL. Las MISMAS dos funciones que usa la comprobación de arriba, sobre
   * un caso construido para fallar: si no vieran la clase que falta, el verde
   * de arriba no diría nada. El caso es el defecto real: la clase sólo aparece
   * NOMBRADA en un comentario de la hoja.
   */
  it('CONTROL: el comprobador ve una clase que falta, también si un comentario la nombra', () => {
    const fuente = "import estilos from './x.module.css';\nconst a = estilos.existe; const b = estilos.caption;";
    const css = '/* aquí vivía `.caption` hasta 3838c15 */\n.existe { margin: 0; }';
    const definidas = clasesDefinidas(css);
    const usadas = clasesUsadas(fuente, 'estilos');
    expect(usadas).toEqual(['existe', 'caption']);
    expect(usadas.filter((c) => !definidas.has(c))).toEqual(['caption']);
    // Y no confunde otro objeto con la hoja.
    expect(clasesUsadas('otra.caption; estilos.existe', 'estilos')).toEqual(['existe']);
  });

  it('CONTROL: una clase nombrada en un comentario del código no cuenta como uso', () => {
    const fuente = [
      '// antes era estilos.deLinea',
      '/* y también estilos.deBloque */',
      'const a = <p className={estilos.existe}>{/* estilos.deJsx */}</p>;',
      "const enlace = 'https://ejemplo.cl/ruta'; const b = estilos.trasUnaUrl;",
    ].join('\n');
    // La URL lleva `//` a mitad de línea: no se corta, y lo que sigue se cuenta.
    expect(clasesUsadas(fuente, 'estilos')).toEqual(['existe', 'trasUnaUrl']);
  });
});
