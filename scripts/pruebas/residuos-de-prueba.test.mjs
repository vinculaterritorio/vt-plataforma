/** #404: el guion de residuos aplica la MISMA regla que VT-SEC-SDLC-001. Sin base. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CORPUS_PERSONAS, CORPUS_ORGS, MARCA_DE_ARNES, residuos } from '../residuos-de-prueba.mjs';

const CASO = readFileSync(
  new URL('../../apps/api/src/aceptacion/seguridad-datos-archivos-privacidad.test.ts', import.meta.url),
  'utf8',
);

/** El literal de `new Set([...])` que sigue a `const <nombre> =` en el caso de aceptación. */
function conjuntoDelCaso(nombre) {
  const m = CASO.match(new RegExp(`const ${nombre} = new Set\\(\\[([\\s\\S]*?)\\]\\)`));
  assert.ok(m, `el caso de aceptación ya no declara ${nombre} como new Set([...]): revisa la copia`);
  return [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
}

test('los conjuntos del corpus son los del caso de aceptación, ni uno más ni uno menos', () => {
  assert.deepEqual([...CORPUS_PERSONAS].sort(), conjuntoDelCaso('CORPUS_PERSONAS').sort());
  assert.deepEqual([...CORPUS_ORGS].sort(), conjuntoDelCaso('CORPUS_ORGS').sort());
});

test('la marca de arnés es la misma expresión que la del caso de aceptación', () => {
  const m = CASO.match(/const MARCA_DE_ARNES = \/(.+)\/;/);
  assert.ok(m, 'el caso de aceptación ya no declara MARCA_DE_ARNES como literal');
  assert.equal(MARCA_DE_ARNES.source, m[1]);
});

test('corpus y fixtures con marca no son residuo; lo demás sí, con su id', () => {
  const r = residuos(
    [
      { id: 'p1', nombre: 'María Fuentes' },
      { id: 'p2', nombre: 'qa-spec-abc123 María' },
      { id: 'p3', nombre: 'María Fuentes (Fixture)' },
      { id: 'p4', nombre: 'Gestor No Universitario' },
    ],
    [
      { id: 'o1', nombre: 'Universidad del Biobío' },
      { id: 'o2', nombre: 'zz-duplicados-344-1705e63d secuencial' },
      { id: 'o3', nombre: 'Prueba #296 territorio' },
      { id: 'o4', nombre: 'CORFO Ñuble' },
    ],
  );
  assert.deepEqual(r.personas.map((f) => f.id), ['p3', 'p4']);
  assert.deepEqual(r.organizaciones.map((f) => f.id), ['o3', 'o4']);
});

test('una marca en mayúsculas, sin espacio detrás o de un solo carácter no es de arnés', () => {
  const r = residuos(
    [
      { id: 'a', nombre: 'ZZ Prueba duplicados 344' },
      { id: 'b', nombre: 'qa-spec-abc' },
      { id: 'c', nombre: 'q nombre' },
    ],
    [],
  );
  assert.deepEqual(r.personas.map((f) => f.id), ['a', 'b', 'c']);
});
