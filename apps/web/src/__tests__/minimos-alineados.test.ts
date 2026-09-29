// @vitest-environment node
/**
 * Los mínimos de longitud que la pantalla anuncia son los que el API impone (#274, #277).
 *
 * Las pruebas de componente fijan que cada formulario lee su mínimo de
 * `@vt/contracts`. Ésta fija el otro lado: que los servicios del API comparen
 * contra LA MISMA constante y no contra un número escrito a mano. Si alguien
 * vuelve a escribir `title.length < 3` en el servicio, el API y la pantalla
 * quedan otra vez con dos números, y uno de los dos acabará cambiando solo.
 *
 * #277 amplió el universo a funding.service.ts (`exigirNombre` y `agregarItem`,
 * que eran `v.length < 3` y `label.length < 3`) y a las pantallas que los
 * anuncian, y endureció la regla del número suelto: ya no mira sólo `title` y
 * `label`, sino cualquier `.length <` contra un literal en estos ficheros.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/*
 * Un solo sitio que lee del disco. Las rutas se arman con `resolve` a partir de
 * literales de este fichero, así que el aviso de
 * `detect-non-literal-fs-filename` no tiene arreglo y se calla aquí, como en
 * `conversion-retirada.test.ts`: sólo se leen fuentes del propio repositorio.
 */
const leer = (ruta: string) =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  readFileSync(ruta, 'utf8');
const API = (ruta: string) => leer(resolve(__dirname, '../../../api/src/modules', ruta));
const WEB = (ruta: string) => leer(resolve(__dirname, '..', ruta));

const FUENTE = {
  knowledge: API('knowledge/knowledge.service.ts'),
  training: API('training/training.service.ts'),
  funding: API('funding/funding.service.ts'),
} as const;

/** Las pantallas que anuncian esos mínimos, con la constante que deben leer. */
const PANTALLAS: Array<{ ruta: string; constantes: string[] }> = [
  { ruta: 'components/KnowledgeRepository.tsx', constantes: ['MIN_TITULO_ACTIVO'] },
  { ruta: 'components/TrainingGaps.tsx', constantes: ['MIN_TITULO_BRECHA', 'MIN_TITULO_GRUPO'] },
  {
    ruta: 'components/TrainingOffers.tsx',
    constantes: ['MIN_TITULO_OFERTA', 'MIN_NOMBRE_INSCRIPCION'],
  },
  { ruta: 'components/FundingChecklist.tsx', constantes: ['MIN_ETIQUETA_ITEM_POSTULACION'] },
  { ruta: 'app/(protected)/funding/page.tsx', constantes: ['MIN_NOMBRE_FINANCIAMIENTO'] },
];

/** Los nombres que el fichero importa de `@vt/contracts` (comillas simples o dobles). */
const importados = (fuente: string) =>
  [...fuente.matchAll(/import \{([^}]*)\} from ["']@vt\/contracts["']/g)]
    .flatMap((m) => m[1]!.split(','))
    .map((n) => n.trim())
    .filter(Boolean);

/**
 * Una comparación de longitud contra un número escrito a mano: `x.length < 3`,
 * `x.trim().length <= 2`. `> 0` no cuenta: es «no vacío», no un mínimo de
 * contrato, y aparece en listas (`condiciones.length > 0`).
 */
const NUMERO_SUELTO = /\.length\s*<=?\s*\d/;
/** Un mínimo declarado localmente con su número: `const MIN_ETIQUETA = 3;`. */
const MINIMO_LOCAL = /\bconst\s+MIN_[A-Z_]+\s*=\s*\d/;

const CASOS: Array<{ servicio: keyof typeof FUENTE; constante: string; mensaje: string }> = [
  { servicio: 'knowledge', constante: 'MIN_TITULO_ACTIVO', mensaje: 'El activo necesita un título' },
  { servicio: 'training', constante: 'MIN_TITULO_BRECHA', mensaje: 'La brecha necesita un título' },
  { servicio: 'training', constante: 'MIN_TITULO_GRUPO', mensaje: 'El grupo necesita un título' },
  { servicio: 'training', constante: 'MIN_TITULO_OFERTA', mensaje: 'La oferta necesita un título' },
  {
    servicio: 'training',
    constante: 'MIN_NOMBRE_INSCRIPCION',
    mensaje: 'a nombre de quién va la inscripción',
  },
  {
    servicio: 'funding',
    constante: 'MIN_NOMBRE_FINANCIAMIENTO',
    mensaje: 'necesita un nombre de al menos ${MIN_NOMBRE_FINANCIAMIENTO} caracteres',
  },
  {
    servicio: 'funding',
    constante: 'MIN_ETIQUETA_ITEM_POSTULACION',
    mensaje: 'El ítem necesita un nombre de al menos ${MIN_ETIQUETA_ITEM_POSTULACION} caracteres',
  },
];

describe('#274/#277 · el API mide con la constante compartida', () => {
  for (const { servicio, constante, mensaje } of CASOS) {
    it(`${constante} en ${servicio}.service.ts`, () => {
      const fuente = FUENTE[servicio];
      // Se lee el servicio de verdad: si la ruta o el mensaje se movieran, esto lo dice.
      expect(fuente).toContain(mensaje);
      expect(importados(fuente)).toContain(constante);
      expect(fuente).toContain(`.length < ${constante}`);
    });
  }

  it('ninguna longitud de esos servicios se mide contra un número escrito a mano', () => {
    const aMano = Object.entries(FUENTE).flatMap(([s, texto]) =>
      texto
        .split('\n')
        .filter((l) => NUMERO_SUELTO.test(l))
        .map((l) => `${s}: ${l.trim()}`),
    );
    expect(aMano).toEqual([]);
  });
});

describe('#277 · la pantalla lee el mismo número, no uno propio', () => {
  for (const { ruta, constantes } of PANTALLAS) {
    it(`${ruta} importa ${constantes.join(', ')} y no escribe un mínimo a mano`, () => {
      const texto = WEB(ruta);
      for (const c of constantes) expect(importados(texto)).toContain(c);
      const aMano = texto
        .split('\n')
        .filter((l) => NUMERO_SUELTO.test(l) || MINIMO_LOCAL.test(l))
        .map((l) => l.trim());
      expect(aMano).toEqual([]);
    });
  }
});

describe('#277 · la regla del número suelto muerde', () => {
  // Sin esto, un regex roto (que no casa nada) dejaría la suite en verde.
  it.each([
    'if (v.length < 3) validacion("…");',
    'if (label.length <3) validacion("…");',
    'disabled={etiqueta.trim().length <= 2}',
  ])('detecta «%s»', (linea) => {
    expect(NUMERO_SUELTO.test(linea)).toBe(true);
  });
  it('detecta un mínimo declarado con su número', () => {
    expect(MINIMO_LOCAL.test('const MIN_ETIQUETA = 3;')).toBe(true);
  });
  it.each(['if (v.length < MIN_NOMBRE_FINANCIAMIENTO) {', 'condiciones.length > 0'])(
    'no confunde «%s» con un número suelto',
    (linea) => {
      expect(NUMERO_SUELTO.test(linea)).toBe(false);
    },
  );
});
