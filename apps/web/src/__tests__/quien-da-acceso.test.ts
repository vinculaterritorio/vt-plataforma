// @vitest-environment node
/**
 * Ningún texto de la web manda a pedir acceso a quien no lo da (L-196; N4 del
 * CONTRA de #337).
 *
 * Decisión del dueño del 07-10-2026 (LEDGER L-196): ningún rol de organización
 * da, cambia ni revoca membresías; sólo la administración de la plataforma.
 * Desde entonces, mandar a la persona a quien administraba su institución, o a
 * un gestor de su organización, es mandarla a alguien que no puede hacerlo.
 *
 * Se fue corrigiendo pantalla a pantalla y en cada vuelta quedó alguna (H10 y
 * N4 del CONTRA de #337: el selector, `/contexto`, «Mi trabajo», y después la
 * pantalla de acceso y el retorno del acceso). Esto mira el árbol entero, para
 * que no dependa de acordarse de cada pantalla.
 *
 * QUÉ ES «JUNTO A». La frase sola no es el defecto: «si vuelve a pasar, avisa a
 * quien administra tu institución» habla de un fallo, no de quién concede nada.
 * El defecto es decirla en el MISMO TEXTO que habla de acceso, membresía,
 * vinculación o pertenencia. Y «el mismo texto» es un literal entero —unidos
 * los que se concatenan con `+`— o un bloque de texto de JSX; no una línea: un
 * mensaje partido en dos líneas sigue siendo un mensaje.
 *
 * Los comentarios no cuentan: se vigila lo que lee una persona en pantalla.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SRC = resolve(__dirname, '..');

const QUIEN_YA_NO_LO_DA = /administra tu instituci[oó]n|un gestor de tu organizaci[oó]n/i;
const HABLA_DE_CONCEDER = /\bacceso\b|membres[ií]a|vincul|pertene[cz]/i;

/**
 * Los textos de un fuente: cada literal entero y, de lo que queda fuera de los
 * literales, cada bloque entre etiquetas (el texto de JSX). Sin comentarios.
 *
 * Recorre el fuente carácter a carácter en vez de quitar comentarios con una
 * expresión regular: `accept="image/*"` abre un «comentario» para una regular,
 * que se traga el fichero hasta el siguiente cierre y esconde lo que hubiera en
 * medio. Aquí un `/*` dentro de un literal es parte del literal.
 */
function textosDe(fuente: string): string[] {
  const literales: string[] = [];
  let resto = '';
  /** Código visto desde el último literal: si es sólo `+`, el siguiente se le une. */
  let entre: string | null = null;
  let i = 0;
  while (i < fuente.length) {
    const c = fuente.charAt(i);
    const d = fuente.charAt(i + 1);
    if (c === '/' && d === '/') {
      while (i < fuente.length && fuente.charAt(i) !== '\n') i += 1;
      continue;
    }
    if (c === '/' && d === '*') {
      const fin = fuente.indexOf('*/', i + 2);
      i = fin === -1 ? fuente.length : fin + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      let texto = '';
      // Las comillas simples y dobles no cruzan de línea; la plantilla sí.
      while (j < fuente.length && fuente.charAt(j) !== c && (c === '`' || fuente.charAt(j) !== '\n')) {
        if (fuente.charAt(j) === '\\') {
          texto += fuente.charAt(j + 1);
          j += 2;
          continue;
        }
        texto += fuente.charAt(j);
        j += 1;
      }
      // Unido con `+` al anterior: es el mismo mensaje.
      const anterior = entre !== null && entre.trim() === '+' ? (literales.pop() ?? '') : '';
      literales.push(anterior + texto);
      entre = '';
      resto += ' ';
      i = j + 1;
      continue;
    }
    if (entre !== null) entre += c;
    resto += c;
    i += 1;
  }
  return [...literales, ...resto.split(/[<>]/)].map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Los textos de un fuente que nombran a quien ya no lo da, hablando de conceder. */
const infractoresDe = (fuente: string) =>
  textosDe(fuente).filter((t) => QUIEN_YA_NO_LO_DA.test(t) && HABLA_DE_CONCEDER.test(t));

const FUENTES = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map((r) => ({ relativa: r.replace(/\\/g, '/'), absoluta: join(SRC, r) }))
  .filter(({ relativa }) => /\.tsx?$/.test(relativa))
  .filter(({ relativa }) => !/\.test\.tsx?$/.test(relativa) && !relativa.startsWith('__tests__/'))
  .map((f) => ({
    ...f,
    /*
     * La ruta sale de listar el árbol, así que el aviso de
     * `detect-non-literal-fs-filename` es inevitable y se calla aquí, como en
     * `conversion-retirada.test.ts`: sólo se leen fuentes de este paquete.
     */
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    fuente: readFileSync(f.absoluta, 'utf8'),
  }));

describe('L-196 · ningún texto manda a pedir acceso a quien ya no lo da', () => {
  it('se leyó el árbol de la web, con las pantallas donde vivía el defecto', () => {
    // Sin esto, un SRC mal resuelto dejaría la prueba de abajo en verde sin mirar nada.
    expect(FUENTES.length).toBeGreaterThan(100);
    const rutas = FUENTES.map((f) => f.relativa);
    expect(rutas).toContain('app/login/motivos.ts');
    expect(rutas).toContain('app/auth/callback/page.tsx');
    expect(rutas).toContain('app/contexto/page.tsx');
    expect(rutas).toContain('components/ContextSwitcher.tsx');
  });

  it('nadie dice «administra tu institución» ni «un gestor de tu organización» junto a acceso, membresía, vinculación o pertenencia', () => {
    const infractores = FUENTES.flatMap((f) => infractoresDe(f.fuente).map((texto) => `${f.relativa}: ${texto}`));
    expect(infractores).toEqual([]);
  });

  /*
   * Lo que queda, a sabiendas: avisos de un FALLO («si vuelve a pasar, avisa
   * a…») que no hablan de conceder nada. Si también deben apuntar a la
   * administración de la plataforma es otra decisión, y no se toma aquí. Se
   * cuentan para que no crezcan sin que nadie lo vea; que bajen no rompe nada.
   */
  it('lo que queda nombrando a «quien administra tu institución» son avisos de fallo, y no crecen', () => {
    const quedan = FUENTES.flatMap((f) =>
      textosDe(f.fuente)
        .filter((t) => QUIEN_YA_NO_LO_DA.test(t))
        .map((texto) => ({ fichero: f.relativa, texto })),
    );
    expect([...new Set(quedan.map((q) => q.fichero))].filter((f) => f !== 'app/login/motivos.ts')).toEqual([]);
    expect(quedan.length).toBeLessThanOrEqual(3);
    for (const { texto } of quedan) expect(texto).toMatch(/avisa a quien administra tu institución/);
  });
});

/*
 * El control del propio detector. Un «cero infractores» sólo vale si el
 * detector ve lo que dice ver: cada forma en que el texto puede estar escrito,
 * y cada cosa que NO debe contar.
 */
describe('L-196 · el detector ve lo que dice ver', () => {
  it.each([
    {
      forma: 'un literal de una línea',
      fuente: `const m = 'Nadie te ha dado acceso aún. Pídeselo a quien administra tu institución.';`,
    },
    {
      forma: 'dos literales unidos con + en líneas distintas',
      fuente: `const m =\n  "Tu cuenta todavía no pertenece a ninguna organización. " +\n  "Pide a quien administra tu institución que te ayude.";`,
    },
    {
      forma: 'una plantilla de varias líneas',
      fuente: 'const m = `Para la vinculación,\n  escribe a quien administra tu institución.`;',
    },
    {
      forma: 'texto de JSX partido en dos líneas',
      fuente: `<p>\n  No tienes organizaciones asignadas. Pide acceso a un\n  gestor de tu organización.\n</p>`,
    },
    {
      forma: 'un atributo de JSX',
      fuente: `<Aviso texto="Tu membresía la da quien administra tu institución." />`,
    },
  ])('lo caza en $forma', ({ fuente }) => {
    expect(infractoresDe(fuente)).toHaveLength(1);
  });

  it.each([
    {
      caso: 'la frase en un comentario de bloque',
      fuente: `/* Antes decía: pide acceso a quien administra tu institución. */\nconst m = 'Pide acceso a quien administra la plataforma.';`,
    },
    {
      caso: 'la frase en un comentario de línea',
      fuente: `// pide acceso a un gestor de tu organización\nconst m = 'Pide acceso a quien administra la plataforma.';`,
    },
    {
      caso: 'la frase sin hablar de conceder nada',
      fuente: `const m = 'Vuelve a intentarlo. Si sigue ocurriendo, avisa a quien administra tu institución.';`,
    },
    {
      caso: 'la palabra «acceso» en OTRO texto (el título) y la frase en el mensaje',
      fuente: `const a = {\n  titulo: 'El acceso no se completó',\n  mensaje: 'Si sigue ocurriendo, avisa a quien administra tu institución.',\n};`,
    },
    {
      caso: 'un `/*` dentro de un literal, que no abre comentario',
      fuente: `const tipos = 'image/*';\nconst m = 'Pide acceso a quien administra la plataforma.'; /* fin */`,
    },
  ])('no cuenta $caso', ({ fuente }) => {
    expect(infractoresDe(fuente)).toEqual([]);
  });

  it('y un `/*` dentro de un literal no esconde lo que viene después', () => {
    const fuente = `const tipos = 'image/*';\nconst m = 'Pide acceso a quien administra tu institución.';\n/* fin */`;
    expect(infractoresDe(fuente)).toHaveLength(1);
  });
});
