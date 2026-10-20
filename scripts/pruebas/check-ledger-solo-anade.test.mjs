/**
 * #381: el LEDGER sólo se añade y las decisiones del dueño no desaparecen.
 * Reproduce #354 con historias de git temporales: dos ramas que añaden L-206
 * y una mezcla resuelta tomando un solo lado.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { asientos, compararLedger, compararDecisiones, medir } from '../check-ledger-solo-anade.mjs';

const E = {
  ...process.env,
  GIT_AUTHOR_NAME: 'p', GIT_AUTHOR_EMAIL: 'p@invalid', GIT_COMMITTER_NAME: 'p', GIT_COMMITTER_EMAIL: 'p@invalid',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
};
const git = (d, ...a) => execFileSync('git', ['-C', d, ...a], { env: E, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const LEDGER = 'gobernanza/LEDGER.md';
const DEC = 'gobernanza/DECISIONES_DUENO_2026-10-13.md';

const asiento = (n, texto) => `**L-${n}** | 2026-10-13 | quien | ${texto}`;
const ledger = (...lineas) => `# LEDGER — append-only\n\n${lineas.join('\n\n')}\n`;

function escribir(dir, fichero, texto) {
  mkdirSync(dirname(join(dir, fichero)), { recursive: true });
  writeFileSync(join(dir, fichero), texto);
}
function confirmar(dir, mensaje) {
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', mensaje);
}

/**
 * main con L-204 y L-205; la rama del PR sale de ahí y añade su L-206; main
 * avanza con su propio L-206 y L-207 y las decisiones D-13.1 y D-13.2, y eso es
 * `origin/main`. El clon de trabajo está en la rama del PR.
 */
function historia(t) {
  const raiz = mkdtempSync(join(tmpdir(), 'vt-ledger-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const remoto = join(raiz, 'remoto.git');
  const w = join(raiz, 'w');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remoto], { env: E });
  execFileSync('git', ['init', '-q', '-b', 'main', w], { env: E });
  escribir(w, LEDGER, ledger(asiento(204, 'cuatro'), asiento(205, 'cinco')));
  escribir(w, DEC, '# Decisiones del dueño — 13-10-2026\n');
  confirmar(w, 'base');
  git(w, 'remote', 'add', 'origin', remoto);
  git(w, 'checkout', '-q', '-b', 'pr');
  escribir(w, LEDGER, ledger(asiento(204, 'cuatro'), asiento(205, 'cinco'), asiento(206, 'el del PR')));
  // Como #354: el PR trae su propio fichero de decisiones del día.
  escribir(w, DEC, '# Decisiones del dueño — 13-10-2026\n\nBorrador del PR.\n');
  confirmar(w, 'pr: L-206 y su borrador de decisiones');
  git(w, 'checkout', '-q', 'main');
  escribir(w, LEDGER, ledger(asiento(204, 'cuatro'), asiento(205, 'cinco'), asiento(206, 'el de main'), asiento(207, 'siete')));
  escribir(w, DEC, '# Decisiones del dueño — 13-10-2026\n\n- **D-13.1** una\n- **D-13.2** otra\n');
  confirmar(w, 'main: L-206, L-207, D-13.x');
  git(w, 'push', '-q', 'origin', 'main');
  git(w, 'fetch', '-q', 'origin');
  git(w, 'checkout', '-q', 'pr');
  return w;
}

/** Mezcla origin/main en la rama del PR; con conflicto, deja el árbol a medias. */
function mezclar(w) {
  try {
    git(w, 'merge', '-q', '--no-ff', '-m', 'merge', 'origin/main');
  } catch {
    /* conflicto en el LEDGER: lo resuelve cada prueba */
  }
}

test('#354 tal cual: la mezcla resuelta tomando sólo el lado del PR sale en rojo y nombra lo que falta', async (t) => {
  const w = historia(t);
  mezclar(w);
  git(w, 'checkout', '--ours', '--', LEDGER);
  git(w, 'checkout', '--ours', '--', DEC);
  confirmar(w, 'merge tomando el lado del PR');
  const r = medir(w);
  assert.equal(r.codigo, 1);
  const texto = r.lineas.join('\n');
  assert.match(texto, /L-206 \(cambió\)/);
  assert.match(texto, /L-207 \(falta\)/);
  assert.match(texto, /D-13\.1, D-13\.2/);
  assert.match(texto, /comparados 4 asiento\(s\) del LEDGER y 2 decisión\(es\) en 1 fichero\(s\)/);
});

test('…y también a medias, antes de confirmar la mezcla (MERGE_HEAD)', async (t) => {
  const w = historia(t);
  mezclar(w);
  git(w, 'checkout', '--ours', '--', LEDGER);
  git(w, 'checkout', '--ours', '--', DEC);
  assert.equal(medir(w).codigo, 1);
});

test('la mezcla que conserva los dos lados, renumerando el asiento propio, sale en verde', async (t) => {
  const w = historia(t);
  mezclar(w);
  escribir(w, LEDGER, ledger(asiento(204, 'cuatro'), asiento(205, 'cinco'), asiento(206, 'el de main'), asiento(207, 'siete'), asiento(208, 'el del PR')));
  git(w, 'checkout', '--theirs', '--', DEC);
  confirmar(w, 'merge conservando los dos');
  const r = medir(w);
  assert.equal(r.codigo, 0, r.lineas.join('\n'));
  assert.match(r.lineas.at(-1), /sólo se añade/);
});

test('una rama que sólo va atrasada no da rojo: no borró nada de su base', async (t) => {
  const w = historia(t);
  const r = medir(w);
  assert.equal(r.codigo, 0, r.lineas.join('\n'));
});

test('mutación: borrar un asiento antiguo o cambiarle un carácter lo pone en rojo', async (t) => {
  const w = historia(t);
  escribir(w, LEDGER, ledger(asiento(205, 'cinco'), asiento(206, 'el del PR')));
  assert.equal(medir(w).codigo, 1);
  escribir(w, LEDGER, ledger(asiento(204, 'cuatrO'), asiento(205, 'cinco'), asiento(206, 'el del PR')));
  const r = medir(w);
  assert.equal(r.codigo, 1);
  assert.match(r.lineas.join('\n'), /L-204 \(cambió\)/);
});

test('renumerar un asiento propio aún no mezclado no da rojo', async (t) => {
  const w = historia(t);
  escribir(w, LEDGER, ledger(asiento(204, 'cuatro'), asiento(205, 'cinco'), asiento(214, 'el del PR')));
  assert.equal(medir(w).codigo, 0);
});

test('sin origin/main: NO MEDIDO, exit 2', async (t) => {
  const w = historia(t);
  git(w, 'update-ref', '-d', 'refs/remotes/origin/main');
  const r = medir(w);
  assert.equal(r.codigo, 2);
  assert.match(r.lineas[0], /^NO MEDIDO/);
});

test('de punta a punta: el guion sale con 1 y verify lo dice NO MEDIDO con 2', async (t) => {
  const w = historia(t);
  const guion = join(dirname(fileURLToPath(import.meta.url)), '..', 'check-ledger-solo-anade.mjs');
  mkdirSync(join(w, 'scripts'), { recursive: true });
  copyFileSync(guion, join(w, 'scripts', 'check-ledger-solo-anade.mjs'));
  escribir(w, LEDGER, ledger(asiento(205, 'cinco')));
  const correr = () => {
    try {
      execFileSync(process.execPath, [join(w, 'scripts', 'check-ledger-solo-anade.mjs')], { encoding: 'utf8', stdio: 'pipe' });
      return 0;
    } catch (e) {
      return e.status;
    }
  };
  assert.equal(correr(), 1);
  git(w, 'update-ref', '-d', 'refs/remotes/origin/main');
  assert.equal(correr(), 2);
  assert.match(readFileSync(guion, 'utf8'), /2 NO MEDIDO/);
});

test('partes puras: párrafo de varias líneas, números repetidos y fichero de decisiones borrado', () => {
  const texto = `${asiento('039', 'a')}\n(1) detalle\n- más\n\n${asiento('039', 'otro con el mismo número')}\n`;
  assert.deepEqual(asientos(texto).map((a) => a.id), ['L-039', 'L-039']);
  assert.match(asientos(texto)[0].texto, /- más$/);
  assert.equal(compararLedger(texto, `${asiento('039', 'a')}\n(1) detalle\n- más\n`).faltan.length, 1);
  assert.deepEqual(compararDecisiones('D-1 y D-13.2', null).faltan, ['D-1', 'D-13.2']);
});
