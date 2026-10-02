// @vitest-environment node
/**
 * #311 — toda carga pasa por `<Cargando>`. Control ESTÁTICO.
 *
 * `Cargando` lleva `role="status"` y texto visible, y su contrato está en
 * `Cargando.test.tsx`. Lo que ninguna prueba vigilaba es que las pantallas lo
 * USEN: el 02-10-2026, con 59 usos ya migrados, quedaban doce estados de carga
 * escritos a mano y mudos para un lector de pantalla —`<div>Cargando
 * personas…</div>`, `{cargando ? 'Cargando…' : 'Sin documentos adjuntos.'}`,
 * «Consultando…», «Buscando…»—. Nadie los veía porque las tablas de
 * `fallo-no-es-vacio.*` sólo miden los componentes que alguien apuntó en ellas.
 *
 * Esto lee las fuentes: un texto de espera («Cargando…», «Buscando…»,
 * «Consultando…», «Verificando…», «Subiendo…», «Leyendo…», «Loading…») que no
 * esté dentro de `<Cargando>…</Cargando>` pone la prueba en rojo, diga lo que
 * diga la tabla. Las excepciones son pocas, van con su motivo, y una que sobre
 * también falla: la lista no puede quedarse vieja.
 *
 * No cubre los rótulos de un botón mientras su acción corre («Guardando…»,
 * «Asignando…»): eso es el `loading` del botón, no una consulta en vuelo.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative, join } from 'node:path';

const RAIZ = resolve(__dirname, '..');

/* Sólo se leen fuentes del propio repositorio, con rutas armadas aquí. */
const leer = (ruta: string) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(ruta, 'utf8');

function fuentes(dir: string): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (statSync(p).isDirectory()) return n === '__tests__' ? [] : fuentes(p);
    return /\.tsx$/.test(n) && !/\.test\.tsx$/.test(n) ? [p] : [];
  });
}

/** Sustituye por espacios sin mover los saltos de línea: las líneas siguen contando igual. */
const enBlanco = (trozo: string) => trozo.replace(/[^\n]/g, ' ');

/**
 * Un texto de espera: la palabra, y detrás puntos suspensivos o más palabras.
 * Así `import { Cargando }`, `Cargando,` o `<Cargando />` no casan.
 */
const ESPERA =
  /(?:>|['"`]|^)[ \t]*((?:Cargando|Buscando|Consultando|Verificando|Subiendo|Leyendo|Loading)(?:…|\.\.\.|[ \t]+[a-záéíóúñ])[^<>{}'"`\n]*)/gm;

interface TextoSuelto {
  linea: number;
  texto: string;
  /** Posición en el fichero, para mirar qué tiene alrededor. */
  en: number;
}

/** Los textos de espera de un fichero que NO están dentro de `<Cargando>`. */
function textosDeEsperaSueltos(fuente: string): TextoSuelto[] {
  const limpio = fuente
    .replace(/\r\n/g, '\n')
    // Los comentarios hablan de «Cargando…» a menudo, y no pintan nada.
    .replace(/\/\*[\s\S]*?\*\//g, enBlanco)
    .replace(/(^|\s)\/\/[^\n]*/g, (todo, antes: string) => antes + enBlanco(todo.slice(antes.length)))
    // Lo que va dentro del componente es justo lo que se quiere.
    .replace(/<Cargando\b[^>]*>[\s\S]*?<\/Cargando>/g, enBlanco);

  return [...limpio.matchAll(ESPERA)].map((m) => {
    const en = (m.index ?? 0) + m[0].indexOf(m[1]!);
    return { linea: limpio.slice(0, en).split('\n').length, texto: m[1]!.trim(), en };
  });
}

interface Excepcion {
  texto: string;
  /** Cuántas veces aparece en el fichero. */
  veces: number;
  /** `true`: el elemento es una región de estado por su cuenta, y se comprueba. */
  estadoPropio: boolean;
  porque: string;
}

/** Fichero (relativo a `src`, con `/`) → lo que se admite fuera de `<Cargando>`. */
const EXCEPCIONES: Record<string, Excepcion[]> = {
  'app/contexto/page.tsx': [
    {
      texto: 'Cargando tus contextos.',
      veces: 2,
      estadoPropio: true,
      porque:
        'Pantalla fuera del shell: el texto va en la tarjeta de `contexto/page.module.css`, con su `role="status"` propio.',
    },
  ],
  'components/ContextSwitcher.tsx': [
    {
      texto: 'Cargando tus contextos…',
      veces: 1,
      estadoPropio: true,
      porque:
        'Vive dentro del desplegable de contextos, con la clase de sus pistas, y ya es `role="status"`.',
    },
  ],
  'app/auth/callback/page.tsx': [
    {
      texto: 'Verificando tu acceso',
      veces: 1,
      estadoPropio: true,
      porque:
        'Es el `<h1>` de la pantalla de retorno; quien anuncia la espera es el `<p role="status">` de debajo.',
    },
  ],
  'components/NeedForm.tsx': [
    {
      texto: 'Subiendo…',
      veces: 1,
      estadoPropio: false,
      porque:
        'Rótulo del botón «Adjuntar archivo» mientras sube: es el estado de una acción, no una consulta en vuelo.',
    },
  ],
};

const rel = (p: string) => relative(RAIZ, p).split('\\').join('/');
/** `Cargando.tsx` es el componente: su texto por defecto es el contrato. */
const FICHEROS = fuentes(RAIZ).filter((p) => rel(p) !== 'components/Cargando.tsx');

describe('#311 · el detector muerde (si esto falla, lo de abajo no mide nada)', () => {
  it.each([
    ['un <div> con el texto a pelo', '<div className={s.loading}>Cargando personas…</div>', 1],
    ['un literal en una ternaria', "{x ? 'Cargando…' : 'Sin documentos adjuntos.'}", 1],
    ['el texto en su propia línea', '<p role="status">\n  Cargando tus contextos.\n</p>', 1],
    ['otra palabra de espera', '<p className={s.dato}>Consultando…</p>', 1],
    ['dentro de <Cargando>', '<Cargando>Cargando personas…</Cargando>', 0],
    ['dentro de <Cargando>, en varias líneas', '<Cargando variante="linea">\n  Buscando…\n</Cargando>', 0],
    ['<Cargando /> sin hijos y su import', "import { Cargando } from './Cargando';\nreturn <Cargando />;", 0],
    ['un comentario', '/* antes decía <div>Cargando…</div> */\n// Cargando personas…\nconst a = 1;', 0],
    ['una variable de estado', 'const [cargandoDetalle, setCargandoDetalle] = useState(false);', 0],
  ])('%s → %i', (_nombre, fuente, esperados) => {
    expect(textosDeEsperaSueltos(fuente as string)).toHaveLength(esperados as number);
  });
});

describe('#311 · toda carga pasa por <Cargando>', () => {
  it('se leyeron las fuentes, y <Cargando> se usa de verdad', () => {
    expect(FICHEROS.length, 'no se leyeron fuentes de src').toBeGreaterThan(80);
    const usos = FICHEROS.reduce((n, p) => n + (leer(p).match(/<Cargando\b/g) ?? []).length, 0);
    // 59 antes de este cambio. Si baja, alguien volvió a escribirlos a mano.
    expect(usos).toBeGreaterThanOrEqual(59);
  });

  it('ningún texto de espera fuera de <Cargando>, salvo las excepciones escritas', () => {
    const sueltos = FICHEROS.flatMap((p) => {
      const admitidos = (EXCEPCIONES[rel(p)] ?? []).map((e) => e.texto);
      return textosDeEsperaSueltos(leer(p))
        .filter((t) => !admitidos.includes(t.texto))
        .map((t) => `${rel(p)}:${t.linea} «${t.texto}»`);
    });
    expect(
      sueltos,
      'estado de carga sin role="status": pásalo a <Cargando> (o a <Cargando variante="linea"> dentro de una fila)',
    ).toEqual([]);
  });

  it.each(
    Object.entries(EXCEPCIONES).flatMap(([fichero, lista]) =>
      lista.map((e) => [fichero, e] as const),
    ),
  )('la excepción de %s sigue siendo cierta', (fichero, excepcion) => {
    const fuente = leer(join(RAIZ, fichero)).replace(/\r\n/g, '\n');
    const hallados = textosDeEsperaSueltos(fuente).filter((t) => t.texto === excepcion.texto);
    expect(hallados, 'excepción vieja: ese texto ya no está; bórrala de la lista').toHaveLength(
      excepcion.veces,
    );
    expect(excepcion.porque.trim().length, 'un motivo de una línea no es un motivo').toBeGreaterThan(40);
    if (!excepcion.estadoPropio) return;
    for (const h of hallados) {
      // La región de estado es el propio elemento o el hermano de al lado.
      const alrededor = fuente.slice(Math.max(0, h.en - 200), h.en + 260);
      expect(alrededor, `${fichero}:${h.linea} dice ser región de estado y no lo es`).toContain(
        'role="status"',
      );
    }
  });
});
