/**
 * La suite SQL del relleno de la 0091 prueba EL relleno de la 0091, no otro.
 *
 * `db/tests/m02-quien-edito-por-ultima-vez.sql` corre en la puerta sobre una
 * base ya migrada y entra por la entrada estándar: no puede leer el archivo de
 * la migración. Por eso lleva COPIADAS sus dos piezas —el relleno de
 * `capability.last_edited_by` y la verificación contra la bitácora—, entre las
 * marcas `-- >>> 0091:<pieza>` y `-- <<< 0091:<pieza>`, y las ejecuta sobre
 * filas plantadas.
 *
 * Una copia sólo vale si es idéntica. Esto lo comprueba, byte a byte (sin contar
 * el fin de línea, que en Windows cambia al sacar el archivo). La migración no
 * se edita una vez aplicada, así que lo que esta prueba vigila en la práctica
 * es la copia: quien «arregle» la suite tocando el SQL copiado deja de probar
 * lo que corre en producción, y aquí se pone rojo.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const leer = (relativa) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

const MIGRACION = '../../db/migrations/0091_quien_edito_por_ultima_vez_una_capacidad.sql';
const SUITE = '../../db/tests/m02-quien-edito-por-ultima-vez.sql';

/** El texto entre las dos marcas de una pieza. Exige que cada marca esté una sola vez. */
export function pieza(texto, nombre, donde) {
  const abre = `-- >>> 0091:${nombre}\n`;
  const cierra = `\n-- <<< 0091:${nombre}\n`;
  const desde = texto.indexOf(abre);
  assert.ok(desde >= 0, `${donde}: falta la marca «-- >>> 0091:${nombre}»`);
  assert.equal(texto.indexOf(abre, desde + 1), -1, `${donde}: la marca de apertura de «${nombre}» está repetida`);
  const hasta = texto.indexOf(cierra, desde);
  assert.ok(hasta > desde, `${donde}: falta la marca «-- <<< 0091:${nombre}» después de la de apertura`);
  assert.equal(texto.indexOf(cierra, hasta + 1), -1, `${donde}: la marca de cierre de «${nombre}» está repetida`);
  return texto.slice(desde + abre.length, hasta);
}

for (const nombre of ['relleno', 'verificacion']) {
  test(`la pieza «${nombre}» de la suite es la de la migración 0091, byte a byte`, () => {
    const deLaMigracion = pieza(leer(MIGRACION), nombre, 'la migración');
    const deLaSuite = pieza(leer(SUITE), nombre, 'la suite');
    assert.equal(deLaSuite, deLaMigracion);
  });
}

test('las piezas no son un cascarón: el relleno escribe la columna leyendo la bitácora, y la verificación aborta', () => {
  const migracion = leer(MIGRACION);
  const relleno = pieza(migracion, 'relleno', 'la migración');
  assert.match(relleno, /UPDATE capability c\s+SET last_edited_by/);
  assert.match(relleno, /FROM audit_event e/);
  assert.match(relleno, /'CapabilityUpdated'/);
  // El orden es el de ESCRITURA: `occurred_at` es la hora de inicio de la
  // transacción y puede dejar al revés dos ediciones solapadas.
  assert.match(relleno, /ORDER BY e\.organization_id, e\.subject_id, e\.id DESC/);
  assert.doesNotMatch(relleno, /occurred_at/);

  const verificacion = pieza(migracion, 'verificacion', 'la migración');
  assert.match(verificacion, /RAISE EXCEPTION/);
  assert.match(verificacion, /FROM audit_event e/);
  assert.doesNotMatch(verificacion, /occurred_at/);
});

test('la suite EJECUTA las dos piezas, no sólo las lleva', () => {
  const suite = leer(SUITE);
  for (const nombre of ['relleno', 'verificacion']) {
    const usos = suite.match(new RegExp(`pg_temp\\.intenta\\(\\(SELECT sql FROM pieza_0091 WHERE nombre = '${nombre}'\\)\\)`, 'g')) ?? [];
    assert.ok(usos.length >= 2, `la suite debería ejecutar «${nombre}» al menos dos veces (el lado que pasa y el que falla); lo hace ${usos.length}`);
  }
});

test('el extractor distingue una copia cambiada de una idéntica', () => {
  const original = 'antes\n-- >>> 0091:relleno\nUPDATE a SET b = 1;\n-- <<< 0091:relleno\ndespués\n';
  assert.equal(pieza(original, 'relleno', 'x'), 'UPDATE a SET b = 1;');
  const cambiada = original.replace('b = 1', 'b = 2');
  assert.notEqual(pieza(cambiada, 'relleno', 'x'), pieza(original, 'relleno', 'x'));
  assert.throws(() => pieza('sin marcas', 'relleno', 'x'), /falta la marca/);
  assert.throws(() => pieza(original + original, 'relleno', 'x'), /repetida/);
});
