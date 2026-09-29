// Ataques CONTRA #265 (k = 5), adoptados de QA (F:/Code/qa-264/pruebas, 29-09-2026).
// node:test, sin dependencias. Los casos de función corren siempre en la puerta
// («pruebas de los guiones»); los HTTP necesitan un API vivo:
//
//   QA_API=http://127.0.0.1:3001/api/v1 QA_SID_A=<fichero con un sid> \
//     node --test scripts/pruebas/contra-small-n.test.mjs
//
// Sin QA_API, los casos HTTP se omiten y salen como «skipped»: NO MEDIDO, no verde.
// Node >= 23.6 quita los tipos de small-n.ts al importarlo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const API = process.env.QA_API;
const sid = () => readFileSync(process.env.QA_SID_A, 'utf8').trim();
const pedir = async (ruta) => {
  const r = await fetch(`${API}${ruta}`, { headers: { cookie: `vt_sid=${sid()}` } });
  return { status: r.status, headers: r.headers, cuerpo: await r.json().catch(() => null) };
};
const http = API ? test : test.skip;

const RUTA =
  process.env.QA_SMALL_N ??
  resolve(dirname(fileURLToPath(import.meta.url)), '../../apps/api/src/common/small-n.ts');
const smallN = () => import(pathToFileURL(RUTA).href);

// ── Función pura: la variable sólo endurece ──────────────────────────────
test('umbralSmallN: entradas degeneradas nunca bajan de 5', async () => {
  const { umbralSmallN, celdaPublicable } = await smallN();
  const casos = {
    undefined: 5, '': 5, ' ': 5, '1': 5, '4': 5, '0': 5, '-3': 5, '4.5': 5, abc: 5, NaN: 5,
    Infinity: 5, '-Infinity': 5, '1e400': 5, '5\r\n': 5, '0x3': 5,
    '7': 7, ' 7 ': 7, '1e1': 10, '0x10': 16,
  };
  for (const [v, esperado] of Object.entries(casos)) {
    const env = v === 'undefined' ? {} : { VT_SMALL_N_THRESHOLD: v };
    assert.equal(umbralSmallN(env), esperado, `VT_SMALL_N_THRESHOLD=${JSON.stringify(v)}`);
  }
  assert.equal(celdaPublicable(4, 5), null);
  assert.equal(celdaPublicable(5, 5), 5);
  assert.equal(celdaPublicable(0, 5), null, 'una celda de 0 no debería existir, pero si llega no se publica');
});

test('suprimirConComplemento: nunca queda UNA sola celda escondida entre varias', async () => {
  const { suprimirConComplemento } = await smallN();
  for (const totales of [[3, 5, 6], [4, 9], [1, 5, 5, 7], [5, 6], [2, 3, 8], [4]]) {
    const celdas = totales.map((total, i) => ({ region: `r${i}`, total }));
    const salida = suprimirConComplemento(celdas, 5);
    const escondidas = salida.filter((c) => c.total === null).length;
    assert.ok(salida.length === 1 || escondidas !== 1, `${totales}: ${escondidas} escondida(s)`);
    for (const c of salida) assert.ok(c.total === null || c.total >= 5, `${totales}: publica ${c.total}`);
  }
});

// ── /network.byRegion ─────────────────────────────────────────────────────
http('byRegion: ninguna celda publicada bajo k, y umbralSmallN >= 5', async () => {
  const { status, cuerpo } = await pedir('/network');
  assert.equal(status, 200);
  assert.ok(cuerpo.umbralSmallN >= 5);
  for (const c of cuerpo.byRegion) {
    assert.ok(c.total === null || c.total >= cuerpo.umbralSmallN, `${c.region}: ${c.total}`);
  }
});

http('byRegion: el orden no depende del conteo (nombre, sin región al final)', async () => {
  const { cuerpo } = await pedir('/network');
  const nombres = cuerpo.byRegion.map((c) => c.region);
  const sinNull = nombres.filter((n) => n !== null);
  if (nombres.includes(null)) assert.equal(nombres.at(-1), null, 'sin región va al final');
  const porEs = [...sinNull].sort((a, b) => a.localeCompare(b, 'es'));
  assert.deepEqual(sinNull, porEs);
});

http('byRegion: una región por celda (el texto libre ya viene canonizado)', async () => {
  const { cuerpo } = await pedir('/network');
  const nombres = cuerpo.byRegion.map((c) => c.region);
  assert.equal(new Set(nombres).size, nombres.length, `celdas repetidas: ${JSON.stringify(nombres)}`);
});

http('byRegion: la respuesta no lleva otro campo con el conteo de organizaciones del país', async () => {
  const { cuerpo } = await pedir('/network');
  const permitidos = new Set(['nodes', 'edges', 'byRegion', 'umbralSmallN', 'totalVinculos', 'truncado', 'realzaCobertura']);
  for (const k of Object.keys(cuerpo)) assert.ok(permitidos.has(k), `campo nuevo sin revisar: ${k}`);
});

// ── Canal lateral: el mismo conteo por región sale por /organizations ─────
// Decisión del dueño en #281: X-Total-Count de GET /organizations?region=XX sigue
// dando el número exacto. No se cambia en #265; queda escrito y sin medir aquí.
test.todo('GET /organizations?region=XX no publica un conteo exacto bajo k (decisión del dueño, #281)');

// ── Diferencia: total del país − publicadas ───────────────────────────────
http('total del país − celdas publicadas no aísla UNA sola celda suprimida', async () => {
  const red = (await pedir('/network')).cuerpo;
  const suprimidas = red.byRegion.filter((c) => c.total === null);
  const total = Number((await pedir('/organizations?limit=1')).headers.get('x-total-count'));
  const publicado = red.byRegion.reduce((s, c) => s + (c.total ?? 0), 0);
  assert.ok(
    suprimidas.length !== 1,
    `una sola celda suprimida (${suprimidas[0]?.region}) y X-Total-Count=${total} la revela: ${total - publicado}`,
  );
});

// ── Comparación M10: el cliente no baja k ─────────────────────────────────
http('comparison: threshold/umbral/k del cliente se ignoran', async () => {
  const r = await pedir('/indicators/definitions/M-03/comparison?from=2000-01-01&to=2100-12-31&threshold=1&umbral=1&k=1&VT_SMALL_N_THRESHOLD=1');
  assert.equal(r.status, 200);
  assert.ok(r.cuerpo.threshold >= 5);
  for (const f of r.cuerpo.rows) assert.ok(f.sampleSize !== null && f.sampleSize >= r.cuerpo.threshold);
});
