// @vitest-environment node
/**
 * `/conversion` está retirada, y esto impide que vuelva sin que alguien lo decida (#272).
 *
 * Era una pantalla que no enlazaba nadie, con campos de sólo `placeholder` (sin
 * etiqueta visible), que pedía a la persona un «ID de necesidad» —un
 * identificador interno— y hacía `POST /challenges` con ese `needId`, que el API
 * ignora: el desafío nacía con `need_id NULL`, desvinculado de la necesidad que
 * decía convertir. Prometía algo que no hacía.
 *
 * La conversión de verdad vive en la ficha de la necesidad
 * (`needs/[id]/page.tsx` → `convertNeedToChallenge` → `POST
 * /needs/:id/actions/convert`), que sí vincula y sí registra.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WEB = resolve(__dirname, '../..');
const SRC = resolve(WEB, 'src');
const E2E = resolve(WEB, 'e2e');
const APP = resolve(SRC, 'app');
const RUTA_RETIRADA = resolve(APP, '(protected)', 'conversion');
const FICHA = resolve(APP, '(protected)', 'needs', '[id]', 'page.tsx');
const SERVICIO = resolve(SRC, 'services', 'needs.ts');
const ESTE = 'conversion-retirada.test.ts';

/** Los fuentes de un árbol ya listado, con su ruta relativa normalizada a `/`. */
const fuentesDe = (listado: string[], raiz: string, base: string) =>
  listado
    .map((r) => ({ r, n: r.replace(/\\/g, '/') }))
    .filter(({ n }) => /\.(tsx?|mjs|js)$/.test(n) && !n.includes('node_modules'))
    .map(({ r, n }) => ({ relativa: `${base}/${n}`, absoluta: join(raiz, r) }));

const FUENTES = [
  ...fuentesDe(readdirSync(SRC, { recursive: true, encoding: 'utf8' }), SRC, 'src'),
  ...fuentesDe(readdirSync(E2E, { recursive: true, encoding: 'utf8' }), E2E, 'e2e'),
].filter((f) => !f.relativa.endsWith(ESTE));

describe('la pantalla /conversion está retirada (#272)', () => {
  it('no existe ninguna ruta de app que termine en /conversion', () => {
    const paginas = FUENTES.filter((f) => /^src\/app\/.*\/page\.tsx$/.test(f.relativa));
    // Se leyó algo: sin esto, un SRC mal resuelto pasaría en verde.
    expect(paginas.length).toBeGreaterThan(10);
    expect(paginas.filter((f) => f.relativa.endsWith('/conversion/page.tsx'))).toEqual([]);
    expect(existsSync(RUTA_RETIRADA)).toBe(false);
  });

  it('nadie del front ni de e2e navega a "/conversion"', () => {
    const mencionan = FUENTES.filter((f) =>
      /*
       * La ruta sale de listar el árbol, así que el aviso de
       * `detect-non-literal-fs-filename` es inevitable y se calla aquí, como en
       * `e2e/oraculo.ts`: sólo se leen fuentes de este paquete.
       */
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      /["'`]\/conversion(["'`?/#]|$)/m.test(readFileSync(f.absoluta, 'utf8')),
    ).map((f) => f.relativa);
    expect(mencionan).toEqual([]);
  });

  it('la conversión real sigue en la ficha de la necesidad', () => {
    expect(readFileSync(FICHA, 'utf8')).toContain('convertNeedToChallenge');
    expect(readFileSync(SERVICIO, 'utf8')).toMatch(/actions\/convert/);
  });
});
