/** LEARN-049: los guiones usan GITHUB_TOKEN_CLASIC del .env, no la cuenta activa de gh. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tokenDelEnv, entornoGh } from '../gh-credencial.mjs';

function raizCon(t, contenido) {
  const raiz = mkdtempSync(join(tmpdir(), 'vt-gh-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  if (contenido !== null) writeFileSync(join(raiz, '.env'), contenido);
  return raiz;
}

test('lee GITHUB_TOKEN_CLASIC del .env (CRLF y comillas incluidas)', (t) => {
  const raiz = raizCon(t, 'OTRA=1\r\nGITHUB_TOKEN_CLASIC="ghp_ficticio"\r\nX=2\r\n');
  assert.equal(tokenDelEnv(raiz), 'ghp_ficticio');
});

test('sin GH_TOKEN en el proceso, gh recibe el del .env', (t) => {
  const raiz = raizCon(t, 'GITHUB_TOKEN_CLASIC=ghp_ficticio\n');
  assert.equal(entornoGh({ PATH: 'x' }, raiz).GH_TOKEN, 'ghp_ficticio');
});

test('GITHUB_TOKEN_CLASIC del .env manda sobre un GH_TOKEN heredado', (t) => {
  const raiz = raizCon(t, 'GITHUB_TOKEN_CLASIC=ghp_ficticio\n');
  assert.equal(entornoGh({ GH_TOKEN: 'del-proceso' }, raiz).GH_TOKEN, 'ghp_ficticio');
});

test('sin .env, un GH_TOKEN del proceso se conserva', (t) => {
  const raiz = raizCon(t, null);
  assert.equal(entornoGh({ GH_TOKEN: 'del-proceso' }, raiz).GH_TOKEN, 'del-proceso');
});

test('sin .env ni variable, no inventa nada: gh queda como estaba y el vigía lo reporta', (t) => {
  const raiz = raizCon(t, null);
  assert.equal(tokenDelEnv(raiz), null);
  assert.equal(entornoGh({ PATH: 'x' }, raiz).GH_TOKEN, undefined);
});
