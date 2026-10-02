/**
 * #290: el stack no puede correr `packages/*` más viejos que el árbol sin que el
 * preflight lo diga. El 01-10-2026 el API arrancaba con el `src` del día sobre
 * un `@vt/auth` horneado hacía una semana, y el preflight daba LISTO.
 * Sin Docker: árboles de mentira en un directorio temporal.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluarPaquetes, evaluarEsquema, paquetesDe, huellaDePaquetes, leerSha1sum, montajeDeOtroArbol, veredicto,
  LISTO, NO_LISTO, NO_MEDIDO,
} from '../preflight-entorno.mjs';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));

function arbol(t, ficheros) {
  const raiz = mkdtempSync(join(tmpdir(), 'vt-paquetes-'));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  for (const [ruta, contenido] of Object.entries(ficheros)) {
    mkdirSync(dirname(join(raiz, ruta)), { recursive: true });
    writeFileSync(join(raiz, ruta), contenido);
  }
  return raiz;
}

const MONOREPO = {
  'apps/api/package.json': JSON.stringify({ name: '@vt/api', dependencies: { '@vt/auth': 'workspace:*', pg: '^8' } }),
  'apps/web/package.json': JSON.stringify({ name: '@vt/web', dependencies: { '@vt/ui': 'workspace:*', '@vt/contracts': 'workspace:*' } }),
  'packages/auth/package.json': JSON.stringify({ name: '@vt/auth', dependencies: { '@vt/contracts': 'workspace:*' } }),
  'packages/auth/src/index.ts': 'export const withIdentityContext = 1;\n',
  'packages/contracts/package.json': JSON.stringify({ name: '@vt/contracts' }),
  'packages/contracts/src/index.ts': 'export {};\n',
  'packages/ui/package.json': JSON.stringify({ name: '@vt/ui' }),
  'packages/ui/src/components/button/button.tsx': 'export {};\n',
};

test('los paquetes de una app incluyen los que arrastran sus paquetes, y nada más', (t) => {
  const raiz = arbol(t, MONOREPO);
  assert.deepEqual(paquetesDe('api', raiz), ['auth', 'contracts']);
  assert.deepEqual(paquetesDe('web', raiz), ['contracts', 'ui']);
});

test('en el árbol real el API depende de auth y contracts, que son los que compose monta', () => {
  assert.deepEqual(paquetesDe('api', RAIZ), ['auth', 'contracts']);
  const compose = readFileSync(join(RAIZ, 'docker-compose.yml'), 'utf8');
  const api = compose.slice(compose.indexOf('\n  api:'), compose.indexOf('\n  web:'));
  for (const p of paquetesDe('api', RAIZ)) assert.ok(api.includes(`./packages/${p}/src:/app/packages/${p}/src`), `el servicio api no monta packages/${p}/src`);
  const web = compose.slice(compose.indexOf('\n  web:'));
  for (const p of paquetesDe('web', RAIZ)) assert.ok(web.includes(`./packages/${p}/src:/app/packages/${p}/src`), `el servicio web no monta packages/${p}/src`);
});

test('contenedor con los mismos ficheros que el árbol: LISTO', (t) => {
  const raiz = arbol(t, MONOREPO);
  const enArbol = huellaDePaquetes(['auth', 'contracts'], raiz);
  assert.deepEqual([...enArbol.keys()].sort(), [
    'packages/auth/package.json', 'packages/auth/src/index.ts', 'packages/contracts/package.json', 'packages/contracts/src/index.ts',
  ]);
  const r = evaluarPaquetes({ contenedor: 'vt_api', servicio: 'api', enArbol, enContenedor: new Map(enArbol) });
  assert.equal(r.estado, LISTO);
  assert.match(r.detalle, /4 ficheros/);
});

test('un paquete horneado más viejo que el árbol es NO LISTO: dice cuántos, cuál y cómo arreglarlo', (t) => {
  const raiz = arbol(t, MONOREPO);
  const horneado = huellaDePaquetes(['auth', 'contracts'], raiz);
  // El árbol avanza —#254 añadió withIdentityContext— y la imagen se queda atrás.
  writeFileSync(join(raiz, 'packages/auth/src/index.ts'), 'export const withIdentityContext = 2;\n');
  writeFileSync(join(raiz, 'packages/auth/src/nuevo.ts'), 'export {};\n');
  const r = evaluarPaquetes({ contenedor: 'vt_api', servicio: 'api', enArbol: huellaDePaquetes(['auth', 'contracts'], raiz), enContenedor: horneado });
  assert.equal(r.estado, NO_LISTO);
  assert.match(r.detalle, /2 fichero\(s\)/);
  assert.match(r.detalle, /packages\/auth\/src\/index\.ts/);
  assert.match(r.detalle, /docker compose up -d --build api/);
  assert.equal(veredicto([{ nombre: 'base', estado: LISTO }, r]).codigo, 1, 'con esto el preflight no puede dar LISTO');
});

test('un fichero que sobra en el contenedor (borrado en el árbol) también cuenta', (t) => {
  const raiz = arbol(t, MONOREPO);
  const enArbol = huellaDePaquetes(['contracts'], raiz);
  const enContenedor = new Map([...enArbol, ['packages/contracts/src/retirado.ts', 'f'.repeat(40)]]);
  const r = evaluarPaquetes({ contenedor: 'vt_web', servicio: 'web', enArbol, enContenedor });
  assert.equal(r.estado, NO_LISTO);
  assert.match(r.detalle, /retirado\.ts/);
});

test('sin poder leer el contenedor es NO MEDIDO, nunca LISTO', () => {
  assert.equal(evaluarPaquetes({ contenedor: 'vt_api', servicio: 'api', enArbol: new Map([['a', 'b']]), enContenedor: null }).estado, NO_MEDIDO);
  assert.equal(evaluarPaquetes({ contenedor: 'vt_api', servicio: 'api', enArbol: new Map(), enContenedor: new Map() }).estado, NO_MEDIDO);
});

test('la salida de sha1sum se lee con y sin ./ y con finales de línea de Windows', () => {
  const a = 'a'.repeat(40);
  const b = 'b'.repeat(40);
  const mapa = leerSha1sum(`${a}  packages/auth/src/index.ts\r\n${b}  ./packages/auth/package.json\n\nruido\n`);
  assert.deepEqual([...mapa], [['packages/auth/src/index.ts', a], ['packages/auth/package.json', b]]);
});

test('montado desde otro árbol: se dice de dónde, y no se manda reconstruir la imagen', () => {
  const montajes = [
    { Type: 'bind', Source: 'F:\\Code\\VT\\apps\\web\\src', Destination: '/app/apps/web/src' },
    { Type: 'bind', Source: 'F:\\Code\\VT\\packages\\ui\\src', Destination: '/app/packages/ui/src' },
  ];
  assert.equal(montajeDeOtroArbol(montajes, 'F:\\Code\\VT'), null);
  assert.equal(montajeDeOtroArbol(montajes, 'f:/code/vt/'), null);
  // Un worktree vive dentro del árbol principal: prefijo común no es «el mismo árbol».
  assert.equal(montajeDeOtroArbol(montajes, 'F:\\Code\\VT\\.claude\\worktrees\\x'), 'F:\\Code\\VT\\packages\\ui\\src');
  assert.equal(montajeDeOtroArbol([{ Type: 'bind', Source: 'F:\\Code\\VT\\.claude\\worktrees\\x\\packages\\ui\\src', Destination: '/app/packages/ui/src' }], 'F:\\Code\\VT'),
    'F:\\Code\\VT\\.claude\\worktrees\\x\\packages\\ui\\src');
  assert.equal(montajeDeOtroArbol([], 'F:\\Code\\VT'), null);

  const r = evaluarPaquetes({ contenedor: 'vt_web', servicio: 'web', enArbol: new Map([['p', '1']]), enContenedor: new Map([['p', '2']]), otroArbol: 'F:\\Code\\VT\\packages\\ui\\src' });
  assert.equal(r.estado, NO_LISTO);
  assert.match(r.detalle, /no es este árbol/);
  assert.doesNotMatch(r.detalle, /--build/);
});

test('a la base que le falta una migración se le dice cómo aplicarla sin psql en el host', () => {
  const r = evaluarEsquema({ base: 'vt', enDisco: ['0001_a.sql', '0002_b.sql'], aplicadas: ['0001_a.sql'] });
  assert.equal(r.estado, NO_LISTO);
  assert.match(r.detalle, /faltan 1 de 2/);
  assert.match(r.detalle, /PSQL_BIN="docker exec -i -e PGUSER=vt_migrator -e PGDATABASE=vt vt_postgres psql"/);
  assert.match(r.detalle, /scripts\/migrar\.mjs --aplicar/);
});
