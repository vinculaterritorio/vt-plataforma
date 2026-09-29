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
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WEB = resolve(__dirname, '../..');
const APP = join(WEB, 'src', 'app');

function archivos(dir: string): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    if (nombre === 'node_modules' || nombre === '.next') continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...archivos(ruta));
    else if (/\.(tsx?|mjs|js)$/.test(nombre)) salida.push(ruta);
  }
  return salida;
}

describe('la pantalla /conversion está retirada (#272)', () => {
  it('no existe ninguna ruta de app que termine en /conversion', () => {
    const rutas = archivos(APP)
      .filter((f) => /[\\/]page\.tsx$/.test(f))
      .map((f) => f.slice(APP.length).replace(/\\/g, '/'));
    // Se leyó algo: sin esto, un APP mal resuelto pasaría en verde.
    expect(rutas.length).toBeGreaterThan(10);
    expect(rutas.filter((r) => /\/conversion\/page\.tsx$/.test(r))).toEqual([]);
    expect(existsSync(join(APP, '(protected)', 'conversion'))).toBe(false);
  });

  it('nadie del front ni de e2e navega a "/conversion"', () => {
    const fuentes = [...archivos(join(WEB, 'src')), ...archivos(join(WEB, 'e2e'))].filter(
      (f) => !f.endsWith('conversion-retirada.test.ts'),
    );
    const mencionan = fuentes.filter((f) =>
      /["'`]\/conversion(["'`?/#]|$)/m.test(readFileSync(f, 'utf8')),
    );
    expect(mencionan).toEqual([]);
  });

  it('la conversión real sigue en la ficha de la necesidad', () => {
    const ficha = readFileSync(join(APP, '(protected)', 'needs', '[id]', 'page.tsx'), 'utf8');
    expect(ficha).toContain('convertNeedToChallenge');
    const servicio = readFileSync(join(WEB, 'src', 'services', 'needs.ts'), 'utf8');
    expect(servicio).toMatch(/actions\/convert/);
  });
});
