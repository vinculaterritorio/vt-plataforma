/** LEARN-050: el veredicto del control previo. Sin red ni Docker: la lógica es pura. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { veredicto, evaluarCarga, LISTO, NO_LISTO, NO_MEDIDO, TOPE_CONEXIONES_AJENAS, TOPE_CPU } from '../preflight-entorno.mjs';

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
