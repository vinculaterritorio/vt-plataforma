/**
 * #382: el preflight mide si el árbol va detrás de `origin/main`.
 *
 * Con repositorios de git temporales: un «remoto» desnudo en disco y un clon.
 * `git fetch` de verdad, sin red: el remoto es una ruta local.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { medirArbolAlDia, evaluarArbolAlDia, esReglaDeTrabajo, veredicto, LISTO, NO_LISTO, NO_MEDIDO } from '../preflight-entorno.mjs';

const ENTORNO_GIT = {
  ...process.env,
  GIT_AUTHOR_NAME: 'prueba', GIT_AUTHOR_EMAIL: 'prueba@invalid',
  GIT_COMMITTER_NAME: 'prueba', GIT_COMMITTER_EMAIL: 'prueba@invalid',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { env: ENTORNO_GIT, encoding: 'utf8' }).trim();

function escribirYConfirmar(dir, fichero, texto, mensaje = fichero) {
  mkdirSync(dirname(join(dir, fichero)), { recursive: true });
  writeFileSync(join(dir, fichero), texto);
  git(dir, 'add', fichero);
  git(dir, 'commit', '-q', '-m', mensaje);
}

/** Un remoto desnudo con un commit en `main`, el clon de trabajo y otro clon que empuja. */
function escenario(t) {
  const raiz = mkdtempSync(join(tmpdir(), 'vt-arbol-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const remoto = join(raiz, 'remoto.git');
  const otro = join(raiz, 'otro');
  const trabajo = join(raiz, 'trabajo');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remoto], { env: ENTORNO_GIT });
  execFileSync('git', ['init', '-q', '-b', 'main', otro], { env: ENTORNO_GIT });
  escribirYConfirmar(otro, 'README.md', 'inicio\n');
  git(otro, 'remote', 'add', 'origin', remoto);
  git(otro, 'push', '-q', 'origin', 'main');
  execFileSync('git', ['clone', '-q', remoto, trabajo], { env: ENTORNO_GIT });
  const empujar = () => git(otro, 'push', '-q', 'origin', 'main');
  return { trabajo, otro, empujar };
}

test('al día con origin/main: LISTO, y dice 0 commits y contra qué base', async (t) => {
  const { trabajo } = escenario(t);
  const m = await medirArbolAlDia(trabajo);
  assert.equal(m.estado, LISTO);
  assert.match(m.detalle, /0 commits detrás/);
  assert.match(m.detalle, /origin\/main \([0-9a-f]{7,}\)/);
});

test('1 commit detrás que cambia CLAUDE.md: NO LISTO, y nombra el fichero', async (t) => {
  const { trabajo, otro, empujar } = escenario(t);
  escribirYConfirmar(otro, 'CLAUDE.md', 'regla nueva\n');
  empujar();
  const m = await medirArbolAlDia(trabajo);
  assert.equal(m.estado, NO_LISTO);
  assert.match(m.detalle, /1 commit\(s\) detrás/);
  assert.match(m.detalle, /CLAUDE\.md/);
  // El preflight informa; no toca el árbol.
  assert.equal(git(trabajo, 'rev-list', '--count', 'HEAD..origin/main'), '1');
});

test('1 commit detrás que sólo cambia código de apps/: LISTO con aviso', async (t) => {
  const { trabajo, otro, empujar } = escenario(t);
  escribirYConfirmar(otro, 'apps/api/src/x.ts', 'export const x = 1;\n');
  empujar();
  const m = await medirArbolAlDia(trabajo);
  assert.equal(m.estado, LISTO);
  assert.match(m.detalle, /^aviso: HEAD va 1 commit\(s\) detrás/);
});

test('85 detrás con CLAUDE.md cambiado: NO LISTO y cuenta los 85', async (t) => {
  const { trabajo, otro, empujar } = escenario(t);
  for (let i = 0; i < 84; i += 1) git(otro, 'commit', '-q', '--allow-empty', '-m', `vacío ${i}`);
  escribirYConfirmar(otro, 'CLAUDE.md', 'reglas del 09-10\n');
  empujar();
  const m = await medirArbolAlDia(trabajo);
  assert.equal(m.estado, NO_LISTO);
  assert.match(m.detalle, /85 commit\(s\) detrás/);
});

test('sin remoto origin: NO MEDIDO, y el veredicto sale con 2', async (t) => {
  const { trabajo } = escenario(t);
  git(trabajo, 'remote', 'remove', 'origin');
  const m = await medirArbolAlDia(trabajo);
  assert.equal(m.estado, NO_MEDIDO);
  assert.match(m.detalle, /no hay remoto origin/);
  assert.equal(veredicto([m]).codigo, 2);
});

test('si el remoto no responde, NO MEDIDO: no se compara con un origin/main viejo', async (t) => {
  const { trabajo, otro, empujar } = escenario(t);
  escribirYConfirmar(otro, 'CLAUDE.md', 'regla nueva\n');
  empujar();
  // El clon conserva un origin/main que ya no es el del remoto.
  git(trabajo, 'remote', 'set-url', 'origin', join(trabajo, 'no-existe.git'));
  const m = await medirArbolAlDia(trabajo);
  assert.equal(m.estado, NO_MEDIDO);
  assert.match(m.detalle, /git fetch falló/);
});

test('las reglas de trabajo son las de la issue, y el código no lo es', () => {
  for (const f of ['CLAUDE.md', 'gobernanza/PROMPT_NUBLE.md', '.claude/orquestacion.json', '.claude/skills/integrar-rama/SKILL.md', 'db/migrations/0110_x.sql']) {
    assert.ok(esReglaDeTrabajo(f), f);
  }
  for (const f of ['apps/web/src/a.tsx', 'docs/CLAUDE.md', 'gobernanza/LEDGER.md', 'scripts/preflight-entorno.mjs']) {
    assert.ok(!esReglaDeTrabajo(f), f);
  }
});

test('con muchos ficheros de reglas, la salida nombra cinco y cuenta el resto', () => {
  const cambiados = Array.from({ length: 7 }, (_, i) => `db/migrations/01${i}0_x.sql`);
  const m = evaluarArbolAlDia({ sha: 'abc1234', detras: 3, cambiados });
  assert.equal(m.estado, NO_LISTO);
  assert.match(m.detalle, /7 fichero\(s\) de reglas/);
  assert.match(m.detalle, /y 2 más/);
});

test('de punta a punta: `preflight --gate` en un árbol detrás con CLAUDE.md cambiado sale con 1 y lo dice primero', async (t) => {
  const { trabajo, otro, empujar } = escenario(t);
  escribirYConfirmar(otro, 'CLAUDE.md', 'regla nueva\n');
  empujar();
  // El guion mide la raíz en la que vive: se copia dentro del clon atrasado.
  const { copyFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const scripts = join(dirname(fileURLToPath(import.meta.url)), '..');
  mkdirSync(join(trabajo, 'scripts'), { recursive: true });
  for (const f of ['preflight-entorno.mjs', 'e2e-entorno.mjs']) copyFileSync(join(scripts, f), join(trabajo, 'scripts', f));
  let codigo = 0;
  let salida = '';
  try {
    salida = execFileSync(process.execPath, [join(trabajo, 'scripts', 'preflight-entorno.mjs'), '--gate'], { encoding: 'utf8', env: ENTORNO_GIT, timeout: 60_000 });
  } catch (e) {
    codigo = e.status;
    salida = String(e.stdout);
  }
  // Un NO LISTO manda sobre lo demás, haya o no Docker: la puerta no corre.
  assert.equal(codigo, 1);
  const primera = salida.split('\n').find((l) => /^[✓✗~!] /.test(l));
  assert.match(primera, /^✗ arbol-al-dia: .*1 commit\(s\) detrás.*CLAUDE\.md/);
});
