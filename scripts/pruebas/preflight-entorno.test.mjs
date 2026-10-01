/** LEARN-050: el veredicto del control previo. Sin red ni Docker: la lógica es pura. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { veredicto, evaluarCarga, evaluarEsquema, migracionesEnDisco, LISTO, NO_LISTO, NO_MEDIDO, TOPE_CONEXIONES_AJENAS, TOPE_CPU } from '../preflight-entorno.mjs';

const ok = (nombre) => ({ nombre, estado: LISTO, detalle: '' });

test('sólo LISTO permite probar; un NO LISTO manda sobre todo', () => {
  assert.equal(veredicto([ok('base'), ok('api')]).codigo, 0);
  assert.equal(veredicto([ok('base'), { nombre: 'api', estado: NO_LISTO }]).codigo, 1);
  assert.equal(veredicto([{ nombre: 'x', estado: NO_MEDIDO }, { nombre: 'y', estado: NO_LISTO }]).codigo, 1);
});

test('lo que no se pudo medir no es verde', () => {
  assert.equal(veredicto([ok('base'), { nombre: 'cpu', estado: NO_MEDIDO }]).estado, NO_MEDIDO);
  assert.equal(veredicto([]).estado, NO_MEDIDO);
});

test('la carga por encima del tope impide probar, y lo dice', () => {
  const alta = evaluarCarga({ conexionesAjenas: TOPE_CONEXIONES_AJENAS + 1, cpuOcupada: TOPE_CPU + 1 });
  assert.deepEqual(alta.map((m) => m.estado), [NO_LISTO, NO_LISTO]);
  assert.match(alta[0].detalle, /espera a que terminen/);
  assert.match(alta[1].detalle, /saturada/);
  const baja = evaluarCarga({ conexionesAjenas: 0, cpuOcupada: 10 });
  assert.deepEqual(baja.map((m) => m.estado), [LISTO, LISTO]);
});

test('sin medición de carga el resultado es NO MEDIDO, no LISTO', () => {
  const m = evaluarCarga({ conexionesAjenas: null, cpuOcupada: null });
  assert.deepEqual(m.map((x) => x.estado), [NO_MEDIDO, NO_MEDIDO]);
});

test('artefactos de Next que importan páginas retiradas cuentan como entorno NO LISTO', async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { paginasFantasma } = await import('../preflight-entorno.mjs');
  const raiz = mkdtempSync(join(tmpdir(), 'vt-next-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  mkdirSync(join(raiz, 'apps/web/.next/types'), { recursive: true });
  mkdirSync(join(raiz, 'apps/web/src/app/viva'), { recursive: true });
  writeFileSync(join(raiz, 'apps/web/src/app/viva/page.tsx'), 'export default 1');
  writeFileSync(join(raiz, 'apps/web/.next/types/validator.ts'),
    'import a from "../../src/app/viva/page.js";\nimport b from "../../src/app/(protected)/conversion/page.js";\n' +
    'type C = typeof import("../../src/app/(protected)/borrada/page.js");\n');
  const faltan = paginasFantasma(raiz);
  assert.equal(faltan.length, 2, faltan.join(' | '));
  assert.match(faltan.join(' '), /conversion/);
  assert.match(faltan.join(' '), /borrada/);
});

// #290: el 01-10-2026 el stack daba LISTO con el API sobre una base con 2 recibos de 66.
test('una base a la que le faltan migraciones es NO LISTO, y dice cuántas y cuál', () => {
  const enDisco = ['0001_a.sql', '0002_b.sql', '0003_c.sql'];
  const falta = evaluarEsquema({ base: 'vt', enDisco, aplicadas: ['0001_a.sql', '0003_c.sql'] });
  assert.equal(falta.estado, NO_LISTO);
  assert.match(falta.detalle, /faltan 1 de 3/);
  assert.match(falta.detalle, /0002_b\.sql/);
  assert.equal(veredicto([ok('base'), ok('api'), falta]).codigo, 1);

  const completa = evaluarEsquema({ base: 'vt', enDisco, aplicadas: [...enDisco, '9999_sobra.sql'] });
  assert.equal(completa.estado, LISTO);
});

test('sin poder leer los recibos el esquema es NO MEDIDO, no LISTO', () => {
  assert.equal(evaluarEsquema({ base: 'vt', enDisco: ['0001_a.sql'], aplicadas: null }).estado, NO_MEDIDO);
  assert.equal(evaluarEsquema({ base: null, enDisco: [], aplicadas: null }).estado, NO_MEDIDO);
});

test('las migraciones del árbol se leen ordenadas y sólo los .sql', () => {
  const todas = migracionesEnDisco();
  assert.ok(todas.length > 60);
  assert.deepEqual(todas, [...todas].sort());
  assert.ok(todas.every((f) => f.endsWith('.sql')));
});
