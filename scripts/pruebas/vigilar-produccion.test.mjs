/*
 * El vigía no puede decir «al día» sin haber medido (#236).
 *
 * El 27-09-2026 `pnpm vigilar` salió con 0 e imprimió «Producción responde y
 * está al día» con `railway` sin sesión: el commit del API NO se había medido.
 * Estas pruebas fijan que cualquier NO MEDIDO deja el veredicto fuera del verde,
 * sin red: las consultas se inyectan.
 *
 * La segunda mitad (A…K) son los ataques de QA/CONTRA a `0a4a80d`, convertidos
 * en pruebas del comportamiento correcto.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACREDITADO,
  FALLA,
  NO_MEDIDO,
  ORDEN_LOGS_API,
  PORTADA,
  SESION,
  comprobar,
  consultasReales,
  motivoDe,
  veredicto,
} from '../vigilar-produccion.mjs';

const MAIN = 'a'.repeat(40);
const OTRO = 'b'.repeat(40);
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const marca = (sha, entorno = 'production') =>
  `[build] commit=${sha} entorno=${entorno} arrancado=2026-09-24T16:25:22.462Z\n`;
const RESPUESTA_VT = JSON.stringify({ error: { code: 'VT_AUTH_REQUIRED', message: 'x' } });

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
    async logsApi() { return `algo\n${marca(MAIN)}`; },
    async diffImagen() { return []; },
    async existeCommit() { return true; },
    async rutasDeclaradas() { return ['GET /health', 'GET /network', 'POST /x']; },
    async pedirRuta() { return { estado: 401, cuerpo: RESPUESTA_VT }; },
    ...cambios,
  };
}

async function correr(consultas, opciones) {
  const salida = [];
  const resultados = await comprobar(consultas, (l) => salida.push(l), opciones);
  const v = veredicto(resultados);
  return { resultados, ...v, texto: [...salida, ...v.lineas].join('\n'), ultima: v.lineas.at(-1) };
}

const estadoDe = (resultados, fuente) => resultados.find((r) => r.fuente === fuente)?.estado;
const detalleDe = (resultados, fuente) => resultados.find((r) => r.fuente === fuente)?.detalle;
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
    pedirRuta: async (c) => { if (c === '/network') throw new Error('timeout'); return { estado: 200, cuerpo: '{}' }; },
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
    logsApi: async () => marca(OTRO.slice(0, 8)),
    diffImagen: async () => ['apps/api/src/main.ts'],
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
  assert.equal(r.codigo, 1);
  assert.doesNotMatch(r.texto, /al día ════/);
});

test('SHA del API ≠ main pero sin código del API entre ambos → ACREDITADO', async () => {
  const r = await correr(sano({ logsApi: async () => marca(OTRO) }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), ACREDITADO);
  assert.equal(r.codigo, 0);
});

test('imagen sin identidad (commit=desconocido) → FALLA', async () => {
  const r = await correr(sano({ logsApi: async () => marca('desconocido') }));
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

// ═══════════════════ ataques de QA/CONTRA sobre 0a4a80d, ya con la aserción correcta

test('A: una marca de otro entorno no acredita el API de producción', async () => {
  const r = await correr(sano({ logsApi: async () => marca(MAIN, 'development') }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), NO_MEDIDO);
  assert.equal(r.codigo, 2);
});

test('B: commit=<prefijo>-sucio no es un SHA y no acredita', async () => {
  const r = await correr(sano({
    logsApi: async () => `[build] commit=${MAIN.slice(0, 7)}-sucio entorno=production arrancado=x\n`,
  }));
  assert.notEqual(estadoDe(r.resultados, 'sha-api'), ACREDITADO);
  assert.notEqual(r.codigo, 0);
});

test('C: una línea posterior que sólo CONTIENE la marca no pisa la del arranque', async () => {
  const r = await correr(sano({
    logsApi: async () =>
      marca(OTRO) +
      `{"endpoint":"/x","errorMessage":"valor [build] commit=${MAIN.slice(0, 7)} entorno=production arrancado=x"}\n`,
    diffImagen: async () => ['apps/api/src/main.ts'],
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
  assert.equal(r.codigo, 1);
});

test('D: manda el último arranque (el nuevo tras el viejo) → ACREDITADO', async () => {
  const r = await correr(sano({ logsApi: async () => marca(OTRO) + marca(MAIN) }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), ACREDITADO);
});

test('D2: vuelta atrás (el viejo tras el nuevo) con código del API distinto → FALLA', async () => {
  const r = await correr(sano({
    logsApi: async () => marca(MAIN) + marca(OTRO),
    diffImagen: async () => ['apps/api/src/x.ts'],
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
});

test('E: git diff falla pero el commit desplegado existe (main sin traer) → NO MEDIDO con git fetch', async () => {
  const r = await correr(sano({
    logsApi: async () => marca(OTRO),
    diffImagen: async () => { throw new Error(`fatal: bad revision '${OTRO}..${MAIN}'`); },
    existeCommit: async () => true,
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), NO_MEDIDO);
  assert.equal(r.codigo, 2);
  assert.match(detalleDe(r.resultados, 'sha-api'), /git fetch/);
  assert.match(detalleDe(r.resultados, 'sha-api'), /bad revision/);
});

test('E2: git diff falla y git confirma que el commit desplegado no existe → FALLA', async () => {
  const r = await correr(sano({
    logsApi: async () => marca(OTRO),
    diffImagen: async () => { throw new Error('fatal: bad revision'); },
    existeCommit: async () => false,
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
  assert.equal(r.codigo, 1);
});

test('E3: git diff falla y ni siquiera cat-file contesta → NO MEDIDO', async () => {
  const r = await correr(sano({
    logsApi: async () => marca(OTRO),
    diffImagen: falla,
    existeCommit: falla,
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), NO_MEDIDO);
});

test('F: diffImagen real ve los cambios del API también desde un subdirectorio', async () => {
  const [nuevo, viejo] = execFileSync('git', ['-C', RAIZ, 'log', '-2', '--format=%H', '--', 'apps/api'])
    .toString().trim().split('\n');
  const rutas = ['apps/api', 'packages', 'Dockerfile'];
  const antes = process.cwd();
  try {
    process.chdir(RAIZ);
    const desdeRaiz = await consultasReales.diffImagen(viejo, nuevo, rutas);
    assert.ok(desdeRaiz.length > 0, 'desde la raíz ve cambios');
    process.chdir(join(RAIZ, 'apps', 'web'));
    assert.deepEqual(await consultasReales.diffImagen(viejo, nuevo, rutas), desdeRaiz);
  } finally {
    process.chdir(antes);
  }
});

test('F2: existeCommit real distingue un commit que existe de uno inventado', async () => {
  const cabeza = execFileSync('git', ['-C', RAIZ, 'rev-parse', 'HEAD']).toString().trim();
  assert.equal(await consultasReales.existeCommit(cabeza), true);
  assert.equal(await consultasReales.existeCommit('0'.repeat(40)), false);
});

test('G: con el API caído (502 en todas) las rutas NO se acreditan', async () => {
  const r = await correr(sano({
    pedirRuta: async () => ({ estado: 502, cuerpo: 'Application failed to respond' }),
  }));
  assert.equal(estadoDe(r.resultados, 'rutas'), NO_MEDIDO);
  assert.notEqual(r.codigo, 0);
});

test('G2: un 401 que no es del API (protección de Vercel, HTML) no prueba la ruta', async () => {
  const r = await correr(sano({
    pedirRuta: async () => ({ estado: 401, cuerpo: '<!doctype html><title>Authentication Required</title>' }),
  }));
  assert.equal(estadoDe(r.resultados, 'rutas'), NO_MEDIDO);
});

test('G5: un 5xx con la forma de error de VT tampoco prueba la ruta', async () => {
  const r = await correr(sano({
    pedirRuta: async () => ({ estado: 500, cuerpo: JSON.stringify({ error: { code: 'VT_INTERNAL' } }) }),
  }));
  assert.equal(estadoDe(r.resultados, 'rutas'), NO_MEDIDO);
});

test('G3: 200 JSON y 401 con error VT_ sí prueban la ruta', async () => {
  const r = await correr(sano({
    pedirRuta: async (c) => (c === '/health' ? { estado: 200, cuerpo: '{"estado":"ok"}' } : { estado: 401, cuerpo: RESPUESTA_VT }),
  }));
  assert.equal(estadoDe(r.resultados, 'rutas'), ACREDITADO);
});

test('G4: con el API caído el proxy también cae → veredicto 1', async () => {
  const r = await correr(sano({
    pedir: async (u) => (u === PORTADA ? { status: 307, location: '/login' } : { status: 502 }),
    pedirRuta: async () => ({ estado: 502, cuerpo: '' }),
  }));
  assert.equal(r.codigo, 1);
});

test('H: un 3xx a /login de OTRO origen (protección de Vercel) no acredita la portada', async () => {
  const r = await correr(sano({
    pedir: async (u) => (u === PORTADA
      ? { status: 302, location: 'https://vercel.com/login?next=%2Fsso-api' }
      : { status: 401 }),
  }));
  assert.notEqual(estadoDe(r.resultados, 'portada'), ACREDITADO);
  assert.notEqual(r.codigo, 0);
});

test('H2: un 3xx a /login absoluto del mismo origen sí acredita', async () => {
  const r = await correr(sano({
    pedir: async (u) => (u === PORTADA
      ? { status: 307, location: 'https://plataforma.vinculaterritorio.cl/login' }
      : { status: 401 }),
  }));
  assert.equal(estadoDe(r.resultados, 'portada'), ACREDITADO);
});

test('I: SHA de main con CRLF se normaliza; en MAYÚSCULAS queda NO MEDIDO', async () => {
  assert.equal((await correr(sano({ shaMain: async () => `${MAIN}\r\n` }))).codigo, 0);
  const r = await correr(sano({ shaMain: async () => MAIN.toUpperCase() }));
  assert.equal(estadoDe(r.resultados, 'sha-web'), NO_MEDIDO);
  assert.equal(r.codigo, 2);
});

test('I2: Vercel "SUCCESS"/"pending"/"null"/" " nunca da verde', async () => {
  for (const e of ['SUCCESS', 'pending', 'null', ' ']) {
    const r = await correr(sano({ estadoVercel: async () => e }));
    assert.notEqual(r.codigo, 0, e);
  }
});

test('I3: un prefijo del API que no es prefijo de main no acredita', async () => {
  const r = await correr(sano({
    logsApi: async () => marca(`${'a'.repeat(6)}b`),
    diffImagen: async () => ['apps/api/x.ts'],
  }));
  assert.equal(estadoDe(r.resultados, 'sha-api'), FALLA);
});

test('I4: consultas que devuelven undefined/null → NO MEDIDO, nunca verde', async () => {
  const r = await correr(sano({
    pedir: async () => undefined, shaMain: async () => undefined,
    logsApi: async () => undefined, rutasDeclaradas: async () => undefined,
  }));
  assert.equal(r.codigo, 2);
  assert.ok(r.resultados.every((x) => x.estado !== ACREDITADO), JSON.stringify(r.resultados));
});

test('J: ghp_/gho_/github_pat_/Bearer/token se ocultan', () => {
  for (const s of ['ghp_AAAAAAAAAAAAAAAA', 'gho_AAAAAAAAAAAAAAAA', 'github_pat_11AAAAAAAAAAA_BBBB',
    'Bearer SECRETO123', 'token SECRETO123']) {
    assert.doesNotMatch(motivoDe(new Error(`x ${s}`)), /AAAAAAAAAAAAAAAA|SECRETO123|11AAAAAAAAAAA_BBBB/, s);
  }
});

test('J2: JWT, token=/token:, Basic, sk-, VAR_TOKEN= y user:pass@ también se ocultan', () => {
  const casos = {
    jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.firmaSECRETA',
    tokenIgual: 'token=SECRETO123',
    tokenDosPuntos: 'token: SECRETO123',
    basic: 'Authorization: Basic dXNlcjpwYXNz',
    sk: 'sk-SECRETO123456789',
    railwayVar: 'RAILWAY_TOKEN=SECRETO123',
    secreto: 'client_secret=SECRETO123',
    url: 'https://user:SECRETO123@host/x',
  };
  const filtrados = Object.entries(casos)
    .filter(([, s]) => /SECRETA|SECRETO123|dXNlcjpwYXNz/.test(motivoDe(new Error(`fallo ${s}`))))
    .map(([k]) => k);
  assert.deepEqual(filtrados, []);
});

test('J3: el motivo trae la última línea de stderr, también ocultada', () => {
  const err = Object.assign(new Error('Command failed: railway logs --service x\n'), {
    stderr: 'aviso\nNo linked project found. Run railway link RAILWAY_TOKEN=SECRETO123\n\n',
  });
  const m = motivoDe(err);
  assert.match(m, /Command failed: railway logs/);
  assert.match(m, /No linked project found/);
  assert.doesNotMatch(m, /SECRETO123/);
});

test('J4: un proceso que muere por plazo se dice como plazo vencido', () => {
  const err = Object.assign(new Error('Command failed: gh api x'), { killed: true, signal: 'SIGKILL' });
  assert.match(motivoDe(err), /plazo vencido/);
});

test('L: la orden de Railway pide producción y filtra por la frase entre comillas', () => {
  assert.match(ORDEN_LOGS_API, /--environment production/);
  // Sin las comillas internas Railway devuelve cero líneas (medido el 28-09).
  assert.ok(ORDEN_LOGS_API.includes('--filter "\\"[build] commit=\\""'), ORDEN_LOGS_API);
  assert.match(ORDEN_LOGS_API, /--lines 50\b/);
});

test('K: una consulta que nunca resuelve termina en NO MEDIDO, no cuelga al vigía', async () => {
  const nunca = () => new Promise(() => {});
  const r = await correr(sano({ logsApi: nunca }), { plazoMs: 50 });
  assert.equal(estadoDe(r.resultados, 'sha-api'), NO_MEDIDO);
  assert.match(detalleDe(r.resultados, 'sha-api'), /plazo/);
  assert.equal(r.codigo, 2);
});
