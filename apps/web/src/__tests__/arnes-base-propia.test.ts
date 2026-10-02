/**
 * #301: la suite de navegador no escribe en la base de uso.
 *
 * El 01-10-2026 dos corridas de e2e y las pruebas del API de otra sesión se
 * mezclaron sobre la misma base. `pnpm e2e` construye ahora una base propia;
 * esto comprueba la guardia que impide que Playwright, lanzado por otro camino,
 * acabe en la del `.env` sin decirlo.
 */
import { describe, it, expect } from 'vitest';
import { comprobarQueLaBaseEsDeLaSuite } from '../../e2e/arnes-listo';

const url = (base: string) => `postgresql://vt_app:clave-de-prueba@127.0.0.1:55432/${base}`;

describe('la guardia de base propia del arnés', () => {
  it('acepta la base de la suite y la que construye la puerta', () => {
    for (const base of ['vt_e2e', 'vt_e2e_sesion2', 'vt_ci', 'vt_ci_modulos']) {
      expect(() => comprobarQueLaBaseEsDeLaSuite({ DATABASE_URL: url(base) }), base).not.toThrow();
    }
  });

  it('se niega con la base de uso, sea cual sea su nombre, y sin DATABASE_URL', () => {
    for (const base of ['vt', 'vt_dev', 'vt_previa_20261001', 'postgres']) {
      expect(() => comprobarQueLaBaseEsDeLaSuite({ DATABASE_URL: url(base) }), base).toThrow(
        /NO CORRE CONTRA LA BASE DE USO/,
      );
    }
    // Sin la variable mandaría el `.env` de la raíz, que es la base de uso.
    expect(() => comprobarQueLaBaseEsDeLaSuite({})).toThrow(/pnpm e2e/);
    expect(() => comprobarQueLaBaseEsDeLaSuite({ DATABASE_URL: 'no es una url' })).toThrow(/BASE DE USO/);
  });

  it('el mensaje no enseña la contraseña', () => {
    try {
      comprobarQueLaBaseEsDeLaSuite({ DATABASE_URL: url('vt') });
      expect.unreachable('tenía que negarse');
    } catch (error) {
      expect((error as Error).message).not.toContain('clave-de-prueba');
      expect((error as Error).message).toContain('vt_app:***@');
    }
  });

  it('otra base sólo entra pidiéndolo por su nombre', () => {
    expect(() =>
      comprobarQueLaBaseEsDeLaSuite({ DATABASE_URL: url('vt_dev'), VT_E2E_BASE_AJENA: '1' }),
    ).not.toThrow();
  });
});
