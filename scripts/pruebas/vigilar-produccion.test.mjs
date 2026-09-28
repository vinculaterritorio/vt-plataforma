/*
 * El vigía no puede decir «al día» sin haber medido (#236).
 *
 * El 27-09-2026 `pnpm vigilar` salió con 0 e imprimió «Producción responde y
 * está al día» con `railway` sin sesión: el commit del API NO se había medido.
 * Estas pruebas fijan que cualquier NO MEDIDO deja el veredicto fuera del verde,
 * sin red: las consultas se inyectan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACREDITADO,
  FALLA,
  NO_MEDIDO,
  PORTADA,
  SESION,
  comprobar,
  motivoDe,
  veredicto,
} from '../vigilar-produccion.mjs';

const MAIN = 'a'.repeat(40);
const OTRO = 'b'.repeat(40);

/** Producción sana y todo medible. Cada prueba rompe una sola cosa. */
function sano(cambios = {}) {
  return {
    async pedir(url) {
      if (url === PORTADA) return { status: 307, location: '/login' };
      if (url === SESION) return { status: 401, location: null };
      throw new Error(`url inesperada ${url}`);
    },
    async shaMain() { return `${MAIN}\n`; },
    async estadoVercel() { return 'success\n'; },
    async logsApi() { return `algo\n[build] commit=${MAIN} entorno=production arrancado=x\n`; },
    async diffImagen() { return []; },
    async rutasDeclaradas() { return ['GET /health', 'GET /network', 'POST /x']; },
    async pedirRuta() { return { estado: 401, cuerpo: '{}' }; },
    ...cambios,
  };
}

async function correr(consultas) {
  const salida = [];
  const resultados = await comprobar(consultas, (l) => salida.push(l));
  const v = veredicto(resultados);
  return { resultados, ...v, texto: [...salida, ...v.lineas].join('\n'), ultima: v.lineas.at(-1) };
}

const estadoDe = (resultados, fuente) => resultados.find((r) => r.fuente === fuente)?.estado;
const falla = () => { throw new Error('Command failed: sin sesión'); };

test('todo acreditado → 0 y «al día»', async () => {
  const r = await correr(sano());
  assert.equal(r.codigo, 0);
  assert.ok(r.resultados.every((x) => x.estado === ACREDITADO), JSON.stringify(r.resultados));
  assert.match(r.ultima, /al día/);
  assert.doesNotMatch(r.texto, /NO ACREDITADO/);
});

/*
 * Cada fuente NO MEDIDA por separado. La de `sha-api` es exactamente el caso
 * del 27-09; la de `sha-web` es la otra mitad del criterio de #236.
 */
const casosNoMedidos = [
  ['sha-api', 'railway sin sesión', { logsApi: falla }],
  ['sha-api', 'log sin línea [build]', { logsApi: async () => 'arrancó sin marca\n' }],
  ['sha-web', 'gh no obtiene main', { shaMain: falla }],
  ['sha-web', 'main responde algo que no es un SHA', { shaMain: async () => 'Not Found' }],
  ['sha-web', 'gh falla al pedir el estado de Vercel', { estadoVercel: falla }],
  ['sha-web', 'Vercel sin estado para el HEAD', { estadoVercel: async () => 'sin-estado' }],
  ['portada', 'la portada no contesta', {
    pedir: async (url) => { if (url === PORTADA) throw new Error('fetch failed'); return { status: 401 }; },
  }],
  ['proxy', 'la sesión no contesta', {
    pedir: async (url) => { if (url === SESION) throw new Error('The operation was aborted'); return { status: 307, location: '/login' }; },
  }],
  ['rutas', 'una ruta no contesta', {
    pedirRuta: async (c) => { if (c === '/network') throw new Error('timeout'); return { estado: 200, cuerpo: '' }; },
  }],
  ['rutas', 'cero rutas sondeables', { rutasDeclaradas: async () => [] }],
  ['rutas', 'no se pueden leer los controladores', { rutasDeclaradas: falla }],
];

for (const [fuente, caso, cambios] of casosNoMedidos) {
  test(`NO MEDIDO (${fuente}: ${caso}) → ≠0 y NO ACREDITADO con el nombre de la fuente`, async () => {
    const r = await correr(sano(cambios));
    assert.equal(estadoDe(r.resultados, fuente), NO_MEDIDO, JSON.stringify(r.resultados));
    assert.notEqual(r.codigo, 0);
    assert.equal(r.codigo, 2, 'sin FALLA, NO MEDIDO sale con 2');
    assert.match(r.ultima, new RegExp(`^NO ACREDITADO: .*${fuente}`));
    assert.doesNotMatch(r.texto, /al día ════/, 'jamás «al día» sin medir');
  });
}

test('sin main, el SHA del API tampoco se acredita aunque el log lo anuncie', async () => {
  const r = await correr(sano({ shaMain: falla }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), NO_MEDIDO);
  assert.equal(estadoDe(r.resultados, 'sha-web'), NO_MEDIDO);
  assert.match(r.ultima, /sha-web.*sha-api/);
});

test('SHA del API ≠ main con código del API cambiado → FALLA (1)', async () => {
  const r = await correr(sano({
    logsApi: async () => `[build] commit=${OTRO.slice(0, 8)}\n`,
    diffImagen: async () => ['apps/api/src/main.ts'],
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
  assert.equal(r.codigo, 1);
  assert.doesNotMatch(r.texto, /al día ════/);
});

test('SHA del API ≠ main y desconocido en el historial local → FALLA', async () => {
  const r = await correr(sano({
    logsApi: async () => `[build] commit=${OTRO}\n`,
    diffImagen: falla,
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
  assert.equal(r.codigo, 1);
});

test('SHA del API ≠ main pero sin código del API entre ambos → ACREDITADO', async () => {
  const r = await correr(sano({ logsApi: async () => `[build] commit=${OTRO}\n` }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), ACREDITADO);
  assert.equal(r.codigo, 0);
});

test('imagen sin identidad (commit=desconocido) → FALLA', async () => {
  const r = await correr(sano({ logsApi: async () => '[build] commit=desconocido\n' }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
  assert.equal(r.codigo, 1);
});

test('FALLA y NO MEDIDO a la vez → 1, y la última línea sigue diciendo NO ACREDITADO', async () => {
  const r = await correr(sano({
    logsApi: falla,
    estadoVercel: async () => 'failure',
  }));
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /1 comprobación\(es\) en rojo/);
  assert.match(r.ultima, /^NO ACREDITADO: .*sha-api/);
});

test('una ruta ausente es FALLA aunque otra no conteste', async () => {
  const r = await correr(sano({
    pedirRuta: async (c) => {
      if (c === '/network') return { estado: 404, cuerpo: 'Esa dirección no existe en el API' };
      throw new Error('timeout');
    },
  }));
  assert.equal(estadoDe(r.resultados, 'rutas'), FALLA);
  assert.equal(r.codigo, 1);
});

test('la raíz con 200 sigue siendo FALLA (defecto del 21-09)', async () => {
  const r = await correr(sano({
    pedir: async (url) => (url === PORTADA ? { status: 200 } : { status: 401 }),
  }));
  assert.equal(estadoDe(r.resultados, 'portada'), FALLA);
  assert.equal(r.codigo, 1);
});

test('veredicto de una lista vacía no es verde', () => {
  const v = veredicto([]);
  assert.notEqual(v.codigo, 0);
  assert.match(v.lineas.at(-1), /^NO ACREDITADO/);
});

test('un estado desconocido cuenta como no medido, no como acreditado', () => {
  const v = veredicto([{ fuente: 'x', estado: 'quizá', detalle: 'd' }]);
  assert.equal(v.codigo, 2);
});

test('el motivo de un error no filtra credenciales', () => {
  const m = motivoDe(new Error('HTTP 401 token ghp_ABCdef1234567890 Bearer xyz.abc\nsegunda línea'));
  assert.doesNotMatch(m, /ABCdef|xyz\.abc|segunda/);
});
