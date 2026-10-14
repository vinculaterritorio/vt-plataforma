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
function juzgar({ suite, salida = '', errores = '' }) {
  const dir = mkdtempSync(join(tmpdir(), 'vt-juez-'));
  try {
    const rutaSuite = join(dir, 'suite.sql');
    const rutaErrores = join(dir, 'suite.err');
    writeFileSync(rutaSuite, suite);
    writeFileSync(rutaErrores, errores);
    const r = spawnSync(process.execPath, [JUEZ, rutaSuite, rutaErrores], { input: salida, encoding: 'utf8' });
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

test('con el mínimo declarado, no imprimir ni un veredicto es rojo aunque los bloques rotulados estén bien', () => {
  const cuerpo =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n';
  const salida = '=== (1) DEBE FALLAR: escribir sin permiso ===\n';
  const errores = 'psql:<stdin>:3: ERROR:  permission denied for table t\n';

  // El control: la misma suite sin la línea es «1 de 1 bloques».
  const sinLinea = juzgar({ suite: '-- cabecera\n' + cuerpo, salida, errores });
  assert.equal(sinLinea.texto, 'suite.sql: 1 de 1 bloques\n');
  assert.equal(sinLinea.codigo, 0);

  const conLinea = juzgar({ suite: '-- juez: al menos 2 PASA\n' + cuerpo, salida, errores });
  assert.equal(conLinea.codigo, 1);
  assert.match(conLinea.texto, /^suite\.sql: 0 PASA, 0 FALLA · mínimo declarado 2 · 1 de 1 bloques — 1 problema\(s\)\n/);
  assert.match(conLinea.texto, /declara al menos 2 PASA y sólo salieron 0 veredicto\(s\) distintos: faltan 2/);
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

test('una suite que quiso un mínimo y lo escribió mal no vuelve a juzgarse por bloques', () => {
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
  assert.match(r.texto, /^suite\.sql: 0 PASA, 0 FALLA · 1 de 1 bloques — 2 problema\(s\)\n/);
  assert.match(r.texto, /no imprimió ni un veredicto/);
});

// ── #361: los falsos verdes que quedaban fuera de las suites con mínimo ─────
// Cada prueba es una MUTACIÓN: la entrada daba verde con el juez de main tras
// #343 y ahora da rojo (o, la del punto 5, daba rojo y era verde).

const CORTE = fileURLToPath(new URL('./fixtures/juez-corte/', import.meta.url));

test('#361.1 una suite cortada a media corrida es rojo aunque no declare mínimo (salida real de PostgreSQL 18)', () => {
  // Capturada con `pg_terminate_backend(pg_backend_pid())` en la línea 3 de la
  // suite: psql salió con 2 y el juez de main decía «1 PASA, 0 FALLA», exit 0.
  const r = juzgar({
    suite: readFileSync(join(CORTE, 'suite.sql'), 'utf8'),
    salida: readFileSync(join(CORTE, 'salida.out'), 'utf8'),
    errores: readFileSync(join(CORTE, 'salida.err'), 'utf8'),
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /la suite se cortó: psql:<stdin>:3: FATAL: {2}terminating connection/);
});

test('#361.1 también en una suite de bloques: un corte no se lee como bloques que pasaron', () => {
  const suite =
    "-- juez: al menos 1 bloques\n\\echo '=== (1) DEBE PASAR: leer lo propio ==='\nSELECT 1;\n";
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE PASAR: leer lo propio ===\n',
    errores: 'psql:<stdin>:3: error: connection to server was lost\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /la suite se cortó: .*connection to server was lost/);
});

test('#361.3 un \\echo que dice «PASA algo» no cuenta como veredicto', () => {
  const suite = "-- juez: al menos 1 PASA\n\\echo 'PASA  C-1 (escrito a mano, no comprobado)'\n";
  const r = juzgar({ suite, salida: 'PASA  C-1 (escrito a mano, no comprobado)\n' });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 0 PASA, 0 FALLA/);
  // Y sin mínimo declarado tampoco: con main, esto era «1 PASA», exit 0.
  const sinMinimo = juzgar({ suite: "\\echo 'PASA  C-1 (a mano)'\n", salida: 'PASA  C-1 (a mano)\n' });
  assert.equal(sinMinimo.codigo, 1);
});

test('#361.4 un NOTICE con «PASA x» no cuenta en el modo de una sola entrada', () => {
  const suite = "DO $$ BEGIN RAISE NOTICE 'PASA  C-1 (por el canal de mensajes)'; END $$;\n";
  const unaEntrada = (salida) => {
    const dir = mkdtempSync(join(tmpdir(), 'vt-juez-'));
    try {
      writeFileSync(join(dir, 'suite.sql'), suite);
      const x = spawnSync(process.execPath, [JUEZ, join(dir, 'suite.sql')], { input: salida, encoding: 'utf8' });
      return { codigo: x.status, texto: x.stdout };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  for (const linea of ['psql:<stdin>:1: NOTICE:  PASA  C-1 (por el canal de mensajes)', 'NOTICE:  PASA  C-1 (por el canal de mensajes)']) {
    const r = unaEntrada(linea + '\nDO\n');
    assert.equal(r.codigo, 1, linea);
    assert.match(r.texto, /no imprimió ni un veredicto ni un bloque rotulado/, linea);
  }
});

test('#361.5 un PASA cuyo texto contiene « FALLA » se lee como PASA (era un falso rojo)', () => {
  const r = juzgar({ suite: suiteDeVeredictos(), salida: filas('PASA  C-1 (ninguna FALLA de nadie)') });
  assert.equal(r.texto, 'suite.sql: 1 PASA, 0 FALLA\n');
  assert.equal(r.codigo, 0);
  // Y al revés sigue siendo FALLA.
  const mal = juzgar({ suite: suiteDeVeredictos(), salida: filas('FALLA C-1 (esperaba PASA x)') });
  assert.equal(mal.codigo, 1);
});

test('#361.6 en una suite que imprime veredictos, un bloque «DEBE FALLAR» que el motor no rechaza es rojo', () => {
  // Con main, un solo PASA mandaba la suite por el camino de los veredictos y
  // este bloque no lo miraba nadie: «1 PASA, 0 FALLA», exit 0.
  const suite =
    "SELECT 'PASA  C-1 (uno)' AS resultado;\n" +
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n';
  const salida = filas('PASA  C-1 (uno)') + '=== (1) DEBE FALLAR: escribir sin permiso ===\nINSERT 0 1\n';
  const r = juzgar({ suite, salida });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /«DEBE FALLAR: escribir sin permiso».*no fue rechazado por el motor/);
});

test('#361 un «DEBE PASAR» cuyo rótulo no salió no se cuenta como bloque que pasó', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\nINSERT INTO t VALUES (1);\n" +
    "\\echo '=== (2) DEBE PASAR: leer lo propio ==='\nSELECT 1;\n";
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: escribir sin permiso ===\n',
    errores: 'psql:<stdin>:2: ERROR:  permission denied for table t\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /«DEBE PASAR: leer lo propio» no llegó a ejecutarse/);
});

test('#361 «al menos N bloques»: borrar un bloque del archivo es rojo', () => {
  const suite = "-- juez: al menos 2 bloques\n\\echo '=== (1) DEBE PASAR: leer lo propio ==='\nSELECT 1;\n";
  const r = juzgar({ suite, salida: '=== (1) DEBE PASAR: leer lo propio ===\n' });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /declara al menos 2 bloques con expectativa y el archivo tiene 1: faltan 1/);
});

// ── CONTRA de #361 (14-10-2026): lo que el primer arreglo dejó pasar ─────────

test('#361 CONTRA H-1: ninguna forma de \\echo con PASA completa un mínimo (las seis variantes, salida real de psql)', () => {
  // Con comparar el eco contra la salida, estas seis daban «6 PASA · mínimo 6», exit 0.
  const suite =
    '-- juez: al menos 6 PASA\n\\set ON_ERROR_STOP off\n\\set caso VT-X2\n' +
    '\\echo PASA  VT-X1 (dos espacios)\n\\echo PASA :caso\n' +
    "\\echo 'PASA\\tVT-X3'\nSELECT 1 AS uno; \\echo PASA VT-X4\n\\echo -n 'PASA '\n\\echo VT-X5\n\\x \\echo PASA VT-X6\n";
  const salida =
    'PASA VT-X1 (dos espacios)\nPASA VT-X2\nPASA\tVT-X3\n uno \n-----\n   1\n(1 row)\n\nPASA VT-X4\nPASA VT-X5\nExpanded display is on.\nPASA VT-X6\n';
  const r = juzgar({ suite, salida });
  assert.equal(r.codigo, 1);
  for (const linea of [4, 5, 6, 7, 8, 10]) assert.match(r.texto, new RegExp(`línea ${linea}: un eco no es un veredicto`));
});

test('#361 CONTRA H-1: un eco de una variable \\set que lleva el veredicto también es rojo', () => {
  const r = juzgar({ suite: "\\set v 'PASA  C-1 (a mano)'\n\\echo :v\n", salida: 'PASA  C-1 (a mano)\n' });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /línea 2: un eco no es un veredicto/);
});

test('#361 CONTRA H-1: un rótulo «DEBE FALLAR» o una anotación en minúscula no son ecos de veredicto', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\nINSERT INTO t VALUES (1);\n" +
    "\\echo '     ^ debe fallar: no hay permiso'\n";
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: escribir sin permiso ===\n     ^ debe fallar: no hay permiso\n',
    errores: 'psql:<stdin>:2: ERROR:  permission denied for table t\n',
  });
  assert.equal(r.texto, 'suite.sql: 1 de 1 bloques\n');
  assert.equal(r.codigo, 0);
});

test('#361 CONTRA H-8: un rótulo con una comilla escapada casa con lo que psql imprime', () => {
  const suite = "\\echo '=== (1) DEBE PASAR: la clave ''id'' se lee ==='\nSELECT 1;\n";
  const r = juzgar({ suite, salida: "=== (1) DEBE PASAR: la clave 'id' se lee ===\n" });
  assert.equal(r.texto, 'suite.sql: 1 de 1 bloques\n');
  assert.equal(r.codigo, 0);
});

test('#361 CONTRA H-9: un ERROR esperado que nombra una conexión no es un corte', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR: un error que nombra una conexión ==='\n" +
    "DO $$ BEGIN RAISE EXCEPTION 'connection to server at \"10.0.0.1\", port 5432 failed: timeout'; END $$;\n";
  const r = juzgar({
    suite,
    salida: '=== (1) DEBE FALLAR: un error que nombra una conexión ===\n',
    errores: 'psql:<stdin>:2: ERROR:  connection to server at "10.0.0.1", port 5432 failed: timeout\n',
  });
  assert.equal(r.texto, 'suite.sql: 1 de 1 bloques\n');
  assert.equal(r.codigo, 0);
});

// ── Las suites de verdad ────────────────────────────────────────────────────

const DECLARACION = /^\s*--\s*juez\s*:/i;
const MINIMO = /^-- juez: al menos (\d+) (PASA|bloques)$/;
/** Las suites de #343 imprimen cada veredicto con `… AS resultado;`: una sentencia, un veredicto. */
const SENTENCIA_DE_VEREDICTO = /\bAS resultado;[ \t]*$/gm;
/** El rótulo de un bloque tal como lo escribe psql: el texto del `\echo '=== … ==='`. */
const ROTULO = /^\s*\\echo\s+'(===.*===)'/;

const suites = readdirSync(SUITES)
  .filter((n) => n.endsWith('.sql') && n !== 'seed-test-tenants.sql')
  .map((nombre) => ({ nombre, texto: readFileSync(join(SUITES, nombre), 'utf8').replace(/\r\n/g, '\n') }));

test('las suites de #343 siguen declarando su mínimo: quitar la línea devuelve el falso verde', () => {
  for (const exigida of ['m04-la-invitada-lee-y-responde.sql', 'rf004-no-hay-invitacion-sin-persona.sql']) {
    const suite = suites.find((s) => s.nombre === exigida);
    assert.ok(suite?.texto.split('\n').some((l) => /^-- juez: al menos \d+ PASA$/.test(l)), `${exigida} ya no declara su mínimo`);
  }
});

// #361: las 33, no dos. Una suite sin mínimo que pierde casos o bloques se lee
// igual que una que los pasa todos.
test('toda suite de db/tests declara su mínimo', () => {
  const sinMinimo = suites.filter((s) => !s.texto.split('\n').some((l) => DECLARACION.test(l))).map((s) => s.nombre);
  assert.deepEqual(sinMinimo, [], 'cada suite nueva nace con «-- juez: al menos N PASA» o «… N bloques»');
  assert.ok(suites.length >= 33, `se esperaban al menos 33 suites y hay ${suites.length}`);
});

for (const { nombre, texto } of suites) {
  const declaraciones = texto.split('\n').filter((l) => DECLARACION.test(l));
  const leidas = declaraciones.map((l) => MINIMO.exec(l));
  const de = (que) => leidas.find((m) => m?.[2] === que);
  const pasa = de('PASA');
  const bloques = de('bloques');
  const rotulos = texto.split('\n').map((l) => ROTULO.exec(l)?.[1]).filter(Boolean);

  test(`${nombre}: declara su mínimo bien escrito, y como mucho uno de cada clase`, () => {
    assert.ok(declaraciones.length > 0, 'no declara nada');
    for (const [i, m] of leidas.entries()) assert.ok(m, `no se entiende: «${declaraciones[i]}»`);
    assert.equal(leidas.filter((m) => m?.[2] === 'PASA').length <= 1, true, 'dos mínimos de PASA');
    assert.equal(leidas.filter((m) => m?.[2] === 'bloques').length <= 1, true, 'dos mínimos de bloques');
  });

  if (bloques) {
    // El número de bloques sí se puede contar sin base: es el de bloques con
    // expectativa que el juez encuentra en el archivo. Si alguien añade uno y
    // no sube el número, o borra uno y lo baja sin decirlo, aquí se ve.
    test(`${nombre}: el mínimo de bloques es el número de bloques con expectativa del archivo`, () => {
      const r = juzgar({ suite: texto, salida: rotulos.map((x) => x + '\n').join('') });
      const visto = /(\d+) de (\d+) bloques/.exec(r.texto);
      assert.ok(visto, r.texto);
      assert.equal(Number(bloques[1]), Number(visto[2]), `declara ${bloques[1]} y el juez ve ${visto[2]}`);
    });

    // Cortada a la mitad: los bloques de la segunda mitad no llegan a salir.
    // (El último no sirve: en varias suites es un bloque sin expectativa.)
    test(`${nombre}: cortada a la mitad, los bloques que no salieron son rojo`, () => {
      const r = juzgar({ suite: texto, salida: rotulos.slice(0, Math.floor(rotulos.length / 2)).map((x) => x + '\n').join('') });
      assert.equal(r.codigo, 1);
      assert.match(r.texto, /no llegó a ejecutarse: su rótulo no está en la salida/);
    });
  }

  if (pasa) {
    const n = Number(pasa[1]);
    test(`${nombre}: con un caso menos de los ${n} declarados, el juez lo dice`, () => {
      const casos = (k) => filas(...Array.from({ length: k }, (_, i) => `PASA  CASO-${i + 1} (caso)`));
      const completa = juzgar({ suite: texto, salida: casos(n) });
      assert.doesNotMatch(completa.texto, /declara al menos \d+ PASA/);
      assert.match(completa.texto, new RegExp(`${n} PASA, 0 FALLA · mínimo declarado ${n}`));
      const corta = juzgar({ suite: texto, salida: casos(n - 1) });
      assert.equal(corta.codigo, 1);
      assert.match(corta.texto, new RegExp(`declara al menos ${n} PASA y sólo salieron ${n - 1} veredicto\\(s\\) distintos: faltan 1`));
    });
  }
}

// Las dos de #343 imprimen un veredicto por sentencia: ahí sí se puede exigir,
// sin base, que el número declarado sea el de sentencias.
for (const nombre of ['m04-la-invitada-lee-y-responde.sql', 'rf004-no-hay-invitacion-sin-persona.sql']) {
  test(`${nombre}: el mínimo declarado es el número de sentencias de veredicto`, () => {
    const { texto } = suites.find((s) => s.nombre === nombre);
    const declarado = /^-- juez: al menos (\d+) PASA$/m.exec(texto)?.[1];
    const sentencias = (texto.match(SENTENCIA_DE_VEREDICTO) ?? []).length;
    assert.equal(Number(declarado), sentencias, `declara ${declarado} y tiene ${sentencias} sentencias de veredicto`);
  });
}
