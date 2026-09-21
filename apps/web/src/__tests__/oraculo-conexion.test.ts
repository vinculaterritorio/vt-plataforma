/**
 * A qué base mira el oráculo de las pruebas de navegador.
 *
 * Esto existe por una corrida perdida el 21-09-2026: el oráculo llevaba dos
 * constantes —`vt_postgres` y `vt_dev`— mientras la aplicación leía
 * `DATABASE_URL`, que apuntaba a `vt_ci` en el puerto 55433. El contenedor de
 * las constantes llevaba tres días apagado, así que la primera prueba del mapa
 * murió con «container is not running» DENTRO de una aserción de pantalla. El
 * fallo no se parecía a su causa, y el producto estaba bien.
 *
 * `resolverConexion` es pura a propósito: recibe el entorno y la función que
 * pregunta a docker quién publica un puerto. Así se puede probar el lado que
 * debe pasar y el que debe fallar sin docker y sin base.
 */
import { describe, expect, it } from 'vitest';
import { resolverConexion } from '../../e2e/oraculo';

const nadiePublica = () => null;
const publicaSiempre = (puerto: string) => `contenedor-del-${puerto}`;

describe('resolverConexion · el oráculo sigue a la aplicación', () => {
  it('saca la base y el contenedor de DATABASE_URL, sin que nadie exporte nada', () => {
    const c = resolverConexion(
      { DATABASE_URL: 'postgresql://postgres:x@127.0.0.1:55433/vt_ci' },
      publicaSiempre,
    );

    expect(c.binario).toBe('docker');
    expect(c.previos).toEqual([
      'exec',
      'contenedor-del-55433',
      'psql',
      '-U',
      'postgres',
      '-d',
      'vt_ci',
    ]);
  });

  it('sin puerto en la URL usa el 5432, que es el que PostgreSQL publica por omisión', () => {
    const visto: string[] = [];
    resolverConexion({ DATABASE_URL: 'postgresql://postgres:x@db/vt_dev' }, (p) => {
      visto.push(p);
      return 'el-de-siempre';
    });

    expect(visto).toEqual(['5432']);
  });

  it('VT_PSQL manda sobre todo: es el camino de CI, donde no hay contenedor', () => {
    const c = resolverConexion(
      {
        VT_PSQL: 'psql postgresql://postgres:x@127.0.0.1:5432/vt_ci',
        DATABASE_URL: 'postgresql://postgres:x@127.0.0.1:55433/otra',
      },
      nadiePublica,
    );

    expect(c.binario).toBe('psql');
    expect(c.previos).toEqual(['postgresql://postgres:x@127.0.0.1:5432/vt_ci']);
  });

  it('los overrides a mano ganan a lo derivado, para el día que haya que mirar otra', () => {
    const c = resolverConexion(
      {
        DATABASE_URL: 'postgresql://postgres:x@127.0.0.1:55433/vt_ci',
        VT_PG_BASE: 'vt_dev',
        VT_PG_CONTENEDOR: 'vt_postgres',
      },
      nadiePublica,
    );

    expect(c.previos).toContain('vt_dev');
    expect(c.previos).toContain('vt_postgres');
  });

  /*
   * El lado que debe fallar. Sin esto, un `resolverConexion` que devolviera
   * siempre `vt_dev` pasaría las cuatro de arriba: son justo el caso en que hay
   * respuesta. Lo que costó la corrida perdida no fue una respuesta mala, fue
   * una respuesta por omisión donde tenía que haber un error.
   */
  describe('y cuando no puede resolver, LANZA en vez de irse a una por omisión', () => {
    it('sin DATABASE_URL y sin VT_PG_BASE no se inventa una base', () => {
      expect(() => resolverConexion({}, publicaSiempre)).toThrow(/NO SABE A QUÉ BASE MIRAR/);
    });

    it('con la URL ilegible tampoco', () => {
      expect(() =>
        resolverConexion({ DATABASE_URL: 'esto-no-es-una-url' }, publicaSiempre),
      ).toThrow(/NO SABE A QUÉ BASE MIRAR/);
    });

    it('si nadie publica ese puerto, lo dice con el puerto puesto', () => {
      expect(() =>
        resolverConexion(
          { DATABASE_URL: 'postgresql://postgres:x@127.0.0.1:55433/vt_ci' },
          nadiePublica,
        ),
      ).toThrow(/NO ENCUENTRA EL CONTENEDOR[\s\S]*55433/);
    });
  });
});
