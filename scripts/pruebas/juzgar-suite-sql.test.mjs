/**
 * El juez de las suites SQL (`scripts/juzgar-suite-sql.mjs`) y el MÍNIMO de
 * veredictos que una suite puede declarar (#343, Q-4 del CONTRA, 13-10-2026).
 *
 * El juez contaba los «PASA» y las «FALLA» que SALÍAN, sin saber cuántos tenían
 * que salir. Medido: `m04-la-invitada-lee-y-responde.sql` cortada antes de
 * INV-09 daba «32 PASA, 0 FALLA», exit 0, con 87 casos sin correr. Una suite
 * que pierde casos se leía igual que una que los pasa todos.
 *
 * Ahora una suite puede decir en su cabecera `-- juez: al menos N PASA`. Aquí se
 * prueba:
 *   · que SIN esa línea el juez hace exactamente lo de antes —incluido el punto
 *     ciego: es la línea la que lo cierra, y eso también se deja escrito—;
 *   · que CON ella una suite corta se pone roja;
 *   · que una declaración mal escrita no se lee como un comentario más;
 *   · y que las dos suites de #343 la llevan, con el número que les corresponde.
 *
 * El juez es un guion que lee su entrada y sale: se le llama como lo llama la
 * puerta, con la suite, el archivo de errores y la salida de psql por la
 * entrada estándar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const JUEZ = fileURLToPath(new URL('../juzgar-suite-sql.mjs', import.meta.url));
const SUITES = fileURLToPath(new URL('../../db/tests/', import.meta.url));

/**
 * Corre el juez. `suite` es el texto del .sql; `salida`, lo que psql habría
 * escrito por stdout; `errores`, lo que habría escrito por stderr.
 */
function juzgar({ suite, salida = '', errores = '', unaEntrada = false }) {
  const dir = mkdtempSync(join(tmpdir(), 'vt-juez-'));
  try {
    const rutaSuite = join(dir, 'suite.sql');
    const rutaErrores = join(dir, 'suite.err');
    writeFileSync(rutaSuite, suite);
    writeFileSync(rutaErrores, errores);
    // `unaEntrada`: el modo de usarlo a mano, `psql … 2>&1 | juez <suite>`. Lo
    // que psql escribió por stderr llega MEZCLADO en `salida`.
    const argumentos = unaEntrada ? [JUEZ, rutaSuite] : [JUEZ, rutaSuite, rutaErrores];
    const r = spawnSync(process.execPath, argumentos, { input: salida, encoding: 'utf8' });
    return { codigo: r.status, texto: r.stdout };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Una suite de veredictos de tres casos. `cabecera` va delante de la primera sentencia. */
const suiteDeVeredictos = (cabecera = '') =>
  `-- una suite de ataque\n${cabecera}\\set ON_ERROR_STOP on\n` +
  "SELECT 'PASA  C-1 (uno)' AS resultado;\n" +
  "SELECT 'PASA  C-2 (dos)' AS resultado;\n" +
  "SELECT 'PASA  C-3 (tres)' AS resultado;\n";

/** Lo que psql imprime por cada veredicto: la cabecera de la columna y la fila. */
const filas = (...veredictos) => veredictos.map((v) => `    resultado\n-----------------\n ${v}\n(1 row)\n`).join('\n');
const TRES = filas('PASA  C-1 (uno)', 'PASA  C-2 (dos)', 'PASA  C-3 (tres)');
const DOS = filas('PASA  C-1 (uno)', 'PASA  C-2 (dos)');
const DECLARA_TRES = '-- juez: al menos 3 PASA\n';

// ── Sin la línea: como antes ────────────────────────────────────────────────

test('sin declaración, una suite de veredictos se juzga como siempre', () => {
  const r = juzgar({ suite: suiteDeVeredictos(), salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA\n');
  assert.equal(r.codigo, 0);
});

test('sin declaración, la suite cortada sigue pasando: ése es el punto ciego que la línea cierra', () => {
  const r = juzgar({ suite: suiteDeVeredictos(), salida: DOS });
  assert.equal(r.texto, 'suite.sql: 2 PASA, 0 FALLA\n');
  assert.equal(r.codigo, 0);
});

test('sin declaración, una FALLA y un ERROR suelto siguen siendo rojo', () => {
  const conFalla = juzgar({ suite: suiteDeVeredictos(), salida: filas('PASA  C-1 (uno)', 'FALLA C-2 (dos)') });
  assert.equal(conFalla.codigo, 1);
  assert.match(conFalla.texto, /^suite\.sql: 1 PASA, 1 FALLA — 1 problema\(s\)\n {4}· FALLA C-2 \(dos\)\n$/);

  const conError = juzgar({ suite: suiteDeVeredictos(), salida: TRES, errores: 'psql:<stdin>:4: ERROR:  algo se rompió\n' });
  assert.equal(conError.codigo, 1);
  assert.match(conError.texto, /error fuera de todo bloque — línea 4: algo se rompió/);
});

test('sin declaración, una suite de bloques rotulados se juzga por sus bloques', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n' +
    "\\echo '=== (2) DEBE PASAR: leer lo propio ==='\n" +
    'SELECT 1;\n';
  const salida = '=== (1) DEBE FALLAR: escribir sin permiso ===\n=== (2) DEBE PASAR: leer lo propio ===\n';

  const bien = juzgar({ suite, salida, errores: 'psql:<stdin>:2: ERROR:  permission denied for table t\n' });
  assert.equal(bien.texto, 'suite.sql: 2 de 2 bloques\n');
  assert.equal(bien.codigo, 0);

  const sinRechazo = juzgar({ suite, salida });
  assert.equal(sinRechazo.codigo, 1);
  assert.match(sinRechazo.texto, /«DEBE FALLAR: escribir sin permiso».*no fue rechazado por el motor/);
});

test('una línea que nombra al juez en prosa no es una declaración', () => {
  const cabecera =
    '-- Esta suite la lee el juez: imprime un veredicto por caso.\n' +
    '-- El juez: scripts/juzgar-suite-sql.mjs.\n' +
    '--   (juez: ver arriba)\n';
  const r = juzgar({ suite: suiteDeVeredictos(cabecera), salida: DOS });
  assert.equal(r.texto, 'suite.sql: 2 PASA, 0 FALLA\n');
  assert.equal(r.codigo, 0);
});

// ── Con la línea ────────────────────────────────────────────────────────────

test('con el mínimo declarado y todos sus veredictos, pasa y lo dice', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

test('con el mínimo declarado, la suite cortada se pone roja y dice cuántos faltan', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: DOS });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 2 PASA, 0 FALLA · mínimo declarado 3 — 1 problema(s)\n' +
      '    · declara al menos 3 PASA y sólo salieron 2 veredicto(s) distintos: faltan 1 — la suite no corrió entera o perdió casos\n',
  );
});

// Hasta #361 una suite con mínimo se juzgaba SÓLO por sus veredictos, y una
// suite de bloques no podía declarar nada: cero veredictos eran cero de N. Desde
// #361 un bloque rotulado que salió es un caso más —en una suite de bloques, lo
// único que hay que contar—, así que las 33 pueden declarar su mínimo.
test('con el mínimo declarado, cada bloque rotulado que salió es un caso: uno de dos declarados es rojo, aunque esté bien', () => {
  const cuerpo =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n';
  const salida = '=== (1) DEBE FALLAR: escribir sin permiso ===\n';
  const errores = 'psql:<stdin>:3: ERROR:  permission denied for table t\n';

  const justo = juzgar({ suite: '-- juez: al menos 1 PASA\n' + cuerpo, salida, errores });
  assert.equal(justo.texto, 'suite.sql: 1 de 1 bloques · mínimo declarado 1\n');
  assert.equal(justo.codigo, 0);

  const conLinea = juzgar({ suite: '-- juez: al menos 2 PASA\n' + cuerpo, salida, errores });
  assert.equal(conLinea.codigo, 1);
  assert.equal(
    conLinea.texto,
    'suite.sql: 1 de 1 bloques · mínimo declarado 2 — 1 problema(s)\n' +
      '    · declara al menos 2 PASA y sólo salieron 1 caso(s) distintos —0 veredicto(s) y 1 bloque(s)—: ' +
      'faltan 1 — la suite no corrió entera o perdió casos\n',
  );
});

test('un bloque cuenta para el mínimo sólo si su rótulo salió: los que no corrieron no suman', () => {
  const suite =
    '-- juez: al menos 2 PASA\n' +
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n' +
    "\\echo '=== (2) EL LADO QUE DEBE PASAR: leer lo propio ==='\n" +
    'SELECT 1;\n';
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: escribir sin permiso ===\n',
    errores: 'psql:<stdin>:3: ERROR:  permission denied for table t\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 1 de 2 bloques · mínimo declarado 2 — 2 problema\(s\)\n/);
  assert.match(r.texto, /1 de 2 bloque\(s\) no salieron en la salida, desde «EL LADO QUE DEBE PASAR: leer lo propio» \(línea 4\)/);
  assert.match(r.texto, /sólo salieron 1 caso\(s\) distintos —0 veredicto\(s\) y 1 bloque\(s\)—: faltan 1/);
});

test('es un mínimo: más PASA de los declarados no es un fallo', () => {
  const r = juzgar({ suite: suiteDeVeredictos('-- juez: al menos 2 PASA\n'), salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 2\n');
  assert.equal(r.codigo, 0);
});

test('el mínimo no ablanda nada: una FALLA es rojo, y no se cuenta además como veredicto que falta', () => {
  const r = juzgar({
    suite: suiteDeVeredictos(DECLARA_TRES),
    salida: filas('PASA  C-1 (uno)', 'FALLA C-2 (dos)', 'PASA  C-3 (tres)'),
  });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 2 PASA, 1 FALLA · mínimo declarado 3 — 1 problema(s)\n    · FALLA C-2 (dos)\n',
  );
});

test('con el mínimo cumplido, un ERROR suelto sigue siendo rojo', () => {
  const r = juzgar({
    suite: suiteDeVeredictos(DECLARA_TRES),
    salida: TRES,
    errores: 'psql:<stdin>:5: ERROR:  algo se rompió\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /error fuera de todo bloque — línea 5: algo se rompió/);
});

// ── Se cuentan casos, no líneas (segundo CONTRA, H-3) ───────────────────────
// Medido sobre la suite de verdad: sin INV-21b y con el veredicto de otro caso
// repetido, seguían saliendo N líneas «PASA» y el mínimo se daba por cumplido.

test('perder un caso y repetir el veredicto de otro no completa el mínimo', () => {
  const r = juzgar({
    suite: suiteDeVeredictos(DECLARA_TRES),
    salida: filas('PASA  C-1 (uno)', 'PASA  C-1 (uno)', 'PASA  C-3 (tres)'),
  });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3 — 2 problema(s)\n' +
      '    · el veredicto de «C-1» salió 2 veces: cada caso se juzga una vez, y repetido no completa el mínimo\n' +
      '    · declara al menos 3 PASA y sólo salieron 2 veredicto(s) distintos: faltan 1 — la suite no corrió entera o perdió casos\n',
  );
});

test('el mismo veredicto tres veces son un caso, no tres', () => {
  const r = juzgar({
    suite: suiteDeVeredictos(DECLARA_TRES),
    salida: filas('PASA  C-1 (uno)', 'PASA  C-1 (uno)', 'PASA  C-1 (uno)'),
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /el veredicto de «C-1» salió 3 veces/);
  assert.match(r.texto, /sólo salieron 1 veredicto\(s\) distintos: faltan 2/);
});

test('una consulta que devuelve tres filas con el mismo veredicto no vale por tres casos', () => {
  const salida = '    resultado\n-----------------\n PASA  C-1 (uno)\n PASA  C-1 (uno)\n PASA  C-1 (uno)\n(3 rows)\n';
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /el veredicto de «C-1» salió 3 veces/);
});

test('un caso repetido es un problema aunque la suite llegue al mínimo', () => {
  const r = juzgar({
    suite: suiteDeVeredictos('-- juez: al menos 2 PASA\n'),
    salida: filas('PASA  C-1 (uno)', 'PASA  C-1 (uno)', 'PASA  C-2 (dos)', 'PASA  C-3 (tres)'),
  });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 4 PASA, 0 FALLA · mínimo declarado 2 — 1 problema(s)\n' +
      '    · el veredicto de «C-1» salió 2 veces: cada caso se juzga una vez, y repetido no completa el mínimo\n',
  );
});

test('un caso que sale PASA y también FALLA se cuenta una vez, y es dos problemas: la FALLA y la repetición', () => {
  const r = juzgar({
    suite: suiteDeVeredictos(DECLARA_TRES),
    salida: filas('PASA  C-1 (uno)', 'FALLA C-1 (uno)', 'PASA  C-2 (dos)', 'PASA  C-3 (tres)'),
  });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 3 PASA, 1 FALLA · mínimo declarado 3 — 2 problema(s)\n' +
      '    · FALLA C-1 (uno)\n' +
      '    · el veredicto de «C-1» salió 2 veces: cada caso se juzga una vez, y repetido no completa el mínimo\n',
  );
});

test('sin declaración, un veredicto repetido se juzga como siempre: por líneas', () => {
  const r = juzgar({
    suite: suiteDeVeredictos(),
    salida: filas('PASA  C-1 (uno)', 'PASA  C-1 (uno)', 'PASA  C-1 (uno)'),
  });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA\n');
  assert.equal(r.codigo, 0);
});

// ── Una declaración mal escrita no protege nada, y tiene que verse ──────────

for (const linea of [
  '-- juez: al menos tres PASA',
  '-- juez: como mínimo 3 PASA',
  '-- juez: al menos 3 PASAN',
  '-- juez: al menos 3',
  '-- juez: al menos 3 pasa',
  '-- juez: al menos -3 PASA',
  '-- juez:',
]) {
  test(`una declaración que no se entiende es rojo, con todos los veredictos en verde: «${linea}»`, () => {
    const r = juzgar({ suite: suiteDeVeredictos(linea + '\n'), salida: TRES });
    assert.equal(r.codigo, 1);
    assert.match(r.texto, /línea 2: declaración para el juez que no se entiende/);
    assert.match(r.texto, /«-- juez: al menos N PASA»/);
  });
}

// ── La que ni siquiera empieza por «-- juez:» (segundo CONTRA, H-4) ─────────
// Con una errata en la clave la línea era un comentario cualquiera: la suite no
// declaraba nada y, cortada, volvía a dar verde.

for (const linea of [
  '-- juez al menos 3 PASA',
  '-- jues: al menos 3 PASA',
  '-- juez ; al menos 3 PASA',
  '-- Juez. al menos 3 PASA',
  '--  al menos 3 PASA',
  '/* juez: al menos 3 PASA */',
  '-- * juez: al menos 3 PASA',
]) {
  test(`una errata en la clave no deja la suite sin mínimo: «${linea}»`, () => {
    const cortada = juzgar({ suite: suiteDeVeredictos(linea + '\n'), salida: DOS });
    assert.equal(cortada.codigo, 1);
    assert.match(cortada.texto, /línea 2: parece la declaración del mínimo y no lo es/);
    assert.match(cortada.texto, /«-- juez: al menos N PASA», sola en su línea/);

    // Y con todos sus veredictos también: el problema es la línea, no lo que salió.
    const entera = juzgar({ suite: suiteDeVeredictos(linea + '\n'), salida: TRES });
    assert.equal(entera.codigo, 1);
    assert.match(entera.texto, /^suite\.sql: 3 PASA, 0 FALLA — 1 problema\(s\)\n/);
  });
}

test('también dentro de un comentario de bloque de varias líneas', () => {
  const r = juzgar({ suite: suiteDeVeredictos('/*\n * juez: al menos 3 PASA\n */\n'), salida: DOS });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /línea 3: parece la declaración del mínimo y no lo es/);
});

test('y en el comentario que sigue a una sentencia', () => {
  const r = juzgar({ suite: suiteDeVeredictos() + 'SELECT 1; -- juez: al menos 3 PASA\n', salida: DOS });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /línea 6: parece la declaración del mínimo y no lo es/);
});

test('una declaración buena no tapa otra línea que se le parece', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES + '-- (antes: al menos 2 PASA)\n'), salida: TRES });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3 — 1 problema(s)\n' +
      '    · línea 3: parece la declaración del mínimo y no lo es — «-- (antes: al menos 2 PASA)» ' +
      '(la que se lee es «-- juez: al menos N PASA», sola en su línea)\n',
  );
});

test('una frase sin número, o la misma frase dentro de una sentencia, no es una declaración', () => {
  const suite =
    suiteDeVeredictos('-- deben salir al menos tres PASA, uno por caso\n') +
    "SELECT 'al menos 3 PASA de margen' AS nota;\n";
  const r = juzgar({ suite, salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA\n');
  assert.equal(r.codigo, 0);
});

test('el precio: un comentario en prosa que diga «al menos 3 PASA» se toma por una declaración mal escrita', () => {
  const r = juzgar({ suite: suiteDeVeredictos('-- esta suite imprime al menos 3 PASA\n'), salida: TRES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /línea 2: parece la declaración del mínimo y no lo es/);
});

test('la clave se reconoce aunque cambie de caja, para que una errata no la esconda', () => {
  const bien = juzgar({ suite: suiteDeVeredictos('--JUEZ : al menos 3 PASA\n'), salida: DOS });
  assert.equal(bien.codigo, 1);
  assert.match(bien.texto, /declara al menos 3 PASA y sólo salieron 2/);
});

test('un mínimo de cero no protege nada', () => {
  const r = juzgar({ suite: suiteDeVeredictos('-- juez: al menos 0 PASA\n'), salida: TRES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /línea 2: un mínimo de 0 PASA no protege nada/);
});

test('declararlo dos veces es rojo, aunque digan lo mismo', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES + DECLARA_TRES), salida: TRES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /declara su mínimo 2 veces \(3, 3\): tiene que ser una/);
});

test('la declaración va en la cabecera: después de la primera sentencia, una suite cortada la perdería', () => {
  const suite = suiteDeVeredictos() + DECLARA_TRES;
  const r = juzgar({ suite, salida: TRES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /línea 6: la declaración del mínimo va en la cabecera, antes de la primera sentencia \(línea 2\)/);
});

// Hasta #361 decía «no vuelve a juzgarse por bloques»: con una declaración, la
// suite pasaba a juzgarse sólo por veredictos. Desde #361 los bloques se juzgan
// siempre; lo que se mantiene es lo que importaba: la errata no da verde.
test('una suite que quiso un mínimo y lo escribió mal es roja, aunque sus bloques estén bien', () => {
  const suite =
    '-- juez: al menos dos PASA\n' +
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n';
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: escribir sin permiso ===\n',
    errores: 'psql:<stdin>:3: ERROR:  permission denied for table t\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 1 de 1 bloques — 1 problema\(s\)\n/);
  assert.match(r.texto, /línea 1: declaración para el juez que no se entiende/);
});

// ── Un corte a media suite es rojo, declare o no su mínimo (#361) ──────────
// Las salidas son las REALES, medidas el 14-10-2026 con psql 18.6 contra una
// copia de `m01-auditoria-de-membresia.sql` (nueve casos) terminada en la línea
// 118 con `pg_terminate_backend`: psql salió con 2 y escribió esto.

const M01_CORTADA_SALIDA = [
  'SET', 'BEGIN', 'INSERT 0 1', 'INSERT 0 1', 'INSERT 0 1', 'INSERT 0 1', 'INSERT 0 1', 'COMMIT',
  '-- (1) revocar como /admin/memberships: inquilino, UPDATE y luego la fila de la app',
  'BEGIN', 'UPDATE 1', 'INSERT 0 1', 'COMMIT', 'BEGIN',
  '                               resultado                                ',
  '------------------------------------------------------------------------',
  ' PASA  #252-1 (revocar: 1 fila, MembershipRevoked, con actor, en UnACh)',
  '(1 row)', '', 'COMMIT',
  '-- (2) reactivar con el inquilino ya fijado: 1 fila por cambio, no 2',
  'BEGIN', 'UPDATE 1', 'INSERT 0 1', 'COMMIT', 'BEGIN',
  '                                  resultado                                   ',
  '------------------------------------------------------------------------------',
  ' PASA  #252-2 (reactivar: 1 fila, MembershipReactivated, con actor, en UnACh)',
  '(1 row)', '', 'COMMIT',
  '-- (3) reactivar con el inquilino de OTRA organizacion: no cambia nada y no hay filas del motor (#254)',
  'RESET', '',
].join('\n');
/** Lo que psql escribe al perder la conexión (FATAL + «server closed» + «connection … lost»). */
const corteEn = (linea) =>
  `psql:<stdin>:${linea}: FATAL:  terminating connection due to administrator command\n` +
  `psql:<stdin>:${linea}: server closed the connection unexpectedly\n` +
  '\tThis probably means the server terminated abnormally\n' +
  '\tbefore or while processing the request.\n' +
  `psql:<stdin>:${linea}: error: connection to server was lost\n`;
const M01_CORTADA_ERRORES = corteEn(118);
const CORTE_118 = /la sesión de psql se cortó en la línea 118 — FATAL: {2}terminating connection due to administrator command/;
/** Lo que el juez lee de la suite de verdad: sus nueve casos no están en la cabecera. */
const suiteM01 = (cabecera = '') => `-- m01-auditoria-de-membresia.sql\n${cabecera}\\set ON_ERROR_STOP off\nBEGIN;\n`;

test('la salida real de una suite cortada sin declaración es rojo, y dice dónde se cortó (antes: «2 PASA, 0 FALLA», exit 0)', () => {
  const r = juzgar({ suite: suiteM01(), salida: M01_CORTADA_SALIDA, errores: M01_CORTADA_ERRORES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 2 PASA, 0 FALLA/);
  assert.match(r.texto, CORTE_118);
  // Las tres líneas del mismo corte son UN problema, no tres.
  assert.equal((r.texto.match(/se cortó/g) ?? []).length, 1);
});

test('con su mínimo declarado, la suite cortada dice el corte además de los casos que faltan', () => {
  const r = juzgar({ suite: suiteM01('-- juez: al menos 9 PASA\n'), salida: M01_CORTADA_SALIDA, errores: M01_CORTADA_ERRORES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, CORTE_118);
  assert.match(r.texto, /declara al menos 9 PASA y sólo salieron 2 veredicto\(s\) distintos: faltan 7/);
});

test('un corte DESPUÉS del último veredicto es rojo aunque la suite llegue a su mínimo (antes: verde)', () => {
  const r = juzgar({ suite: suiteM01('-- juez: al menos 2 PASA\n'), salida: M01_CORTADA_SALIDA, errores: M01_CORTADA_ERRORES });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 2 PASA, 0 FALLA · mínimo declarado 2 — 1 problema(s)\n' +
      '    · la sesión de psql se cortó en la línea 118 — FATAL:  terminating connection due to administrator command: ' +
      'lo que venía después no corrió, y sus veredictos no salieron\n',
  );
});

test('un corte en una suite de bloques es rojo aunque los bloques que faltan fueran a pasar (antes: «2 de 2 bloques»)', () => {
  // Medido sobre `m12-el-gasto-no-se-edita.sql` cortada antes del bloque (10):
  // «10 de 10 bloques», exit 0. Aquí, la misma forma en pequeño.
  const suite =
    '-- una suite de bloques\n' +
    '\\set ON_ERROR_STOP off\n' +
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n' +
    "\\echo '=== (2) EL LADO QUE DEBE PASAR: leer lo propio ==='\n" +
    'SELECT pg_sleep(6);\n';
  const salida = '=== (1) DEBE FALLAR: escribir sin permiso ===\n=== (2) EL LADO QUE DEBE PASAR: leer lo propio ===\n';
  const errores = 'psql:<stdin>:4: ERROR:  permission denied for table t\n' + corteEn(6);
  const r = juzgar({ suite, salida, errores });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 2 de 2 bloques — 1 problema\(s\)\n/);
  assert.match(r.texto, /se cortó en la línea 6 — FATAL:/);
});

test('el corte también se ve en el modo de una sola entrada, mezclado con la salida', () => {
  const r = juzgar({ suite: suiteM01('-- juez: al menos 2 PASA\n'), salida: M01_CORTADA_SALIDA + M01_CORTADA_ERRORES, unaEntrada: true });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, CORTE_118);
});

test('un FATAL sin prefijo de línea, o una sesión sin conexión, también son un corte', () => {
  for (const errores of [
    'FATAL:  terminating connection due to idle-in-transaction timeout\n',
    'psql:<stdin>:9: You are currently not connected to a database.\n',
    'psql:<stdin>:9: could not receive data from server: Connection reset by peer\n',
  ]) {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES, errores });
    assert.equal(r.codigo, 1, errores);
    assert.match(r.texto, /la sesión de psql se cortó/, errores);
  }
});

test('psql matado a media suite —sin una línea en stderr— lo ve el mínimo declarado', () => {
  // Medido: `kill -9` al psql de la misma copia de m01; sale con 137, stderr
  // vacío y la salida truncada en el mismo punto. No hay mensaje que leer: sólo
  // el mínimo lo distingue de una suite entera.
  const truncada = M01_CORTADA_SALIDA.replace(/RESET\n$/, '');
  const r = juzgar({ suite: suiteM01('-- juez: al menos 9 PASA\n'), salida: truncada, errores: '' });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /declara al menos 9 PASA y sólo salieron 2 veredicto\(s\) distintos: faltan 7/);
});

test('un error del propio psql —una metaorden que no existe, un \\i sin archivo— es rojo (antes: verde)', () => {
  // Medido: con ON_ERROR_STOP off psql escribe «error:» en minúsculas, sigue y sale con 0.
  for (const [errores, dice] of [
    ['psql:<stdin>:3: error: invalid command \\ecco\n', /psql no ejecutó la línea 3: invalid command \\ecco/],
    ['psql:<stdin>:5: error: /no/existe.sql: No such file or directory\n', /psql no ejecutó la línea 5: \/no\/existe\.sql/],
  ]) {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES, errores });
    assert.equal(r.codigo, 1);
    assert.match(r.texto, dice);
  }
});

test('los avisos del motor no son un corte: un WARNING sigue sin pesar', () => {
  // `plataforma-solo-por-su-funcion.sql` deja tres de éstos en una corrida sana.
  const errores = 'psql:<stdin>:256: WARNING:  no privileges were granted for "platform_admin"\n';
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES, errores });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

// ── Sólo cuenta lo que sale por el cauce de veredictos (#361) ──────────────
// Un veredicto es una FILA de una tabla de resultados. Las tres entradas de
// abajo daban verde con el juez anterior: el «PASA C-3» de fuera completaba el
// mínimo de una suite que había perdido C-3.

test('un \\echo que dice «PASA …» no es un veredicto (antes: completaba el mínimo)', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: DOS + 'PASA  C-3 (tres)\n' });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 2 PASA, 0 FALLA · mínimo declarado 3 · 1 PASA fuera del cauce de veredictos (no cuentan) — 1 problema(s)\n' +
      '    · declara al menos 3 PASA y sólo salieron 2 veredicto(s) distintos: faltan 1 — la suite no corrió entera o perdió casos\n',
  );
});

test('un NOTICE con «PASA …» no es un veredicto en el modo de una sola entrada (antes: lo completaba)', () => {
  const salida = DOS + 'psql:<stdin>:5: NOTICE:  PASA  C-3 (tres)\n';
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida, unaEntrada: true });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /· 1 PASA fuera del cauce de veredictos \(no cuentan\)/);
  assert.match(r.texto, /sólo salieron 2 veredicto\(s\) distintos: faltan 1/);
});

test('ni con el archivo de errores aparte: el NOTICE se cuenta como fuera del cauce, no como caso', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: DOS, errores: 'psql:<stdin>:5: NOTICE:  PASA  C-3 (tres)\n' });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 2 PASA, 0 FALLA · mínimo declarado 3 · 1 PASA fuera del cauce/);
});

test('una línea con forma de fila que no está en una tabla tampoco cuenta', () => {
  for (const intruso of [
    ' PASA  C-3 (tres)\n', // un \echo con el espacio delante
    '-----------------\n PASA  C-3 (tres)\n', // un separador sin cabecera
    'resultado\n-----------------\n PASA  C-3 (tres)\n', // una tabla sin pie
    'resultado\n-----------------\n PASA  C-3 (tres)\n(2 rows)\n', // un pie que cuenta más filas de las que hay
  ]) {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: DOS + '\n' + intruso });
    assert.equal(r.codigo, 1, JSON.stringify(intruso));
    assert.match(r.texto, /faltan 1/, JSON.stringify(intruso));
  }
});

test('el cauce es asimétrico: fuera de él una FALLA sigue siendo roja', () => {
  // El control: un \echo con FALLA ya era rojo y lo sigue siendo.
  const eco = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES + 'FALLA C-9 (por \\echo)\n' });
  assert.equal(eco.codigo, 1);
  assert.match(eco.texto, /una FALLA fuera del cauce de veredictos .* — FALLA C-9 \(por \\echo\)/);

  // Nuevo: un NOTICE con FALLA en el archivo de errores no lo leía nadie.
  const aviso = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES, errores: 'psql:<stdin>:4: NOTICE:  FALLA C-9 (por aviso)\n' });
  assert.equal(aviso.codigo, 1);
  assert.match(aviso.texto, /una FALLA fuera del cauce de veredictos .* — psql:<stdin>:4: NOTICE: {2}FALLA C-9 \(por aviso\)/);
});

test('un RAISE EXCEPTION «FALLA …» dentro de un bloque «DEBE FALLAR» no es el rechazo que el bloque esperaba (antes: verde)', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    "DO $$ BEGIN INSERT INTO t VALUES (1); RAISE EXCEPTION 'FALLA C-1 (la inserción fue aceptada)'; END $$;\n";
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: escribir sin permiso ===\n',
    errores: 'psql:<stdin>:2: ERROR:  FALLA C-1 (la inserción fue aceptada)\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /una FALLA fuera del cauce de veredictos .* — psql:<stdin>:2: ERROR: {2}FALLA C-1/);
});

// ── Un PASA que en su texto dice « FALLA » es un PASA (#361) ────────────────

test('un PASA cuyo texto contiene « FALLA » se lee como PASA (antes: como FALLA, un falso rojo)', () => {
  const salida = filas('PASA  C-1 (uno)', 'PASA  C-2 (si FALLA el control, se ve aquí)', 'PASA  C-3 (tres)');
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

test('lo contrario no: una FALLA cuyo texto dice « PASA » sigue siendo FALLA', () => {
  const salida = filas('PASA  C-1 (uno)', 'FALLA C-2 (el motor dejó que PASA x)', 'PASA  C-3 (tres)');
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 2 PASA, 1 FALLA/);
});

test('manda la primera celda que empieza por PASA o FALLA; si ninguna empieza así, una FALLA en la fila sigue ganando', () => {
  const tabla = (fila) => `  caso | resultado\n------+-----------\n${fila}\n(1 row)\n`;
  const varias = filas('PASA  C-1 (uno)', 'PASA  C-2 (dos)') + tabla(' C-3  | PASA  C-3 (si FALLA, se ve)');
  const enOtraCelda = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: varias });
  assert.equal(enOtraCelda.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');

  const amedias = filas('PASA  C-1 (uno)', 'PASA  C-2 (dos)') + tabla(' C-3  | resultado: FALLA C-3');
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: amedias });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 2 PASA, 1 FALLA/);
});

// ── Una suite que mezcla bloques y veredictos se juzga por los dos (#361) ──
// `archivos-append-only.sql` y `cobertura-territorial.sql` rotulan bloques
// «DEBE FALLAR» e imprimen veredictos. Con un solo veredicto, el juez anterior
// dejaba de mirar los bloques: un ataque que el motor ya no rechazaba, o un
// ERROR en el lado que debe pasar, daban verde.

/** La forma de `archivos-append-only.sql`, en pequeño. */
const MEZCLADA =
  "\\echo '=== (1) EL LADO QUE DEBE PASAR: se sube una primera versión ==='\n" + // 1
  'INSERT INTO file_asset VALUES (1);\n' + // 2
  "SELECT 'PASA STO-001-el-historial-se-acumula' AS veredicto;\n" + // 3
  "\\echo '=== (2) DEBE FALLAR: reescribir el contenido de una carga anterior ==='\n" + // 4
  "UPDATE file_asset SET content = '\\x00';\n"; // 5
const MEZCLADA_SALIDA =
  '=== (1) EL LADO QUE DEBE PASAR: se sube una primera versión ===\n' +
  'INSERT 0 1\n' +
  '              veredicto              \n' +
  '--------------------------------------\n' +
  ' PASA STO-001-el-historial-se-acumula\n' +
  '(1 row)\n\n' +
  '=== (2) DEBE FALLAR: reescribir el contenido de una carga anterior ===\n';

test('una suite mezclada con sus bloques y sus veredictos bien pasa, y dice las dos cosas', () => {
  const r = juzgar({
    suite: '-- juez: al menos 3 PASA\n' + MEZCLADA,
    salida: MEZCLADA_SALIDA,
    errores: 'psql:<stdin>:6: ERROR:  permission denied for table file_asset\n',
  });
  assert.equal(r.texto, 'suite.sql: 1 PASA, 0 FALLA · 2 de 2 bloques · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

test('en una suite mezclada, el bloque «DEBE FALLAR» que el motor no rechazó es rojo (antes: «1 PASA, 0 FALLA», verde)', () => {
  const r = juzgar({ suite: MEZCLADA, salida: MEZCLADA_SALIDA + 'UPDATE 1\n', errores: '' });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /«DEBE FALLAR: reescribir el contenido de una carga anterior» \(líneas 4-fin\) no fue rechazado por el motor/);
});

test('en una suite mezclada, un ERROR en el lado que debe pasar es rojo (antes: verde)', () => {
  const r = juzgar({
    suite: MEZCLADA,
    salida: MEZCLADA_SALIDA,
    errores:
      'psql:<stdin>:2: ERROR:  new row violates row-level security policy for table "file_asset"\n' +
      'psql:<stdin>:5: ERROR:  permission denied for table file_asset\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /«EL LADO QUE DEBE PASAR: se sube una primera versión» debía pasar y dio: new row violates/);
});

test('un bloque «DEBE PASAR» cuyo rótulo no salió no corrió: es rojo aunque no haya ningún mensaje (antes: verde)', () => {
  // La salida de psql matado, o la de una suite truncada: el (2) no llegó.
  const suite =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n' +
    "\\echo '=== (2) EL LADO QUE DEBE PASAR: leer lo propio ==='\n" +
    'SELECT 1;\n';
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: escribir sin permiso ===\n',
    errores: 'psql:<stdin>:2: ERROR:  permission denied for table t\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 1 de 2 bloques/);
  assert.match(r.texto, /1 de 2 bloque\(s\) no salieron en la salida, desde «EL LADO QUE DEBE PASAR: leer lo propio» \(línea 3\): la suite no llegó hasta ahí/);
});

test('un bloque sin expectativa legible cuyo rótulo no salió también cuenta como no corrido', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n' +
    "\\echo '=== (2) La otra organización no ve lo de ésta ==='\n" +
    'SELECT count(*) FROM t;\n';
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: escribir sin permiso ===\n',
    errores: 'psql:<stdin>:2: ERROR:  permission denied for table t\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /no salieron en la salida, desde «La otra organización no ve lo de ésta»/);
});

test('dos bloques con el mismo título son dos bloques: los dos salen y los dos se juzgan', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR EN SILENCIO: borrar lo ajeno ==='\n" +
    'DELETE FROM t;\n' +
    "\\echo '=== (2) DEBE FALLAR EN SILENCIO: borrar lo ajeno ==='\n" +
    'DELETE FROM u;\n';
  const titulo = '=== (1) DEBE FALLAR EN SILENCIO: borrar lo ajeno ===\n';
  const bien = juzgar({ suite, salida: titulo + 'DELETE 0\n' + titulo.replace('(1)', '(2)') + 'DELETE 0\n' });
  assert.equal(bien.texto, 'suite.sql: 2 de 2 bloques\n');

  // Y el que borró es el segundo, no el primero.
  const mal = juzgar({ suite, salida: titulo + 'DELETE 0\n' + titulo.replace('(1)', '(2)') + 'DELETE 1\n' });
  assert.equal(mal.codigo, 1);
  assert.match(mal.texto, /^suite\.sql: 1 de 2 bloques — 1 problema\(s\)\n/);
});

// ── Las suites de verdad ────────────────────────────────────────────────────

const DECLARACION = /^\s*--\s*juez\s*:/i;
const MINIMO = /^-- juez: al menos (\d+) PASA$/;
/** Las suites de #343 imprimen cada veredicto con `… AS resultado;`: una sentencia, un veredicto. */
const SENTENCIA_DE_VEREDICTO = /\bAS resultado;[ \t]*$/gm;

const suites = readdirSync(SUITES)
  .filter((n) => n.endsWith('.sql'))
  .map((nombre) => ({ nombre, texto: readFileSync(join(SUITES, nombre), 'utf8').replace(/\r\n/g, '\n') }));
const queDeclaran = suites.filter((s) => s.texto.split('\n').some((l) => DECLARACION.test(l)));

test('las dos suites de #343 declaran su mínimo: quitar la línea devuelve el falso verde', () => {
  const nombres = queDeclaran.map((s) => s.nombre);
  for (const exigida of ['m04-la-invitada-lee-y-responde.sql', 'rf004-no-hay-invitacion-sin-persona.sql']) {
    assert.ok(nombres.includes(exigida), `${exigida} ya no declara «-- juez: al menos N PASA»`);
  }
});

for (const { nombre, texto } of queDeclaran) {
  const declaraciones = texto.split('\n').filter((l) => DECLARACION.test(l));
  const minimo = MINIMO.exec(declaraciones[0] ?? '');

  test(`${nombre}: declara su mínimo una vez y bien escrito`, () => {
    assert.equal(declaraciones.length, 1, 'tiene que haber una sola declaración');
    assert.ok(minimo, `no se entiende: «${declaraciones[0]}»`);
  });

  // El mínimo se queda atrás si alguien añade un caso y no sube el número: los
  // casos nuevos, al final, podrían perderse sin que el juez lo viera.
  test(`${nombre}: el mínimo declarado es el número de veredictos que la suite imprime`, () => {
    const sentencias = (texto.match(SENTENCIA_DE_VEREDICTO) ?? []).length;
    assert.ok(sentencias > 0, 'no encuentro ninguna sentencia de veredicto («… AS resultado;»)');
    assert.equal(
      Number(minimo?.[1]),
      sentencias,
      `declara ${minimo?.[1]} y tiene ${sentencias} sentencias de veredicto: al añadir o quitar un caso, el número cambia con él`,
    );
  });

  // Y el propio juez la lee como se espera: con todos pasa, con uno menos no.
  test(`${nombre}: el juez pasa con todos sus veredictos y falla con uno menos`, () => {
    const n = Number(minimo?.[1]);
    const todos = filas(...Array.from({ length: n }, (_, i) => `PASA  CASO-${i + 1} (caso)`));
    const unoMenos = filas(...Array.from({ length: n - 1 }, (_, i) => `PASA  CASO-${i + 1} (caso)`));

    const completa = juzgar({ suite: texto, salida: todos });
    assert.equal(completa.texto, `suite.sql: ${n} PASA, 0 FALLA · mínimo declarado ${n}\n`);
    assert.equal(completa.codigo, 0);

    const corta = juzgar({ suite: texto, salida: unoMenos });
    assert.equal(corta.codigo, 1);
    assert.match(
      corta.texto,
      new RegExp(`declara al menos ${n} PASA y sólo salieron ${n - 1} veredicto\\(s\\) distintos: faltan 1`),
    );
  });
}
