/** #240: controles de check-cierres. Sin red: la consulta se inyecta. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tieneEvidencia, sinEvidencia, comprobarCierres } from '../check-cierres.mjs';

const issue = (number, body, comments = []) => ({ number, title: `t${number}`, body, comments: comments.map((b) => ({ body: b })) });

test('un bloque ## Evidencia con contenido cuenta, en el cuerpo o en un comentario', () => {
  assert.equal(tieneEvidencia(['## Evidencia\n```\npnpm gate\n```']), true);
  assert.equal(tieneEvidencia(['nada', '### evidencia\r\nsalida: 28/28']), true);
});

test('un encabezado ## Evidencia vacío no es evidencia', () => {
  assert.equal(tieneEvidencia(['## Evidencia\n\n## Otra cosa\ntexto']), false);
  assert.equal(tieneEvidencia(['## Evidencia\n\n---\n']), false);
  assert.equal(tieneEvidencia(['## Evidencia']), false);
});

test('mencionar «evidencia» en prosa o en otro nivel no cuenta', () => {
  assert.equal(tieneEvidencia(['No se cierra sin bloque `## Evidencia` (plantilla §5).']), false);
  assert.equal(tieneEvidencia(['# Evidencia\nalgo']), false);
  assert.equal(tieneEvidencia([null, undefined, '']), false);
});

test('sinEvidencia lista sólo las cerradas sin bloque, ordenadas', () => {
  const r = sinEvidencia([issue(71, 'cerrada a secas'), issue(5, 'x', ['## Evidencia\nsha abc']), issue(67, null)]);
  assert.deepEqual(r.map((i) => i.number), [67, 71]);
});

test('tres estados: ACREDITADO, FALLA y NO MEDIDO (nunca verde sin medir)', async () => {
  assert.equal((await comprobarCierres(async () => [issue(1, '## Evidencia\nok')])).estado, 'ACREDITADO');
  const falla = await comprobarCierres(async () => [issue(1, 'sin')]);
  assert.equal(falla.estado, 'FALLA');
  assert.deepEqual(falla.faltan.map((i) => i.number), [1]);
  assert.equal((await comprobarCierres(async () => { throw new Error('gh: HTTP 401'); })).estado, 'NO MEDIDO');
  assert.equal((await comprobarCierres(async () => null)).estado, 'NO MEDIDO');
  assert.equal((await comprobarCierres(async () => ({ message: 'rate limit' }))).estado, 'NO MEDIDO');
});
