/**
 * #382, ataques del CONTRA (qa, 15-10) a medirArbolAlDia, adoptados. A, C y D
 * daban LISTO falso antes de sus arreglos; G se reescribió al limitar la
 * credencial a github.com: ahora prueba que el token NO llega a otro host.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { medirArbolAlDia, argumentosDeCredencial, LISTO, NO_LISTO, NO_MEDIDO } from '../preflight-entorno.mjs';

const E = { ...process.env, GIT_AUTHOR_NAME: 'p', GIT_AUTHOR_EMAIL: 'p@i', GIT_COMMITTER_NAME: 'p', GIT_COMMITTER_EMAIL: 'p@i', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const g = (d, ...a) => execFileSync('git', ['-C', d, ...a], { env: E, encoding: 'utf8' }).trim();
const put = (d, f, t) => { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), t); g(d, 'add', '-A'); g(d, 'commit', '-qm', f); };
function esc(t) {
  const r = mkdtempSync(join(tmpdir(), 'contra382-')); t.after(() => rmSync(r, { recursive: true, force: true }));
  const rem = join(r, 'r.git'), o = join(r, 'o'), w = join(r, 'w');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', rem], { env: E }); execFileSync('git', ['init', '-q', '-b', 'main', o], { env: E });
  put(o, 'README.md', 'x\n'); put(o, 'db/migrations/0001_a.sql', 'create table a(x int);\n'.repeat(5));
  g(o, 'remote', 'add', 'origin', rem); g(o, 'push', '-q', 'origin', 'main');
  execFileSync('git', ['clone', '-q', rem, w], { env: E });
  return { o, w, push: () => g(o, 'push', '-q', 'origin', 'main') };
}

test('A: clon sin refspec por defecto y origin/main viejo: no puede ser LISTO', async (t) => {
  const { o, w, push } = esc(t);
  g(w, 'config', '--unset', 'remote.origin.fetch');
  put(o, 'CLAUDE.md', 'regla nueva\n'); push();
  const m = await medirArbolAlDia(w);
  assert.notEqual(m.estado, LISTO, m.detalle);
});

test('C: fichero de reglas con nombre no ASCII (core.quotePath) cuenta como regla', async (t) => {
  const { o, w, push } = esc(t);
  put(o, 'gobernanza/PROMPT_ÑUBLE.md', 'r\n'); push();
  const m = await medirArbolAlDia(w);
  assert.equal(m.estado, NO_LISTO, m.detalle);
});

test('D: mover una migración fuera de db/migrations es cambio de reglas', async (t) => {
  const { o, w, push } = esc(t);
  mkdirSync(join(o, 'db/legado')); g(o, 'mv', 'db/migrations/0001_a.sql', 'db/legado/0001_a.sql'); g(o, 'commit', '-qm', 'mv'); push();
  const m = await medirArbolAlDia(w);
  assert.equal(m.estado, NO_LISTO, m.detalle);
});

test('E: HEAD divergente que cambió CLAUDE.md él mismo; origin sólo apps/: LISTO con aviso (mata HEAD..)', async (t) => {
  const { o, w, push } = esc(t);
  put(w, 'CLAUDE.md', 'mío\n'); put(o, 'apps/y.ts', '1\n'); push();
  const m = await medirArbolAlDia(w);
  assert.equal(m.estado, LISTO, m.detalle);
  assert.match(m.detalle, /^aviso: HEAD va 1 commit/);
});

test('F: remoto colgado: NO MEDIDO por tope de tiempo, no se espera para siempre', async (t) => {
  const { w } = esc(t);
  const srv = http.createServer(() => {}).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  t.after(() => { srv.closeAllConnections?.(); srv.close(); });
  g(w, 'remote', 'set-url', 'origin', `http://127.0.0.1:${srv.address().port}/x.git`);
  const t0 = Date.now();
  const m = await medirArbolAlDia(w, { esperaMs: 1000 });
  assert.equal(m.estado, NO_MEDIDO);
  assert.match(m.detalle, /no terminó en 1 s/);
  assert.ok(Date.now() - t0 < 5000);
});

test('G: con token en .env, a un host que no es github.com no se le entrega, y no sale en el detalle', async (t) => {
  const { w } = esc(t);
  const TOK = 'ghp_FALSOcontra382';
  const vistos = [];
  const srv = http.createServer((q, s) => { if (q.headers.authorization) vistos.push(q.headers.authorization); s.writeHead(401, { 'WWW-Authenticate': 'Basic realm="x"' }); s.end(); }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  t.after(() => srv.close());
  writeFileSync(join(w, '.env'), `GITHUB_TOKEN_CLASIC="${TOK}"\n`);
  g(w, 'remote', 'set-url', 'origin', `http://127.0.0.1:${srv.address().port}/x.git`);
  const m = await medirArbolAlDia(w);
  assert.equal(m.estado, NO_MEDIDO);
  assert.ok(!m.detalle.includes(TOK));
  assert.deepEqual(vistos, []);
});

test('G2: la credencial es sólo de github.com y el token no viaja en la línea de órdenes', () => {
  assert.deepEqual(argumentosDeCredencial(null), []);
  const args = argumentosDeCredencial('ghp_FALSO');
  assert.ok(args.length > 0);
  assert.ok(args.every((a) => !a.includes('ghp_FALSO')));
  assert.ok(args.filter((a) => a.startsWith('credential.')).every((a) => a.startsWith('credential.https://github.com.helper=')));
  assert.ok(args.some((a) => a.includes('$VT_TOK')));
});
