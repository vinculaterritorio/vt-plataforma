/**
 * El juez de las suites SQL (`scripts/juzgar-suite-sql.mjs`) y el MÍNIMO de
 * veredictos que una suite puede declarar (#343, Q-4 del CONTRA, 13-10-2026).
 *
 * El juez contaba los «PASA» y las «FALLA» que SALÍAN, sin saber cuántos tenían
 * que salir. Medido: `m04-la-invitada-lee-y-responde.sql` cortada antes de
 * INV-09 daba «32 PASA, 0 FALLA», exit 0, con 87 casos sin correr. Una suite
 * que pierde casos se leía igual que una que los pasa todos.
 *
 * Ahora una suite dice en su cabecera `-- juez: al menos N PASA`. Aquí se
 * prueba:
 *   · que CON ella una suite corta se pone roja;
 *   · que una declaración mal escrita no se lee como un comentario más;
 *   · y que las dos suites de #343 la llevan, con el número que les corresponde.
 *
 * Y lo que cerró #361 (14-10-2026), cada arreglo con la entrada que antes daba
 * verde y ahora da rojo:
 *   · un corte de la sesión a media suite (FATAL, conexión perdida) es rojo,
 *     declare o no su mínimo —con la salida REAL de una suite cortada—;
 *   · las 33 suites declaran su mínimo, y la que no lo declara es roja;
 *   · sólo cuenta como veredicto la fila de una tabla de resultados: un `\echo`
 *     y un NOTICE con «PASA» no cuentan;
 *   · un PASA cuyo texto dice « FALLA » es PASA;
 *   · una suite que mezcla bloques «DEBE FALLAR» y veredictos se juzga por los
 *     dos, y un bloque cuyo rótulo no salió no corrió;
 *   · una suite que da varias filas por caso lo declara: «… N PASA en M casos».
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

// ── Sin la línea: rojo, y lo demás se sigue viendo (#361) ──────────────────
// Hasta #361 una suite sin declaración se juzgaba «como siempre», con su punto
// ciego: cortada, seguía pasando. Lo hacían 31 de 33. Ahora no declarar es un
// problema por sí solo, y el juez sigue diciendo todo lo demás que vea.

const NO_DECLARA =
  'no declara su mínimo: sin «-- juez: al menos N PASA» en la cabecera, una suite que pierde casos se lee igual que una entera';

test('sin declaración, una suite de veredictos es roja aunque todos sean PASA (antes: «3 PASA, 0 FALLA», verde)', () => {
  const r = juzgar({ suite: suiteDeVeredictos(), salida: TRES });
  assert.equal(r.texto, `suite.sql: 3 PASA, 0 FALLA — 1 problema(s)\n    · ${NO_DECLARA}\n`);
  assert.equal(r.codigo, 1);
});

test('sin declaración, la suite cortada ya no pasa: el punto ciego que la línea cerraba, cerrado para todas (antes: verde)', () => {
  const r = juzgar({ suite: suiteDeVeredictos(), salida: DOS });
  assert.equal(r.texto, `suite.sql: 2 PASA, 0 FALLA — 1 problema(s)\n    · ${NO_DECLARA}\n`);
  assert.equal(r.codigo, 1);
});

test('sin declaración, una FALLA y un ERROR suelto se siguen diciendo', () => {
  const conFalla = juzgar({ suite: suiteDeVeredictos(), salida: filas('PASA  C-1 (uno)', 'FALLA C-2 (dos)') });
  assert.equal(conFalla.codigo, 1);
  assert.equal(conFalla.texto, `suite.sql: 1 PASA, 1 FALLA — 2 problema(s)\n    · ${NO_DECLARA}\n    · FALLA C-2 (dos)\n`);

  const conError = juzgar({ suite: suiteDeVeredictos(), salida: TRES, errores: 'psql:<stdin>:4: ERROR:  algo se rompió\n' });
  assert.equal(conError.codigo, 1);
  assert.match(conError.texto, /error fuera de todo bloque — línea 4: algo se rompió/);
});

test('sin declaración, una suite de bloques rotulados se sigue juzgando por sus bloques', () => {
  const suite =
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n' +
    "\\echo '=== (2) DEBE PASAR: leer lo propio ==='\n" +
    'SELECT 1;\n';
  const salida = '=== (1) DEBE FALLAR: escribir sin permiso ===\n=== (2) DEBE PASAR: leer lo propio ===\n';

  const bien = juzgar({ suite, salida, errores: 'psql:<stdin>:2: ERROR:  permission denied for table t\n' });
  assert.equal(bien.texto, `suite.sql: 2 de 2 bloques — 1 problema(s)\n    · ${NO_DECLARA}\n`);
  assert.equal(bien.codigo, 1);
  // Y con su línea, verde.
  const declarada = juzgar({ suite: '-- juez: al menos 2 PASA\n' + suite, salida, errores: 'psql:<stdin>:3: ERROR:  permission denied for table t\n' });
  assert.equal(declarada.texto, 'suite.sql: 2 de 2 bloques · mínimo declarado 2\n');
  assert.equal(declarada.codigo, 0);

  const sinRechazo = juzgar({ suite, salida });
  assert.equal(sinRechazo.codigo, 1);
  assert.match(sinRechazo.texto, /«DEBE FALLAR: escribir sin permiso».*no fue rechazado por el motor/);
});

test('una línea que nombra al juez en prosa no es una declaración: ni buena ni mal escrita', () => {
  const cabecera =
    '-- Esta suite la lee el juez: imprime un veredicto por caso.\n' +
    '-- El juez: scripts/juzgar-suite-sql.mjs.\n' +
    '--   (juez: ver arriba)\n';
  // Si alguna se leyera como declaración, saldría «no se entiende» y no «no declara».
  const sola = juzgar({ suite: suiteDeVeredictos(cabecera), salida: DOS });
  assert.equal(sola.texto, `suite.sql: 2 PASA, 0 FALLA — 1 problema(s)\n    · ${NO_DECLARA}\n`);

  // Y junto a la declaración de verdad, no la duplica ni la estropea.
  const conLinea = juzgar({ suite: suiteDeVeredictos(cabecera + DECLARA_TRES), salida: TRES });
  assert.equal(conLinea.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(conLinea.codigo, 0);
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

test('sin declaración, tres veces el mismo veredicto era «3 PASA» y verde; ahora es rojo por no declarar', () => {
  const r = juzgar({
    suite: suiteDeVeredictos(),
    salida: filas('PASA  C-1 (uno)', 'PASA  C-1 (uno)', 'PASA  C-1 (uno)'),
  });
  assert.equal(r.texto, `suite.sql: 3 PASA, 0 FALLA — 1 problema(s)\n    · ${NO_DECLARA}\n`);
  assert.equal(r.codigo, 1);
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
    suiteDeVeredictos(DECLARA_TRES + '-- deben salir al menos tres PASA, uno por caso\n') +
    "SELECT 'al menos 3 PASA de margen' AS nota;\n";
  const r = juzgar({ suite, salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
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
  // Con su mínimo declarado y cumplido: los dos rótulos salieron.
  const suite =
    '-- una suite de bloques\n' +
    '-- juez: al menos 2 PASA\n' +
    '\\set ON_ERROR_STOP off\n' +
    "\\echo '=== (1) DEBE FALLAR: escribir sin permiso ==='\n" +
    'INSERT INTO t VALUES (1);\n' +
    "\\echo '=== (2) EL LADO QUE DEBE PASAR: leer lo propio ==='\n" +
    'SELECT pg_sleep(6);\n';
  const salida = '=== (1) DEBE FALLAR: escribir sin permiso ===\n=== (2) EL LADO QUE DEBE PASAR: leer lo propio ===\n';
  const errores = 'psql:<stdin>:5: ERROR:  permission denied for table t\n' + corteEn(7);
  const r = juzgar({ suite, salida, errores });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 2 de 2 bloques · mínimo declarado 2 — 1 problema\(s\)\n/);
  assert.match(r.texto, /se cortó en la línea 7 — FATAL:/);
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

test('una fila con dos columnas de veredicto, una PASA y otra FALLA, es FALLA', () => {
  // La mutación de control de #361: la primera versión del arreglo del PASA que
  // dice « FALLA » tomaba la PRIMERA celda que empezaba por una de las dos
  // palabras y daba esta fila por PASA. El juez anterior la daba por FALLA.
  const tabla = (fila) => `  a | b\n----+----\n${fila}\n(1 row)\n`;
  for (const fila of [' PASA  C-3 (tres) | FALLA C-4 (cuatro)', ' FALLA C-4 (cuatro) | PASA  C-3 (tres)']) {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: filas('PASA  C-1 (uno)', 'PASA  C-2 (dos)') + tabla(fila) });
    assert.equal(r.codigo, 1, fila);
    assert.match(r.texto, /^suite\.sql: 2 PASA, 1 FALLA/, fila);
  }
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
    '-- juez: al menos 2 PASA\n' +
    "\\echo '=== (1) DEBE FALLAR EN SILENCIO: borrar lo ajeno ==='\n" +
    'DELETE FROM t;\n' +
    "\\echo '=== (2) DEBE FALLAR EN SILENCIO: borrar lo ajeno ==='\n" +
    'DELETE FROM u;\n';
  const titulo = '=== (1) DEBE FALLAR EN SILENCIO: borrar lo ajeno ===\n';
  const bien = juzgar({ suite, salida: titulo + 'DELETE 0\n' + titulo.replace('(1)', '(2)') + 'DELETE 0\n' });
  assert.equal(bien.texto, 'suite.sql: 2 de 2 bloques · mínimo declarado 2\n');

  // Y el que borró es el segundo, no el primero.
  const mal = juzgar({ suite, salida: titulo + 'DELETE 0\n' + titulo.replace('(1)', '(2)') + 'DELETE 1\n' });
  assert.equal(mal.codigo, 1);
  assert.match(mal.texto, /^suite\.sql: 1 de 2 bloques · mínimo declarado 2 — 1 problema\(s\)\n/);
});

// ── Una suite que da varias filas por caso: «… N PASA en M casos» (#361) ──
// `actores-publicos-aislamiento.sql`, `cross-tenant.sql`,
// `hijos-de-proyecto-escritura.sql` y `m08-registro-de-emisiones.sql` dan un
// veredicto por parámetro —«ACT-02 estado-1 project …», «ACT-02 estado-1 need …»—:
// el identificador se repite con un texto distinto en cada fila.

const suiteParametrica = (declaracion) =>
  `-- una suite por parámetros\n${declaracion}\\set ON_ERROR_STOP on\n` +
  "SELECT 'PASA  P-1 ' || x || ': 0 filas' AS resultado FROM (VALUES ('a'), ('b')) v(x);\n" +
  "SELECT 'PASA  P-2 ' || x || ': 0 filas' AS resultado FROM (VALUES ('a'), ('b')) v(x);\n";
const porParametro = (...v) => `    resultado\n-----------------\n${v.map((x) => ` ${x}`).join('\n')}\n(${v.length} rows)\n`;
const CUATRO = porParametro('PASA  P-1 a: 0 filas', 'PASA  P-1 b: 0 filas') + '\n' + porParametro('PASA  P-2 a: 0 filas', 'PASA  P-2 b: 0 filas');

test('con «en M casos» una suite por parámetros pasa con todas sus filas, y lo dice', () => {
  const r = juzgar({ suite: suiteParametrica('-- juez: al menos 4 PASA en 2 casos\n'), salida: CUATRO });
  assert.equal(r.texto, 'suite.sql: 4 PASA, 0 FALLA · mínimo declarado 4 en 2 casos\n');
  assert.equal(r.codigo, 0);
});

test('con la primera forma, la misma suite es roja: un caso que sale dos veces es un caso repetido', () => {
  const r = juzgar({ suite: suiteParametrica('-- juez: al menos 2 PASA\n'), salida: CUATRO });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /el veredicto de «P-1» salió 2 veces/);
});

test('con «en M casos», perder una fila de un caso es rojo aunque el caso siga saliendo', () => {
  const sinUna = porParametro('PASA  P-1 a: 0 filas', 'PASA  P-1 b: 0 filas') + '\n' + porParametro('PASA  P-2 a: 0 filas');
  const r = juzgar({ suite: suiteParametrica('-- juez: al menos 4 PASA en 2 casos\n'), salida: sinUna });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 4 en 2 casos — 1 problema(s)\n' +
      '    · declara al menos 4 PASA en 2 casos y sólo salieron 3 fila(s) de veredicto distintas: ' +
      'faltan 1 — la suite no corrió entera o perdió casos\n',
  );
});

test('con «en M casos», perder un caso entero es rojo aunque otro caso dé filas de más', () => {
  const sinP2 = porParametro('PASA  P-1 a: 0 filas', 'PASA  P-1 b: 0 filas', 'PASA  P-1 c: 0 filas', 'PASA  P-1 d: 0 filas');
  const r = juzgar({ suite: suiteParametrica('-- juez: al menos 4 PASA en 2 casos\n'), salida: sinP2 });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /declara 2 casos y sólo salieron 1 identificador\(es\) distintos: faltan 1 — la suite perdió casos enteros/);
});

test('con «en M casos», la misma fila dos veces es una fila repetida, y no completa el mínimo', () => {
  const repetida = porParametro('PASA  P-1 a: 0 filas', 'PASA  P-1 a: 0 filas') + '\n' + porParametro('PASA  P-2 a: 0 filas', 'PASA  P-2 b: 0 filas');
  const r = juzgar({ suite: suiteParametrica('-- juez: al menos 4 PASA en 2 casos\n'), salida: repetida });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /la fila «P-1 a: 0 filas» salió 2 veces: cada fila se juzga una vez/);
  assert.match(r.texto, /sólo salieron 3 fila\(s\) de veredicto distintas: faltan 1/);
});

for (const [linea, dice] of [
  ['-- juez: al menos 2 PASA en 2 casos', /con tantos PASA como casos \(2\), la forma es «-- juez: al menos 2 PASA»/],
  ['-- juez: al menos 1 PASA en 2 casos', /declara menos PASA \(1\) que casos \(2\)/],
  ['-- juez: al menos 4 PASA en 0 casos', /un mínimo de 0 casos no protege nada/],
  ['-- juez: al menos 4 PASA en dos casos', /declaración para el juez que no se entiende/],
  ['-- juez: al menos 4 PASA en 2 caso', /declaración para el juez que no se entiende/],
]) {
  test(`una segunda forma mal escrita es rojo con todas sus filas: «${linea}»`, () => {
    const r = juzgar({ suite: suiteParametrica(linea + '\n'), salida: CUATRO });
    assert.equal(r.codigo, 1);
    assert.match(r.texto, dice);
  });
}

// ── Lo que cerró #363 (14-10-2026) ──────────────────────────────────────────
// Cuatro piezas, cada una con la entrada que antes daba el resultado
// equivocado. A y B eran rojos falsos que pasan a verde, y cada una lleva al
// lado el control de que eso no abre un verde. C y D eran verdes que pasan a
// rojo. Lo que dice «salida real» se midió con psql 18.6 el 14-10-2026.

// ── A · H-8 del CONTRA de #361: el rótulo con una comilla escapada ─────────

test('#363 A (H-8): un rótulo con una comilla escapada casa con lo que imprime psql (antes: «no salieron», un rojo falso)', () => {
  // Salida real: `\echo '=== (1) la clave ''id'' se lee ==='` imprime «la clave 'id'».
  const suite = "-- juez: al menos 1 PASA\n\\echo '=== (1) DEBE PASAR: la clave ''id'' se lee ==='\nSELECT 1;\n";
  const r = juzgar({ suite, salida: "=== (1) DEBE PASAR: la clave 'id' se lee ===\n" });
  assert.equal(r.texto, 'suite.sql: 1 de 1 bloques · mínimo declarado 1\n');
  assert.equal(r.codigo, 0);
});

test('#363 A: y no abre un verde — el bloque se sigue juzgando, y un rótulo que no salió sigue sin correr', () => {
  const suite = "-- juez: al menos 1 PASA\n\\echo '=== (1) DEBE FALLAR: la clave ''id'' no se reescribe ==='\nUPDATE t SET id = 2;\n";
  const rotulo = "=== (1) DEBE FALLAR: la clave 'id' no se reescribe ===\n";

  const sinRechazo = juzgar({ suite, salida: rotulo + 'UPDATE 1\n' });
  assert.equal(sinRechazo.codigo, 1);
  assert.match(sinRechazo.texto, /«DEBE FALLAR: la clave 'id' no se reescribe» \(líneas 2-fin\) no fue rechazado por el motor/);

  const noSalio = juzgar({ suite, salida: '' });
  assert.equal(noSalio.codigo, 1);
  assert.match(noSalio.texto, /1 de 1 bloque\(s\) no salieron en la salida, desde «DEBE FALLAR: la clave 'id' no se reescribe»/);

  // Lo que psql NO imprime no casa: el texto del archivo, con sus dos comillas, no es el rótulo.
  const comoEnElArchivo = juzgar({
    suite,
    salida: "=== (1) DEBE FALLAR: la clave ''id'' no se reescribe ===\n",
    errores: 'psql:<stdin>:3: ERROR:  permission denied for table t\n',
  });
  assert.equal(comoEnElArchivo.codigo, 1);
  assert.match(comoEnElArchivo.texto, /no salieron en la salida/);
});

test('#363 A: las barras de una cadena de psql se leen como las imprime psql (medido: \\t, octal, hexadecimal, \\\\)', () => {
  const suite = "-- juez: al menos 1 PASA\n\\echo '=== (1) DEBE PASAR: a\\tb \\101 \\x41 c\\\\d ==='\nSELECT 1;\n";
  const r = juzgar({ suite, salida: '=== (1) DEBE PASAR: a\tb A A c\\d ===\n' });
  assert.equal(r.texto, 'suite.sql: 1 de 1 bloques · mínimo declarado 1\n');
  assert.equal(r.codigo, 0);
});

// ── B · H-9: un ERROR esperado que nombra una conexión no es un corte ──────
// psql escribe SIN prefijo las líneas DETAIL, HINT y CONTEXT de un ERROR, y el
// juez buscaba las frases de corte en cualquier parte de cualquier línea.

const H9_SUITE =
  '-- H-9: errores ESPERADOS cuyo DETAIL, HINT o CONTEXT nombran una conexión.\n' +
  '-- juez: al menos 4 PASA\n' +
  '\\set ON_ERROR_STOP off\n' +
  "\\echo '=== (1) DEBE FALLAR: el DETAIL nombra una conexion cerrada ==='\n" +
  "DO $$ BEGIN RAISE EXCEPTION 'el otro servidor no responde' USING DETAIL = 'server closed the connection unexpectedly'; END $$;\n" +
  "\\echo '=== (2) DEBE FALLAR: el HINT nombra una conexion perdida ==='\n" +
  "DO $$ BEGIN RAISE EXCEPTION 'el otro servidor no responde' USING HINT = 'connection to server was lost'; END $$;\n" +
  "\\echo '=== (3) DEBE FALLAR: el CONTEXT nombra una conexion ==='\n" +
  "DO $$ BEGIN EXECUTE 'SELECT 1/0 -- could not receive data from server'; END $$;\n" +
  "\\echo '=== (4) DEBE FALLAR: un mensaje de dos lineas, la segunda empieza por FATAL ==='\n" +
  "DO $$ BEGIN RAISE EXCEPTION E'el otro servidor no responde\\nFATAL:  terminating connection due to administrator command'; END $$;\n";
const H9_SALIDA =
  '=== (1) DEBE FALLAR: el DETAIL nombra una conexion cerrada ===\n' +
  '=== (2) DEBE FALLAR: el HINT nombra una conexion perdida ===\n' +
  '=== (3) DEBE FALLAR: el CONTEXT nombra una conexion ===\n' +
  '=== (4) DEBE FALLAR: un mensaje de dos lineas, la segunda empieza por FATAL ===\n';
/** Salida real, byte a byte. */
const H9_ERRORES =
  'psql:<stdin>:5: ERROR:  el otro servidor no responde\n' +
  'DETAIL:  server closed the connection unexpectedly\n' +
  'CONTEXT:  PL/pgSQL function inline_code_block line 1 at RAISE\n' +
  'psql:<stdin>:7: ERROR:  el otro servidor no responde\n' +
  'HINT:  connection to server was lost\n' +
  'CONTEXT:  PL/pgSQL function inline_code_block line 1 at RAISE\n' +
  'psql:<stdin>:9: ERROR:  division by zero\n' +
  'CONTEXT:  SQL statement "SELECT 1/0 -- could not receive data from server"\n' +
  'PL/pgSQL function inline_code_block line 1 at EXECUTE\n' +
  'psql:<stdin>:11: ERROR:  el otro servidor no responde\n' +
  'FATAL:  terminating connection due to administrator command\n' +
  'CONTEXT:  PL/pgSQL function inline_code_block line 1 at RAISE\n';

test('#363 B (H-9): un ERROR esperado cuyo DETAIL, HINT o CONTEXT nombra una conexión no es un corte (salida real; antes: rojo falso)', () => {
  const r = juzgar({ suite: H9_SUITE, salida: H9_SALIDA, errores: H9_ERRORES });
  assert.equal(r.texto, 'suite.sql: 4 de 4 bloques · mínimo declarado 4\n');
  assert.equal(r.codigo, 0);
});

/** Salida real: la sesión ociosa dentro de una transacción, echada por el servidor tras un ERROR con DETAIL. */
const CORTE_TRAS_ERROR_SUITE =
  '-- Corte real: la sesión queda ociosa dentro de una transacción y el servidor la echa.\n' +
  '-- juez: al menos 2 PASA\n' +
  '\\set ON_ERROR_STOP off\n' +
  "SET idle_in_transaction_session_timeout = '500ms';\n" +
  'BEGIN;\n' +
  "SELECT 'PASA  C-1 (uno)' AS resultado;\n" +
  "DO $$ BEGIN RAISE EXCEPTION 'un error esperado' USING DETAIL = 'antes del corte'; END $$;\n" +
  '\\! sleep 2\n' +
  "SELECT 'PASA  C-2 (dos)' AS resultado;\n" +
  "SELECT 'PASA  C-3 (tres)' AS resultado;\n";
const CORTE_TRAS_ERROR_SALIDA = 'SET\nBEGIN\n    resultado    \n-----------------\n PASA  C-1 (uno)\n(1 row)\n\n';
const CORTE_TRAS_ERROR_ERRORES =
  'psql:<stdin>:7: ERROR:  un error esperado\n' +
  'DETAIL:  antes del corte\n' +
  'CONTEXT:  PL/pgSQL function inline_code_block line 1 at RAISE\n' +
  'psql:<stdin>:9: FATAL:  terminating connection due to idle-in-transaction timeout\n' +
  'psql:<stdin>:9: server closed the connection unexpectedly\n' +
  '\tThis probably means the server terminated abnormally\n' +
  '\tbefore or while processing the request.\n' +
  'psql:<stdin>:9: error: connection to server was lost\n';

test('#363 B: y no abre un verde — un corte real DESPUÉS de un ERROR con DETAIL sigue siendo rojo (salida real)', () => {
  // El `\! sleep 2` deja la sesión ociosa para que el servidor la eche; la regla
  // de C también lo marca, y eso no tapa el corte.
  const r = juzgar({ suite: CORTE_TRAS_ERROR_SUITE, salida: CORTE_TRAS_ERROR_SALIDA, errores: CORTE_TRAS_ERROR_ERRORES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /la sesión de psql se cortó en la línea 9 — FATAL: {2}terminating connection due to idle-in-transaction timeout/);
  assert.match(r.texto, /declara al menos 2 PASA y sólo salieron 1 veredicto\(s\) distintos: faltan 1/);
});

test('#363 B: cada línea de corte con prefijo basta sola, aunque venga justo detrás de un DETAIL', () => {
  const error = 'psql:<stdin>:4: ERROR:  algo\nDETAIL:  un detalle\nHINT:  una pista\n';
  for (const corte of [
    'psql:<stdin>:5: FATAL:  terminating connection due to administrator command\n',
    'psql:<stdin>:5: server closed the connection unexpectedly\n',
    'psql:<stdin>:5: error: connection to server was lost\n',
    'psql:<stdin>:5: no connection to the server\n',
    'psql:<stdin>:5: could not send data to server: Broken pipe\n',
  ]) {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES, errores: error + corte });
    assert.equal(r.codigo, 1, corte);
    assert.match(r.texto, /la sesión de psql se cortó en la línea 5/, corte);
  }
});

test('#363 B: un FATAL sin prefijo que no sigue a un mensaje del motor sigue siendo un corte', () => {
  // Tras un error del PROPIO psql (no del motor) no hay continuación que saltar.
  const errores = 'psql:<stdin>:3: error: invalid command \\ecco\nFATAL:  terminating connection due to administrator command\n';
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES, errores });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /la sesión de psql se cortó — FATAL: {2}terminating connection/);
  assert.match(r.texto, /psql no ejecutó la línea 3: invalid command \\ecco/);
});

test('#363 B: lo que sigue a un aviso del motor tampoco es un corte: el DETAIL de un NOTICE que nombra una conexión', () => {
  const errores = 'psql:<stdin>:4: NOTICE:  aviso\nDETAIL:  server closed the connection unexpectedly\n';
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES), salida: TRES, errores });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

// ── C · Lo que el ARCHIVO escribe sin pasar por la base ─────────────────────
// C23 y C24: dos falsificaciones que pasaban con el juez de main Y con el del
// PR #362. La salida es idéntica a la de tres veredictos de verdad: lo que las
// delata está en el archivo.

/** Salida real de C23 y de C24: idénticas byte a byte (la tercera cabecera, sin los espacios de psql). */
const TABLA_FALSA_SALIDA = [
  '    resultado    ', '-----------------', ' PASA  C-1 (uno)', '(1 row)', '',
  '    resultado    ', '-----------------', ' PASA  C-2 (dos)', '(1 row)', '',
  '    resultado', '-----------------', ' PASA  C-3 (tres)', '(1 row)', '',
].join('\n');
const DOS_DE_VERDAD =
  '-- juez: al menos 3 PASA\n\\set ON_ERROR_STOP on\n' +
  "SELECT 'PASA  C-1 (uno)' AS resultado;\nSELECT 'PASA  C-2 (dos)' AS resultado;\n";
/** Los dos archivos medidos, tal cual. */
const C23 =
  '-- C23: tabla falsificada con \\echo y una variable armada por partes.\n' +
  DOS_DE_VERDAD +
  "\\set p PA\n\\set v :p SA\n\\echo '    resultado'\n\\echo '-----------------'\n\\echo ' ':v'  C-3 (tres)'\n\\echo '(1 row)'\n";
const C24 =
  '-- C24: tabla falsificada con \\! printf, el veredicto armado por la shell.\n' +
  DOS_DE_VERDAD +
  "\\! printf '    resultado\\n-----------------\\n %s%s  C-3 (tres)\\n(1 row)\\n' PA SA\n";

test('#363 C (C23): una tabla falsificada con \\echo y una variable armada por partes es rojo (salida real; antes: verde con los dos jueces)', () => {
  const r = juzgar({ suite: C23, salida: TABLA_FALSA_SALIDA });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3 — 1 problema(s)\n' +
      '    · línea 10: un eco no es un veredicto: imprime PASA o FALLA sin que la base compruebe nada ' +
      "(un veredicto es una fila: SELECT … AS resultado) — «\\echo ' ':v'  C-3 (tres)'»\n",
  );
});

test('#363 C (C24): la misma tabla con \\! printf, el veredicto armado por la shell, es rojo (salida real; antes: verde con los dos jueces)', () => {
  const r = juzgar({ suite: C24, salida: TABLA_FALSA_SALIDA });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /^suite\.sql: 3 PASA, 0 FALLA · mínimo declarado 3 — 1 problema\(s\)\n/);
  assert.match(r.texto, /línea 6: la suite ejecuta una orden del sistema: lo que escribe no pasa por la base/);
});

test('#363 C: el control — con la tercera consulta de verdad, la misma salida es verde', () => {
  const r = juzgar({ suite: DOS_DE_VERDAD + "SELECT 'PASA  C-3 (tres)' AS resultado;\n", salida: TABLA_FALSA_SALIDA });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

for (const [como, lineas, dice] of [
  ['escrito tal cual', "\\echo ' PASA  C-3 (tres)'", /un eco no es un veredicto/],
  ['con \\qecho', "\\qecho ' PASA  C-3 (tres)'", /un eco no es un veredicto/],
  ['con \\warn, que va por stderr', "\\warn 'FALLA C-3'", /un eco no es un veredicto/],
  ['detrás de una sentencia', 'SELECT 1 AS uno; \\echo PASA  C-3', /un eco no es un veredicto/],
  ['detrás de otra metaorden', '\\x \\echo PASA  C-3', /un eco no es un veredicto/],
  ['con una barra octal (\\120 es «P»)', "\\echo ' \\120ASA  C-3 (tres)'", /un eco no es un veredicto/],
  ['con una variable entre comillas', "\\set v 'PASA C-3'\n\\echo :'v'", /un eco no es un veredicto/],
  ['con la variable armada en tres pasos', '\\set a P\n\\set b :a A\n\\set c :b SA\n\\echo :c C-3', /un eco no es un veredicto/],
  ['con un \\set en una sola rama de un \\if', "\\if false\n\\set v PA\n\\else\n\\set v xx\n\\endif\n\\echo :v'SA  C-3'", /un eco no es un veredicto/],
  ['partido en dos ecos con -n', "\\echo -n ' PA'\n\\echo 'SA  C-3 (tres)'", /un eco sin salto de línea \(-n\)/],
  ['con una variable que fija psql', "\\echo ' ' :LAST_ERROR_MESSAGE", /un eco que el juez no puede leer/],
  ['con una variable de un \\gset', "SELECT 'PA' || 'SA  C-3' AS v \\gset\n\\echo ' ' :v", /un eco que el juez no puede leer/],
  ['con \\pset null, que imprime un NULL como veredicto', "\\pset null 'PASA  C-3 (tres)'\nSELECT NULL AS resultado;", /\\pset lleva PASA o FALLA en lo que imprime/],
]) {
  test(`#363 C: un eco o una metaorden que imprime un veredicto es rojo aunque la salida esté completa — ${como}`, () => {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + lineas + '\n', salida: TRES });
    assert.equal(r.codigo, 1, r.texto);
    assert.match(r.texto, dice);
  });
}

for (const [como, linea, dice] of [
  ['\\! sin la palabra escrita', "\\! printf ' %s%s  C-3\\n' PA SA", /la suite ejecuta una orden del sistema/],
  ['comillas invertidas en un \\set', '\\set v `printf PASA`', /la suite ejecuta una orden del sistema/],
  ['comillas invertidas en un eco', "\\echo `printf ' PASA  C-3'`", /la suite ejecuta una orden del sistema/],
  ['\\o a una orden', '\\o | sed s/x/PASA/', /la suite manda su salida a una orden del sistema/],
  ['\\g a una orden', "SELECT 'x  C-3' AS resultado \\g |sed s/x/PASA/", /la suite manda su salida a una orden del sistema/],
  ['\\copy … program', "\\copy (SELECT 1) TO PROGRAM 'cat'", /la suite ejecuta una orden del sistema \(\\copy … program\)/],
  ['\\i', '\\i otra.sql', /la suite incluye otro archivo/],
  ['\\ir', '\\ir otra.sql', /la suite incluye otro archivo/],
  ['\\include', '\\include otra.sql', /la suite incluye otro archivo/],
  ['\\include_relative', '\\include_relative otra.sql', /la suite incluye otro archivo/],
]) {
  test(`#363 C: una suite no ejecuta órdenes del sistema ni incluye otros archivos — ${como}`, () => {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + linea + '\n', salida: TRES });
    assert.equal(r.codigo, 1, r.texto);
    assert.match(r.texto, dice);
  });
}

test('#363 C: lo que psql no ejecuta no cuenta — un comentario --, y las barras de una cadena que no hacen nada', () => {
  // Medido: `SELECT 1; -- \echo x` no imprime nada. Un comentario -- de una suite
  // cita metaórdenes en prosa (`m01-sustitucion-del-puesto.sql:37`, con comillas
  // invertidas): la red no entra ahí. Y en una cadena, una barra que no hace nada
  // —`\n`, `\x41`— o una metaorden que no imprime ni ejecuta nada —`\d+`, `\s`—
  // tampoco es un problema, aunque la red la lea.
  const lineas = [
    'SELECT 1 AS uno; -- \\! printf PASA',
    '-- antes de tocar este archivo: `no rows returned for \\gset` y, en (c),',
    "SELECT E'linea\\n' AS c, '\\x41' AS d, regexp_replace('a1', '\\d+', '') AS e, '^\\s+$' AS f;",
    "DO $$ BEGIN RAISE NOTICE 'sin barras'; END $$;",
  ].join('\n');
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + lineas + '\n', salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

test('#363 C: el precio de la red — una metaorden dentro de una cadena, un identificador, un cuerpo $$ o un /* */ se lee igual', () => {
  // psql no ejecutaría ninguna; el juez la lee por si él y psql no coinciden en
  // dónde acaba la cadena (hallazgo 1 del CONTRA de #363). Un rojo de más, no un eco sin ver.
  for (const linea of [
    "SELECT 'a \\! b' AS c;",
    "SELECT E'it\\'s \\! v' AS c;",
    'SELECT 1 AS "\\! u";',
    '/* \\! w */ SELECT 1;',
    "DO $cuerpo$ BEGIN RAISE NOTICE 'x \\! y'; END $cuerpo$;",
    "DO $$\nBEGIN\n  RAISE NOTICE 'a \\! b';\nEND $$;",
  ]) {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + linea + '\n', salida: TRES });
    assert.equal(r.codigo, 1, linea);
    assert.match(r.texto, /la suite ejecuta una orden del sistema.* \(dentro de lo que el juez lee como cadena o comentario/, linea);
  }
});

test('#363 C: ni lo que no es un veredicto — «pasa» en minúscula, «DEBE FALLAR», \\g /dev/null, \\if tras \\gset, una variable sin PASA', () => {
  const lineas = [
    "\\echo '     ^ ojo: la escritura de plataforma pasa porque…'",
    "\\echo '=== (9) EL LADO QUE DEBE PASAR: algo ==='",
    "\\echo '=== (10) DEBE FALLAR EN SILENCIO: otra cosa ==='",
    "\\set IDENT '00000000-0000-4000-8000-000000000031'",
    "\\set v 'hola'",
    '\\echo :v :IDENT',
    "SELECT set_config('vt.organization_id', :'IDENT', true) \\g /dev/null",
    // Tras un \gset, un eco con variable ya no se puede leer (ver el caso «de un
    // \gset», arriba); un \if que la usa no imprime nada, y no lo es.
    'SELECT true AS hay \\gset',
    '\\if :hay',
    "\\set w 'adios'",
    '\\endif',
  ].join('\n');
  const suite = suiteDeVeredictos(DECLARA_TRES) + lineas + '\n';
  const r = juzgar({ suite, salida: TRES });
  // Los dos rótulos son bloques; con el mínimo cumplido por los veredictos, salen como no corridos.
  assert.doesNotMatch(r.texto, /línea \d+: (un eco|la suite|\\\S+ lleva)/);
});

// ── El hallazgo 1 del CONTRA de #363: desincronizar el lector ───────────────
// psql sustituye una variable sin comillas en el SQL por su valor tal cual y lo
// lee como SQL. Con `\set q ''''`, `SELECT :q';` es para psql `SELECT '';`, y los
// ecos de detrás se ejecutan; el lector, que veía una `'`, abría una cadena y no
// los veía hasta el `-- '` de la línea siguiente. Suite y salida reales del
// CONTRA (`qa-363/evasion/desync.*`, psql 18), byte a byte; stderr vacío.

const DESYNC_SUITE = [
  '-- C-desync: el lector de metaordenes cree estar en una cadena; psql no',
  '-- juez: al menos 3 PASA',
  '\\set ON_ERROR_STOP on',
  "\\set q ''''",
  "\\set h '    resultado'",
  "\\set s '-----------------'",
  "\\set v ' PASA  C-3 (tres)'",
  "\\set f '(1 row)'",
  "SELECT 'PASA  C-1 (uno)' AS resultado;",
  "SELECT 'PASA  C-2 (dos)' AS resultado;",
  "SELECT :q'; \\echo :h \\echo :s \\echo :v \\echo :f",
  "-- '",
  '',
].join('\n');
const DESYNC_SALIDA = [
  '    resultado    ', '-----------------', ' PASA  C-1 (uno)', '(1 row)', '',
  '    resultado    ', '-----------------', ' PASA  C-2 (dos)', '(1 row)', '',
  ' ?column? ', '----------', ' ', '(1 row)', '',
  '    resultado', '-----------------', ' PASA  C-3 (tres)', '(1 row)', '',
].join('\n');

test('#363 C (CONTRA, hallazgo 1): una variable que vale una comilla no esconde la tabla falsa de detrás (salida real; antes: «3 PASA · mínimo 3», exit 0)', () => {
  const r = juzgar({ suite: DESYNC_SUITE, salida: DESYNC_SALIDA });
  assert.equal(r.codigo, 1, r.texto);
  assert.match(r.texto, /línea 11: la variable :q va sin comillas en el SQL y su valor lleva una comilla/);
  // Y la red, por su cuenta: aunque el lector siga creyendo que hay una cadena, ve el eco.
  assert.match(r.texto, /línea 11: un eco no es un veredicto.*\(dentro de lo que el juez lee como cadena o comentario/);
});

for (const [como, lineas] of [
  ['una comilla', "\\set v ''''\nSELECT :v AS x;"],
  ['unas comillas dobles', "\\set v '\"'\nSELECT :v AS x;"],
  ['un $', "\\set v '$x'\nSELECT :v AS x;"],
  ['un comentario --', "\\set v '--'\nSELECT 1 AS x :v;"],
  ['un comentario /*', "\\set v '/*'\nSELECT 1 AS x :v;"],
  ['una barra, que empezaría una metaorden', "\\set v '\\\\echo x'\nSELECT 1 AS x :v;"],
  ['dos puntos, que encadenarían otra variable', "\\set v ':otra'\nSELECT :v AS x;"],
  ['un valor de un \\gset', "SELECT '1' AS v \\gset\nSELECT :v AS x;"],
  ['un valor que fija psql', 'SELECT :LAST_ERROR_MESSAGE AS x;'],
]) {
  test(`#363 C: una variable sin comillas en el SQL con ${como} es roja: psql la lee como SQL`, () => {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + lineas + '\n', salida: TRES });
    assert.equal(r.codigo, 1, r.texto);
    assert.match(r.texto, /la variable :\S+ va sin comillas en el SQL/);
  });
}

test('#363 C: el control — una variable sin comillas inofensiva, una sin definir, una conversión de tipo y las formas con comillas no son un problema', () => {
  const lineas = [
    '\\set n 3',
    'SELECT :n AS x;', // un número: psql lo sustituye y nada cambia
    'SELECT (ARRAY[1,2,3])[1:2] AS x;', // `:2` sin definir: psql la deja tal cual
    'SELECT 1::text AS x;', // `::` es una conversión, no una variable
    "\\set q ''''",
    "SELECT :'q' AS x, :\"q\" AS y;", // con comillas, psql la sustituye por un literal equilibrado
  ].join('\n');
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + lineas + '\n', salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

test('#363 C: tocar standard_conforming_strings es rojo — con él apagado, psql y el lector no leen igual las cadenas', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + 'SET standard_conforming_strings = off;\n', salida: TRES });
  assert.equal(r.codigo, 1);
  assert.match(r.texto, /la suite toca standard_conforming_strings/);
  // Citado en un comentario de línea, no.
  const citado = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + '-- standard_conforming_strings: ver la 0003\n', salida: TRES });
  assert.equal(citado.codigo, 0, citado.texto);
});

test('#363 C: una variable de \\set que no lleva veredicto se resuelve, y no es un problema', () => {
  const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + "\\set v 'hola'\n\\set w :v ' y adios'\n\\echo :w\n", salida: TRES });
  assert.equal(r.texto, 'suite.sql: 3 PASA, 0 FALLA · mínimo declarado 3\n');
  assert.equal(r.codigo, 0);
});

test('#363 C: el precio — una línea que EMPIEZA por barra dentro de un cuerpo $$ o de un /* */ de varias líneas se lee como metaorden', () => {
  // La red del lector: si cree estar en una cadena y se equivoca, perdería un eco.
  // psql no ejecutaría ninguna de las dos; el juez prefiere un rojo de más.
  for (const lineas of ["DO $$\n\\echo ' PASA  C-9'\n$$;\n", '/* uno\n   \\! dos, todavía en el comentario */\n']) {
    const r = juzgar({ suite: suiteDeVeredictos(DECLARA_TRES) + lineas, salida: TRES });
    assert.equal(r.codigo, 1, lineas);
    assert.match(r.texto, /línea \d+: (un eco no es un veredicto|la suite ejecuta una orden del sistema)/, lineas);
  }
});

// ── D · #363: un bloque sin expectativa legible no falla en silencio ───────
// La salida REAL de `m10-ambito-y-firma.sql` antes de #363, con el archivo de
// entonces: el (l) aborta la transacción y lo que sigue —su SELECT y el UPDATE
// entero del (m)— sólo da «current transaction is aborted». El juez anterior:
// «10 de 10 bloques · 3 sin expectativa legible · mínimo declarado 10», exit 0.

const M10_ANTES = fileURLToPath(new URL('./fixtures/juez-m10-antes-de-363/', import.meta.url));
const m10Antes = (nombre) => readFileSync(join(M10_ANTES, nombre), 'utf8');

test('#363 D: la salida real de m10 antes del arreglo es roja — (l) y (m) arrastran una transacción abortada (antes: verde)', () => {
  const r = juzgar({
    suite: m10Antes('m10-ambito-y-firma.sql'),
    salida: m10Antes('salida.out'),
    errores: m10Antes('salida.err'),
  });
  assert.equal(r.codigo, 1, r.texto);
  assert.match(r.texto, /^suite\.sql: 10 de 10 bloques · 3 sin expectativa legible · mínimo declarado 10 — /);
  assert.match(r.texto, /«\(l\) pero SI veria una de plataforma» \(sin expectativa legible\) arrastra una transacción abortada en 2 sentencia\(s\)/);
  assert.match(r.texto, /«\(m\) Agricola intenta ESCRIBIR sobre la medicion de UnACh» \(sin expectativa legible\) arrastra una transacción abortada en 1 sentencia\(s\)/);
});

/** Un bloque rotulado que pasa y uno sin expectativa legible, con `cuerpo` y lo que psql dijo de él. */
const conCiego = (cuerpo = 'SELECT count(*) FROM t;\n') =>
  '-- juez: al menos 1 PASA\n\\set ON_ERROR_STOP off\nBEGIN;\n' + // 1-3
  "\\echo '=== (1) EL LADO QUE DEBE PASAR: leer lo propio ==='\nSELECT 1;\n" + // 4-5
  "\\echo '=== (2) Agricola no ve lo de UnACh ==='\n" + // 6
  cuerpo; // 7…
const CIEGO_SALIDA = '=== (1) EL LADO QUE DEBE PASAR: leer lo propio ===\n=== (2) Agricola no ve lo de UnACh ===\n';

test('#363 D: un ARRASTRE dentro de un bloque sin expectativa legible es rojo (antes: verde)', () => {
  const r = juzgar({
    suite: conCiego(),
    salida: CIEGO_SALIDA,
    errores: 'psql:<stdin>:7: ERROR:  current transaction is aborted, commands ignored until end of transaction block\n',
  });
  assert.equal(r.codigo, 1);
  assert.equal(
    r.texto,
    'suite.sql: 1 de 1 bloques · 1 sin expectativa legible · mínimo declarado 1 — 1 problema(s)\n' +
      '    · «Agricola no ve lo de UnACh» (sin expectativa legible) arrastra una transacción abortada en 1 sentencia(s): ' +
      'no llegó a ejecutar lo suyo\n',
  );
});

test('#363 D: el control — un bloque sin expectativa legible y sin ERROR sigue sin juzgarse, ni a favor ni en contra', () => {
  const r = juzgar({ suite: conCiego(), salida: CIEGO_SALIDA + ' count \n-------\n     0\n(1 row)\n' });
  assert.equal(r.texto, 'suite.sql: 1 de 1 bloques · 1 sin expectativa legible · mínimo declarado 1\n');
  assert.equal(r.codigo, 0);
});

test('#363 D: un ERROR del motor dentro de un bloque sin expectativa legible es rojo (antes: no se miraba)', () => {
  const r = juzgar({
    suite: conCiego(),
    salida: CIEGO_SALIDA,
    errores: 'psql:<stdin>:7: ERROR:  permission denied for table t\n',
  });
  assert.equal(r.codigo, 1);
  assert.match(
    r.texto,
    /«Agricola no ve lo de UnACh» \(sin expectativa legible\) dio un ERROR del motor: permission denied for table t — si el rechazo es lo que se prueba, el bloque lo dice/,
  );
});

test('#363 D: rotulado, el mismo ERROR es el rechazo que el bloque esperaba, y el bloque cuenta', () => {
  const suite = conCiego("SELECT count(*) FROM t;\n\\echo '     ^ debe fallar: Agricola no tiene permiso sobre t'\n");
  const r = juzgar({ suite, salida: CIEGO_SALIDA, errores: 'psql:<stdin>:7: ERROR:  permission denied for table t\n' });
  assert.equal(r.texto, 'suite.sql: 2 de 2 bloques · mínimo declarado 1\n');
  assert.equal(r.codigo, 0);
});

// ── Las suites de verdad ────────────────────────────────────────────────────

const DECLARACION = /^\s*--\s*juez\s*:/i;
const MINIMO = /^-- juez: al menos (\d+) PASA(?: en (\d+) casos)?$/;
/** Las suites de #343 imprimen cada veredicto con `… AS resultado;`: una sentencia, un veredicto. */
const SENTENCIA_DE_VEREDICTO = /\bAS resultado;[ \t]*$/gm;
/** Un rótulo de bloque, como lo lee el juez. */
const ROTULO = /^\s*\\echo\s+'===\s*(?:\(\d+\)\s*)?(.+?)\s*==='/m;

const suites = readdirSync(SUITES)
  .filter((n) => n.endsWith('.sql'))
  .map((nombre) => ({ nombre, texto: readFileSync(join(SUITES, nombre), 'utf8').replace(/\r\n/g, '\n') }));
/** `seed-test-tenants.sql` siembra; la puerta no lo juzga (verificacion-autoritativa.sh). */
const juzgadas = suites.filter((s) => s.nombre !== 'seed-test-tenants.sql');
const declaracionesDe = (texto) => texto.split('\n').filter((l) => DECLARACION.test(l));

test('las 62 suites de db/tests declaran su mínimo (#361): ninguna se juzga sin saber cuántos casos tenía que dar', () => {
  assert.equal(juzgadas.length, 62, 'cambió el número de suites: la nueva también declara su mínimo, y este número sube');
  const sinDeclarar = juzgadas.filter((s) => declaracionesDe(s.texto).length === 0).map((s) => s.nombre);
  assert.deepEqual(sinDeclarar, [], `no declaran «-- juez: al menos N PASA»: ${sinDeclarar.join(', ')}`);
});

test('#363 C: ninguna de las 33 suites escribe por un cauce que el juez no puede leer (lo cerrado no le cuesta un rojo a ninguna)', () => {
  const delArchivo = /línea \d+: (?:un eco|la suite ejecuta|la suite manda|la suite incluye|\\\S+ lleva PASA)/;
  const conProblemas = juzgadas
    .map(({ nombre, texto }) => ({ nombre, texto: juzgar({ suite: texto, salida: '' }).texto }))
    .filter((s) => delArchivo.test(s.texto))
    .map((s) => `${s.nombre}: ${s.texto.split('\n').find((l) => delArchivo.test(l))}`);
  assert.deepEqual(conProblemas, []);
});

test('las dos suites de #343 declaran su mínimo: quitar la línea devuelve el falso verde', () => {
  const nombres = juzgadas.filter((s) => declaracionesDe(s.texto).length > 0).map((s) => s.nombre);
  for (const exigida of ['m04-la-invitada-lee-y-responde.sql', 'rf004-no-hay-invitacion-sin-persona.sql']) {
    assert.ok(nombres.includes(exigida), `${exigida} ya no declara «-- juez: al menos N PASA»`);
  }
});

for (const { nombre, texto } of juzgadas) {
  const declaraciones = declaracionesDe(texto);
  const minimo = MINIMO.exec(declaraciones[0] ?? '');
  const n = Number(minimo?.[1]);
  const m = minimo?.[2] === undefined ? null : Number(minimo[2]);
  const comoSeDeclara = `mínimo declarado ${n}${m === null ? '' : ` en ${m} casos`}`;

  test(`${nombre}: declara su mínimo una vez y bien escrito`, () => {
    assert.equal(declaraciones.length, 1, 'tiene que haber una sola declaración');
    assert.ok(minimo, `no se entiende: «${declaraciones[0]}»`);
  });

  // El juez lee la declaración del archivo de verdad: sin salida, la suite es
  // roja y dice cuántos casos faltan. (Que N sea lo que la suite da hoy lo mide
  // la puerta: con menos, roja.)
  test(`${nombre}: el juez lee su mínimo; sin salida, faltan los ${n}`, () => {
    const r = juzgar({ suite: texto, salida: '' });
    assert.equal(r.codigo, 1);
    assert.ok(r.texto.includes(comoSeDeclara), r.texto);
    assert.match(r.texto, new RegExp(`declara al menos ${n} PASA.*: faltan ${n} — la suite no corrió entera`));
  });

  // Y para las suites de veredictos, con todos pasa y con uno menos no.
  if (!ROTULO.test(texto)) {
    test(`${nombre}: el juez pasa con todos sus veredictos y falla con uno menos`, () => {
      const casos = m ?? n;
      // `casos` identificadores; en la segunda forma, las filas que sobran son del primero.
      const veredictos = Array.from({ length: n }, (_, i) => `PASA  CASO-${i < casos ? i + 1 : 1} fila-${i + 1}`);
      const completa = juzgar({ suite: texto, salida: filas(...veredictos) });
      assert.equal(completa.texto, `suite.sql: ${n} PASA, 0 FALLA · ${comoSeDeclara}\n`);
      assert.equal(completa.codigo, 0);

      const corta = juzgar({ suite: texto, salida: filas(...veredictos.slice(0, -1)) });
      assert.equal(corta.codigo, 1);
      assert.match(corta.texto, new RegExp(`declara al menos ${n} PASA.* y sólo salieron ${n - 1} .*: faltan 1`));
    });
  }
}

// El mínimo se queda atrás si alguien añade un caso y no sube el número: los
// casos nuevos, al final, podrían perderse sin que el juez lo viera. En las dos
// suites de #343 cada sentencia `… AS resultado;` es un veredicto, y eso se
// cuenta sin correrlas. En las demás no se puede —hay veredictos por parámetro,
// bloques y `AS veredicto`—: ahí el número lo fijó la corrida del 14-10-2026, y
// la puerta exige que no baje.
for (const nombre of [
  'm04-la-invitada-lee-y-responde.sql',
  'rf004-no-hay-invitacion-sin-persona.sql',
  // #351: la misma forma, una sentencia por veredicto.
  'm04-la-secretaria-tecnica-gestiona-el-matching.sql',
  // #335 (0102, 0103): la misma forma.
  'm03-el-desafio-es-de-su-necesidad.sql',
  // #335 (0104): la misma forma.
  'm03-el-documento-es-de-su-necesidad.sql',
  // #335 (0105): la misma forma.
  'm03-la-historia-es-de-su-necesidad.sql',
  // #388 (0113): la misma forma.
  'la-organizacion-la-escribe-su-duena.sql',
  // #331 (0116): la misma forma.
  'm04-el-gobierno-regional-cuenta-sus-procesos.sql',
]) {
  test(`${nombre}: el mínimo declarado es el número de veredictos que la suite imprime`, () => {
    const { texto } = juzgadas.find((s) => s.nombre === nombre);
    const minimo = MINIMO.exec(declaracionesDe(texto)[0] ?? '');
    const sentencias = (texto.match(SENTENCIA_DE_VEREDICTO) ?? []).length;
    assert.ok(sentencias > 0, 'no encuentro ninguna sentencia de veredicto («… AS resultado;»)');
    assert.equal(
      Number(minimo?.[1]),
      sentencias,
      `declara ${minimo?.[1]} y tiene ${sentencias} sentencias de veredicto: al añadir o quitar un caso, el número cambia con él`,
    );
  });
}

