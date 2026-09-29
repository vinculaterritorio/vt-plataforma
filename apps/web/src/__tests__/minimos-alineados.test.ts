// @vitest-environment node
/**
 * Los mínimos de longitud que la pantalla anuncia son los que el API impone (#274).
 *
 * Las pruebas de componente fijan que cada formulario lee su mínimo de
 * `@vt/contracts`. Ésta fija el otro lado: que los servicios del API comparen
 * contra LA MISMA constante y no contra un número escrito a mano. Si alguien
 * vuelve a escribir `title.length < 3` en el servicio, el API y la pantalla
 * quedan otra vez con dos números, y uno de los dos acabará cambiando solo.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const KNOWLEDGE = resolve(__dirname, '../../../api/src/modules/knowledge/knowledge.service.ts');
const TRAINING = resolve(__dirname, '../../../api/src/modules/training/training.service.ts');

const FUENTE = {
  knowledge: readFileSync(KNOWLEDGE, 'utf8'),
  training: readFileSync(TRAINING, 'utf8'),
} as const;

/** Los nombres que el servicio importa de `@vt/contracts`. */
const importados = (fuente: string) =>
  [...fuente.matchAll(/import \{([^}]*)\} from "@vt\/contracts"/g)]
    .flatMap((m) => m[1]!.split(','))
    .map((n) => n.trim())
    .filter(Boolean);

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
];

describe('#274 · el API mide con la constante compartida', () => {
  for (const { servicio, constante, mensaje } of CASOS) {
    it(`${constante} en ${servicio}.service.ts`, () => {
      const fuente = FUENTE[servicio];
      // Se lee el servicio de verdad: si la ruta o el mensaje se movieran, esto lo dice.
      expect(fuente).toContain(mensaje);
      expect(importados(fuente)).toContain(constante);
      expect(fuente).toContain(`.length < ${constante}`);
    });
  }

  it('ningún título ni nombre de esos servicios se mide contra un número escrito a mano', () => {
    const aMano = Object.entries(FUENTE).flatMap(([s, texto]) =>
      texto
        .split('\n')
        .filter((l) => /\b(?:title|label)\.length\s*<\s*\d/.test(l))
        .map((l) => `${s}: ${l.trim()}`),
    );
    expect(aMano).toEqual([]);
  });
});
