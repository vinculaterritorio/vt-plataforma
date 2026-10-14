#!/usr/bin/env node
/**
 * Juzga la salida de una suite de `db/tests` sin que haga falta un humano.
 *
 * Sólo `cross-tenant.sql` imprime veredictos («PASA VT-TST-…», «FALLA VT-TST-…»).
 * Las otras nueve usan otra convención: rotulan cada bloque con
 *
 *     === (3) DEBE FALLAR: corregir lo ya registrado ===
 *     === (1) EL LADO QUE DEBE PASAR: una llamada con su consumo ===
 *
 * y llevan `ON_ERROR_STOP off` a propósito, porque atacan la base esperando que
 * el motor rechace cosas. El resultado es que psql termina en 0 pase lo que
 * pase: en CI esas nueve estarían siempre en verde sin comprobar nada, que es la
 * misma forma de teatro que este proyecto ya se encontró con ocho archivos de
 * prueba excluidos del marcador.
 *
 * Lo que hace este juez es leer la convención que ya existe:
 *
 *   · un bloque «DEBE FALLAR» tiene que producir al menos un ERROR del motor;
 *   · un bloque «DEBE FALLAR EN SILENCIO» es lo contrario: RLS no rechaza, deja
 *     la fila fuera de alcance y el UPDATE afecta a cero filas. Un ERROR ahí
 *     sería tan malo como un UPDATE 1;
 *   · un bloque «DEBE PASAR» no puede producir ninguno;
 *   · una suite sin veredictos ni bloques rotulados no se da por buena: no se
 *     distingue de una que no llegó a ejecutarse.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * POR QUÉ LOS ERRORES SE UBICAN POR NÚMERO DE LÍNEA Y NO POR ORDEN DE APARICIÓN
 *
 * La primera versión miraba en qué bloque caía cada ERROR según el orden del
 * texto, con la salida capturada como `psql … 2>&1`. Eso es una carrera: psql
 * escribe los resultados por stdout y los errores por stderr, y cuando stdout es
 * una tubería va en bloques mientras stderr sale sin buffer. Medido sobre cinco
 * corridas de la MISMA suite contra bases idénticas: 7/7, 5/7, 6/7, 7/7, 7/7.
 * El error del bloque 5 aparecía dentro del 6 y se reportaban dos defectos en
 * M06 que no existen.
 *
 * Un CI que falla un tercio de las veces sin motivo es peor que no tener CI:
 * enseña a ignorarlo. Así que los errores no se ubican por dónde salieron sino
 * por el número de línea que el propio psql pone delante —`psql:<stdin>:39:
 * ERROR: …`—, contrastado con las líneas del archivo .sql. Eso no depende del
 * buffering de nadie.
 *
 * Las señales que viven en stdout —los rótulos y los «UPDATE 0»— sí se leen por
 * orden, y eso es seguro: mezclar stderr puede intercalar líneas entre ellas,
 * pero no reordenar stdout consigo mismo.
 *
 * ─── Y POR QUÉ ESO NO BASTÓ ────────────────────────────────────────────────
 *
 * Localizar por número de línea arregla la ATRIBUCIÓN, pero no salva el número
 * cuando las dos salidas se entrelazan DENTRO de una línea. `ERROR_MOTOR` está
 * anclado al principio: si un trozo de stdout aterriza delante de
 * `psql:<stdin>:64: ERROR:`, la expresión no casa y ese error deja de existir
 * para el juez —el bloque se reporta como «no fue rechazado por el motor»
 * cuando el motor sí lo rechazó—.
 *
 * Medido dos veces el 06-09-2026, con la misma firma: `m13-preevaluacion` (1
 * fallo en 10 observaciones) y `m01-sustitucion-del-puesto` (1 en 8), las dos
 * en verde 5 y 6 veces seguidas al correrlas aisladas, y las dos con el número
 * de línea del bloque acusado AUSENTE de la lista de errores vistos.
 *
 * Por eso este juez acepta ahora la salida de errores POR SEPARADO, en un
 * archivo: `juzgar-suite-sql.mjs <suite.sql> <archivo-de-stderr>`. Sin
 * entrelazado no hay línea que corromper. Se conserva el modo de una sola
 * entrada para usarlo a mano.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ─── CUÁNTOS VEREDICTOS TENÍA QUE HABER (#343, 13-10-2026) ──────────────────
 *
 * Contar «PASA» y «FALLA» dice cuántos veredictos SALIERON, no cuántos tenían
 * que salir. Medido por el CONTRA de #343: `m04-la-invitada-lee-y-responde.sql`
 * cortada a media suite —sin la mitad de sus casos— daba «N PASA, 0 FALLA»,
 * exit 0. Una suite que pierde casos se lee igual que una que los pasa todos.
 *
 * Por eso una suite puede DECLARAR su mínimo, con una línea de comentario en su
 * cabecera que este juez lee del archivo:
 *
 *     -- juez: al menos 119 PASA
 *
 * Con esa línea, menos «PASA» de los declarados es un problema aunque no haya
 * ninguna FALLA; y la suite se juzga por sus veredictos aunque no imprima
 * ninguno (cero veredictos son cero de N, no «una suite de bloques»).
 *
 *   · Se cuentan CASOS, no líneas (segundo CONTRA, H-3). El caso es el
 *     identificador que sigue a PASA o FALLA —«INV-21b» en «PASA  INV-21b (…)»—.
 *     Contando líneas, una suite que perdía un caso y repetía el veredicto de
 *     otro seguía llegando al mínimo. Con declaración, lo que se compara con el
 *     mínimo son los identificadores DISTINTOS, y uno que sale dos veces es un
 *     problema por sí solo: cada caso se juzga una vez.
 *   · Es un MÍNIMO: más «PASA» de los declarados no es un fallo. Que el número
 *     no se quede atrás al añadir casos lo vigila, para las suites que lo
 *     declaran, `scripts/pruebas/juzgar-suite-sql.test.mjs`.
 *   · Va en la CABECERA, antes de la primera sentencia: al final del archivo,
 *     una suite cortada la perdería junto con los casos que protege.
 *   · Una declaración que no se entiende, repetida, fuera de la cabecera o con
 *     un mínimo de cero es un problema, no un comentario más: mal escrita no
 *     protegería nada y nadie lo vería.
 *   · Y lo mismo la que ni siquiera empieza por «-- juez:» (segundo CONTRA,
 *     H-4): cualquier comentario del archivo que diga «al menos N PASA» y no
 *     sea la declaración es un problema. El precio: esa frase no se puede
 *     escribir en un comentario de una suite con otro sentido.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ─── LO QUE CERRÓ #361 (14-10-2026) ─────────────────────────────────────────
 *
 * Lo de arriba sólo valía para las suites que declaraban su mínimo: 2 de 33.
 * El CONTRA de #343 midió lo que quedaba fuera, y aquí se cierra:
 *
 *   · TODA suite declara su mínimo; la que no, es roja. En una suite de
 *     bloques, cada bloque rotulado que salió es un caso. Y la que da un
 *     veredicto por parámetro lo dice: «-- juez: al menos 77 PASA en 17 casos».
 *   · Un corte de la sesión —FATAL, «connection to server was lost»— es rojo,
 *     declare o no su mínimo; un error del propio psql («error:»), también.
 *   · Sólo cuenta como veredicto la FILA de una tabla de resultados. Un
 *     `\echo` o un NOTICE que digan «PASA» no cuentan; una FALLA sigue siendo
 *     roja salga por donde salga. Y un PASA cuyo texto dice « FALLA » es PASA.
 *   · Los bloques se juzgan aunque la suite imprima veredictos —dos suites
 *     mezclan los dos—, y un bloque cuyo rótulo no salió no corrió.
 *
 * Lo que este juez sigue sin poder juzgar, y CUENTA en vez de callar: lo que
 * IMPRIME un bloque «sin expectativa legible», cuyo resultado esperado está en
 * prosa («^ 0: un borrador es de su organización y de nadie más»).
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ─── LO QUE CERRÓ #363 (14-10-2026) ─────────────────────────────────────────
 *
 *   · Un rótulo con una comilla escapada —«la clave ''id''»— casa con el que
 *     imprime psql (H-8 del CONTRA de #361). Era un rojo falso: el bloque se
 *     daba por no corrido.
 *   · Un ERROR esperado cuyo DETAIL, HINT o CONTEXT nombra una conexión no es un
 *     corte (H-9). Era otro rojo falso. Ver CORTE_TRAS_PREFIJO.
 *   · Lo que el ARCHIVO escribe sin pasar por la base es rojo: un eco que
 *     imprime PASA, también a través de variables armadas por partes; una orden
 *     del sistema; otro archivo incluido. Cierra las dos falsificaciones que
 *     pasaban con los dos jueces (C23 y C24). Ver «Lo que el ARCHIVO escribe»,
 *     más abajo, y lo que eso NO cierra.
 *   · Y lo que desincronizaría ese lector de psql (hallazgo 1 del CONTRA de
 *     #363): una variable sin comillas en el SQL cuyo valor cambia cómo se lee
 *     lo que sigue —`\set q ''''` y `SELECT :q'; \echo …`— o cuyo valor no se
 *     conoce es roja, y una metaorden escrita donde el lector cree ver una
 *     cadena se lee igual. Ver `metaordenesDelArchivo`.
 *   · En un bloque sin expectativa legible, un ARRASTRE —«current transaction
 *     is aborted»— es rojo: el bloque no llegó a ejecutar lo suyo. Y un ERROR
 *     del motor, también: un bloque que no dice qué espera no puede fallar sin
 *     que se vea.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Uso:  psql … -f - < db/tests/m12-….sql 2> m12.err | node scripts/juzgar-suite-sql.mjs db/tests/m12-….sql m12.err
 *       (a mano también vale `2>&1 | … juzgar-suite-sql.mjs <suite>`, con el riesgo de entrelazado de arriba)
 * Sale 0 si la suite pasa, 1 si no.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const ruta = process.argv[2];
if (!ruta) {
  process.stderr.write("uso: juzgar-suite-sql.mjs <ruta del .sql>\n");
  process.exit(2);
}
const nombre = basename(ruta);
/** Cuando se pasa, los ERROR se leen de aquí y no de la entrada estándar. */
const rutaErrores = process.argv[3];

const ROTULO_SQL = /^\s*\\echo\s+'===\s*(?:\(\d+\)\s*)?(.*?)\s*==='/;
const ROTULO_SALIDA = /^===\s*(?:\(\d+\)\s*)?(.*?)\s*===\s*$/;
const ERROR_MOTOR = /^psql:[^:]*:(\d+):\s*ERROR:\s*(.*)$/;
/** Un veredicto explícito: «FALLA VT-…». No casa con «DEBE FALLAR:». */
const VEREDICTO_MAL = /(?:^|[\s|])FALLA\s+\S/;
const VEREDICTO_BIEN = /(?:^|[\s|])PASA\s+\S/;
/** El caso de un veredicto: el identificador que sigue a PASA o a FALLA. */
const CASO_MAL = /(?:^|[\s|])FALLA\s+(\S+)/;
const CASO_BIEN = /(?:^|[\s|])PASA\s+(\S+)/;
const CERO_FILAS = /^(UPDATE|DELETE|INSERT)\s+0(\s+0)?\s*$/;

/**
 * Un ERROR que no es del control que se prueba sino del destrozo que dejó el
 * anterior. Contarlo como «el bloque falló bien» daría por bueno un bloque que
 * ni siquiera llegó a ejecutar su sentencia.
 */
const ARRASTRE = [/current transaction is aborted/i, /savepoint ".*" does not exist/i];

/**
 * Lo que psql escribe por stderr sobre una línea del guion: `psql:<stdin>:118: …`.
 * (El modo de una sola entrada recibe estas líneas mezcladas con la salida.)
 */
const MENSAJE_PSQL = /^psql:[^:]*:(\d+):\s*(.*)$/;
/**
 * La sesión se cortó (#361). Medido el 14-10-2026 con psql 18.6, terminando la
 * conexión a media suite —`pg_terminate_backend`, desde la propia sesión y desde
 * otra—: psql escribe estas tres líneas, sale con 2 y NO ejecuta nada más:
 *
 *     psql:<stdin>:118: FATAL:  terminating connection due to administrator command
 *     psql:<stdin>:118: server closed the connection unexpectedly
 *     psql:<stdin>:118: error: connection to server was lost
 *
 * Ninguna dice «ERROR:», así que este juez no las veía: los veredictos que no
 * llegaron a salir no contaban en contra y la suite cortada daba verde —con
 * `m01-auditoria-de-membresia.sql`, «2 PASA, 0 FALLA» de nueve casos; con
 * `m12-el-gasto-no-se-edita.sql`, «10 de 10 bloques» con el bloque (10) sin
 * correr—. Un corte es rojo, declare la suite su mínimo o no.
 *
 * ANCLADO (CONTRA de #361, H-9; #363). Las frases se buscaban en cualquier parte
 * de cualquier línea de stderr, y psql escribe SIN prefijo las líneas DETAIL,
 * HINT y CONTEXT que siguen a un ERROR. Medido el 14-10-2026: un ERROR esperado
 * con `DETAIL:  server closed the connection unexpectedly` —un RAISE, un dblink,
 * un postgres_fdw— se leía como corte, y un bloque «DEBE FALLAR» que fallaba bien
 * daba rojo. Así que ahora:
 *
 *   · una frase de corte sólo cuenta detrás del prefijo `psql:<…>:N:`, que es
 *     como psql escribe las suyas (las tres líneas de arriba lo llevan);
 *   · `FATAL:` o `PANIC:` cuentan también al principio de una línea sin prefijo;
 *   · y las líneas sin prefijo que siguen a un mensaje del motor —ERROR o aviso—
 *     son la continuación de ese mensaje (DETAIL, HINT, CONTEXT, la segunda línea
 *     de un texto con saltos), y no se miran: un `RAISE EXCEPTION E'…\nFATAL: …'`
 *     tampoco es un corte.
 *
 * Lo que eso podría perder lo cubren dos cosas medidas: un corte real tras un
 * ERROR escribe sus líneas CON prefijo (medido con
 * `idle_in_transaction_session_timeout`: `psql:<stdin>:9: FATAL: …`, «server
 * closed…» y «error: connection to server was lost», las tres después de un
 * ERROR con DETAIL), y lo que no llegó a salir lo cuenta el mínimo declarado.
 */
const CORTE_TRAS_PREFIJO =
  /^(?:(?:FATAL|PANIC):|server closed the connection unexpectedly|(?:error: )?connection to server was lost|no connection to the server|You are currently not connected to a database|could not (?:send|receive) data (?:to|from) server)/;
const CORTE_SIN_PREFIJO = /^(?:FATAL|PANIC):/;
/** Un mensaje del motor con prefijo: lo que sigue sin prefijo es su continuación. */
const MENSAJE_DEL_MOTOR = /^(?:ERROR|WARNING|NOTICE|INFO|LOG|DEBUG\d?):/;
/**
 * Un error del PROPIO psql, no del motor: una metaorden que no existe
 * (`\ecco`), un `\i` de un archivo que no está. Con `ON_ERROR_STOP off` psql lo
 * escribe en minúsculas —«error:»—, sigue y sale con 0; este juez sólo leía
 * «ERROR:». Medido el 14-10-2026: `psql:<stdin>:3: error: invalid command \ecco`.
 */
const ERROR_DE_PSQL = /^error:\s*(.*)$/;
/** Un aviso del motor —RAISE NOTICE y compañía—: va por stderr, no es un resultado. */
const AVISO = /^(?:NOTICE|WARNING|INFO|LOG|DEBUG\d?):/;

/**
 * ─── EL CAUCE DE VEREDICTOS (#361) ─────────────────────────────────────────
 *
 * Un veredicto es una FILA de una tabla de resultados: lo que imprime un
 * `SELECT … AS resultado`. Hasta el 14-10-2026 contaba cualquier línea que
 * dijera «PASA algo», y el CONTRA de #343 lo midió por dos lados: un
 * `\echo 'PASA C-3'` completaba el mínimo de una suite que había perdido C-3, y
 * en el modo de una sola entrada lo completaba un `RAISE NOTICE 'PASA C-3'`.
 * Ninguno de los dos es un resultado de la base: el primero lo escribe psql
 * tal cual y el segundo es un aviso, que ni siquiera llega por la salida.
 *
 * psql (formato alineado, el de siempre: ninguna suite usa `\pset`, `\t` ni
 * `\x`) imprime cada tabla así, y nada más se le parece:
 *
 *        resultado        ← cabecera
 *     -----------------   ← separador: guiones y, entre columnas, «+»
 *      PASA  C-1 (uno)    ← fila: SIEMPRE empieza por un espacio
 *     (1 row)             ← pie, con el número de filas
 *
 * Así que la fila de un veredicto es la línea que empieza por espacio entre un
 * separador —con su cabecera encima— y un pie que cuenta al menos esas filas.
 *
 * El cauce es asimétrico a propósito: fuera de él un PASA NO cuenta, pero una
 * FALLA SIGUE siendo roja —en un `\echo`, en un aviso o en el texto de un
 * ERROR dentro de un bloque—. Lo que se cerró es que algo de fuera pudiera dar
 * verde, no que pudiera avisar.
 */
const SEPARADOR = /^-+(?:\+-+)*$/;
const PIE = /^\((\d+) rows?\)$/;

/** Los índices de las líneas que son filas de una tabla de resultados. */
function filasDeResultado(lineas) {
  const filas = new Set();
  let abierta = null;
  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i];
    // Un separador con su cabecera abre una tabla —y descarta la que estuviera
    // abierta sin pie: aquello no era una tabla—.
    if (SEPARADOR.test(linea) && i > 0 && lineas[i - 1].trim() !== "") {
      abierta = [];
      continue;
    }
    if (!abierta) continue;
    const pie = PIE.exec(linea);
    if (pie) {
      // Una celda con saltos de línea ocupa varias líneas: puede haber más
      // líneas que filas, nunca menos.
      if (abierta.length >= Number(pie[1])) for (const j of abierta) filas.add(j);
      abierta = null;
      continue;
    }
    if (linea.startsWith(" ")) abierta.push(i);
  }
  return filas;
}

/**
 * El veredicto de una fila, CELDA a CELDA (#361). Antes se buscaba FALLA en toda
 * la línea, y un PASA cuyo texto decía « FALLA » —«PASA  C-2 (si FALLA el
 * control, se ve)»— se leía como FALLA: un falso rojo, que enseña a no creerle
 * a la puerta. Lo que manda en una celda es la palabra con la que empieza.
 *
 * Y sólo en esa celda: una fila con dos columnas de veredicto —« PASA C-1 |
 * FALLA C-2 »— es FALLA, como antes. La primera versión de este arreglo tomaba
 * la primera celda y la daba por PASA; lo vio la mutación de control.
 *
 *   · una celda que empieza por FALLA, o que dice FALLA sin empezar por PASA,
 *     es FALLA; una FALLA en cualquier celda hace FALLA la fila;
 *   · si no, una celda que empieza por PASA —o lo dice a media celda, la forma
 *     de antes— hace PASA la fila.
 *
 * Así lo único que este arreglo vuelve verde es la FALLA escrita DENTRO de una
 * celda que empieza por PASA.
 *
 * `caso` es el identificador —lo que sigue a la palabra—; `fila`, el veredicto
 * entero, con los espacios normalizados: lo que distingue dos filas de un mismo
 * caso (ver «EN M CASOS», más abajo).
 */
const normaliza = (texto) => texto.trim().replace(/\s+/g, " ");
function veredictoDeFila(fila) {
  let pasa = null;
  for (const celda of fila.split("|")) {
    const texto = celda.trim();
    const empieza = /^(PASA|FALLA)\s+(\S+)/.exec(texto);
    if (empieza?.[1] === "PASA") {
      pasa ??= { tipo: "PASA", caso: empieza[2], fila: normaliza(texto.slice(4)) };
      continue;
    }
    if (empieza) return { tipo: "FALLA", caso: empieza[2], fila: normaliza(texto.slice(5)) };
    const mal = CASO_MAL.exec(celda);
    if (mal) return { tipo: "FALLA", caso: mal[1], fila: normaliza(fila) };
    const bien = CASO_BIEN.exec(celda);
    if (bien) pasa ??= { tipo: "PASA", caso: bien[1], fila: normaliza(fila) };
  }
  return pasa;
}

/**
 * Lo que psql imprime de un texto entre comillas simples de una metaorden (#363).
 * Medido el 14-10-2026 con psql 18.6: `''` sale como una comilla; `\t`, `\n`,
 * `\b`, `\r` y `\f`, como su carácter; `\101` (octal) y `\x41` (hexadecimal),
 * como «A»; y una barra delante de cualquier otro carácter, como ese carácter
 * (`\\` → `\`, `\q` → `q`).
 */
function desdeComillas(texto) {
  let fuera = "";
  for (let k = 0; k < texto.length; k++) {
    const c = texto[k];
    if (c === "'" && texto[k + 1] === "'") {
      fuera += "'";
      k++;
      continue;
    }
    if (c !== "\\" || k + 1 >= texto.length) {
      fuera += c;
      continue;
    }
    const resto = texto.slice(k + 1);
    const octal = /^[0-7]{1,3}/.exec(resto);
    const hexa = /^x([0-9A-Fa-f]{1,2})/.exec(resto);
    if (octal) {
      fuera += String.fromCharCode(parseInt(octal[0], 8));
      k += octal[0].length;
    } else if (hexa) {
      fuera += String.fromCharCode(parseInt(hexa[1], 16));
      k += hexa[0].length;
    } else {
      fuera += { n: "\n", t: "\t", b: "\b", r: "\r", f: "\f" }[resto[0]] ?? resto[0];
      k += 1;
    }
  }
  return fuera;
}

// ── Los bloques salen del ARCHIVO, con sus rangos de línea ───────────────────
const lineasSql = readFileSync(ruta, "utf8").split(/\r?\n/);
const bloques = [];
lineasSql.forEach((linea, i) => {
  const m = ROTULO_SQL.exec(linea);
  if (!m || !m[1]) return;
  const bloque = {
    // El título como lo IMPRIME psql, que es con lo que se casa el rótulo de la
    // salida (CONTRA de #361, H-8). Con el texto del archivo tal cual, un rótulo
    // con una comilla escapada —«la clave ''id''»— no casaba con el que salía
    // —«la clave 'id'»— y el bloque se daba por no corrido: un rojo falso.
    titulo: desdeComillas(m[1]),
    desde: i + 1, // psql cuenta desde 1
    hasta: Infinity,
    errores: [],
    arrastre: [],
    ceroFilas: false,
  };
  if (bloques.length) bloques[bloques.length - 1].hasta = bloque.desde;
  bloques.push(bloque);
});

/**
 * La expectativa NO siempre está en el rótulo.
 *
 * Medido el 06-09-2026 sobre las diez suites: 114 bloques, y este juez sólo
 * evaluaba 70. Los otros 44 imprimían números que nadie comparaba, y un número
 * impreso no es una aserción. El caso que lo destapó: sustituyendo la política
 * de aislamiento de `meeting` por `USING(true)`, el bloque «(16) RLS: desde
 * Agrícola no se ve nada de esto» sacaba 1 reunión, 2 participantes y 2 actas
 * ajenas —el texto íntegro de las actas de otra organización— y el juez decía
 * «8 de 8 bloques», exit 0.
 *
 * La causa es que hay dos convenciones y sólo se leía una. Unas suites ponen la
 * expectativa en el título —«=== (3) DEBE FALLAR: … ==='»— y otras la ponen en
 * la línea siguiente, como anotación: «^ debe fallar: M-01 es de plataforma».
 * Las dos son legibles; leer sólo la primera fue el error.
 *
 * Lo que sigue sin poder juzgarse es el bloque que anota un valor esperado en
 * prosa —«^ 0: un borrador es de su organización y de nadie más»—: eso exige
 * comparar la salida de la consulta, y ahí el juez se calla y lo CUENTA, en vez
 * de dar por bueno lo que no miró.
 */
const ANOTACION = /^\s*\\echo\s+'\s*\^?\s*(.*)'/;
for (const bloque of bloques) {
  if (/DEBE\s+(FALLAR|PASAR)/i.test(bloque.titulo)) {
    bloque.expectativa = bloque.titulo;
    continue;
  }
  const cuerpo = lineasSql.slice(bloque.desde, bloque.hasta === Infinity ? undefined : bloque.hasta - 1);
  for (const linea of cuerpo) {
    const m = ANOTACION.exec(linea);
    if (m && /debe\s+(fallar|pasar)/i.test(m[1])) {
      bloque.expectativa = m[1];
      break;
    }
  }
}

const paraLinea = (n) => bloques.find((b) => n >= b.desde && n < b.hasta);

// ── El mínimo declarado sale del ARCHIVO, y de su cabecera ───────────────────
// (Por qué existe: «CUÁNTOS VEREDICTOS TENÍA QUE HABER», arriba.)
const DECLARACION = /^\s*--\s*juez\s*:\s*(.*?)\s*$/i;
/**
 * Dos formas (#361):
 *
 *     -- juez: al menos 123 PASA             cada caso, una fila
 *     -- juez: al menos 77 PASA en 17 casos  un caso puede dar varias filas
 *
 * La segunda es para las suites que dan un veredicto POR PARÁMETRO: «ACT-02»
 * de `actores-publicos-aislamiento.sql` sale una vez por organización y por
 * tabla, con un texto distinto en cada fila. Con la primera forma eso es un
 * caso repetido —rojo—, y contar sólo los identificadores (17) dejaría perder
 * filas enteras de un caso sin que se viera. Así que se declaran los dos
 * números —las filas DISTINTAS (77) y los casos distintos (17)— y se exigen los
 * dos. Lo que no puede repetirse ahí es la fila idéntica, no el identificador.
 */
const MINIMO_DE_PASA = /^al menos (\d+) PASA(?: en (\d+) casos)?$/;
const FORMA = "«-- juez: al menos N PASA»";
/** La primera línea que no es ni un comentario ni un blanco: ahí acaba la cabecera. */
const primeraSentencia = lineasSql.findIndex((linea) => linea.trim() !== "" && !/^\s*--/.test(linea));
const problemasDeDeclaracion = [];
const minimos = [];
/** El «en M casos» de cada declaración, o `null` si es de la primera forma. */
const casosDeCadaMinimo = [];
/**
 * Lo que PARECE una declaración del mínimo, esté escrita como esté (segundo
 * CONTRA, H-4). La declaración sólo se lee si la línea empieza por «-- juez:».
 * Con una errata en esa clave —«-- juez al menos 3 PASA», «-- jues: …», un
 * comentario de bloque, una viñeta delante— la línea era un comentario más: la
 * suite no declaraba nada, y cortada volvía a dar verde. Así que un comentario
 * que dice «al menos N PASA» y no es LA declaración es un problema: o se
 * escribe bien, o se dice de otra forma.
 */
const PARECE_DECLARACION = /al\s+menos\s+\d+\s+PASA/i;
/** Un comentario de bloque abierto en una línea anterior y todavía sin cerrar. */
let enBloque = false;
lineasSql.forEach((linea, i) => {
  const veniaEnBloque = enBloque;
  for (let k = 0; k + 1 < linea.length; k++) {
    const par = linea[k] + linea[k + 1];
    if (!enBloque && par === "/*") {
      enBloque = true;
      k++;
    } else if (enBloque && par === "*/") {
      enBloque = false;
      k++;
    }
  }
  const m = DECLARACION.exec(linea);
  if (!m) {
    // Lo que de esta línea es comentario: toda ella si toca un bloque; si no,
    // desde su «--». Una sentencia que diga lo mismo no es una declaración.
    const comentario =
      veniaEnBloque || linea.includes("/*") ? linea : linea.includes("--") ? linea.slice(linea.indexOf("--")) : "";
    if (PARECE_DECLARACION.test(comentario)) {
      problemasDeDeclaracion.push(
        `línea ${i + 1}: parece la declaración del mínimo y no lo es — «${linea.trim()}» ` +
          `(la que se lee es ${FORMA}, sola en su línea)`,
      );
    }
    return;
  }
  const minimo = MINIMO_DE_PASA.exec(m[1]);
  if (!minimo) {
    problemasDeDeclaracion.push(
      `línea ${i + 1}: declaración para el juez que no se entiende — «${linea.trim()}» (la que se lee es ${FORMA})`,
    );
  } else if (Number(minimo[1]) < 1) {
    problemasDeDeclaracion.push(`línea ${i + 1}: un mínimo de ${minimo[1]} PASA no protege nada`);
  } else if (minimo[2] !== undefined && Number(minimo[2]) < 1) {
    problemasDeDeclaracion.push(`línea ${i + 1}: un mínimo de ${minimo[2]} casos no protege nada`);
  } else if (minimo[2] !== undefined && Number(minimo[1]) < Number(minimo[2])) {
    problemasDeDeclaracion.push(
      `línea ${i + 1}: declara menos PASA (${minimo[1]}) que casos (${minimo[2]}), y cada caso da al menos una fila`,
    );
  } else if (minimo[2] !== undefined && Number(minimo[1]) === Number(minimo[2])) {
    // Una suite de un veredicto por caso no se pasa a la segunda forma: con
    // ella un identificador puede repetirse, y eso la debilita sin decirlo.
    problemasDeDeclaracion.push(
      `línea ${i + 1}: con tantos PASA como casos (${minimo[1]}), la forma es «-- juez: al menos ${minimo[1]} PASA», ` +
        `que además exige que cada caso salga una sola vez`,
    );
  } else if (primeraSentencia !== -1 && i > primeraSentencia) {
    problemasDeDeclaracion.push(
      `línea ${i + 1}: la declaración del mínimo va en la cabecera, antes de la primera sentencia ` +
        `(línea ${primeraSentencia + 1}): más abajo, una suite cortada la perdería`,
    );
  } else {
    minimos.push(Number(minimo[1]));
    casosDeCadaMinimo.push(minimo[2] === undefined ? null : Number(minimo[2]));
  }
});
if (minimos.length > 1) {
  problemasDeDeclaracion.push(`declara su mínimo ${minimos.length} veces (${minimos.join(", ")}): tiene que ser una`);
}
/**
 * `null` = la suite no declara nada. Si declaró algo y lo declaró mal,
 * `declara` sigue siendo cierto: el problema es la errata, y se dice ésa.
 */
const minimoDeclarado = minimos.length === 1 ? minimos[0] : null;
/** El «en M casos» de la segunda forma; `null` en la primera (cada caso, una fila). */
const casosDeclarados = minimos.length === 1 ? casosDeCadaMinimo[0] : null;
const declara = minimos.length > 0 || problemasDeDeclaracion.length > 0;
/**
 * Toda suite declara su mínimo (#361). Hasta el 14-10-2026 lo hacían 2 de 33, y
 * en las otras 31 un bloque que dejaba de emitir veredictos no lo notaba nadie
 * —entre ellas `cross-tenant.sql`, condición de merge—. Sin la línea la suite se
 * juzga igual, y además es roja por no llevarla.
 */
if (!declara) {
  problemasDeDeclaracion.push(
    `no declara su mínimo: sin ${FORMA} en la cabecera, una suite que pierde casos se lee igual que una entera`,
  );
}

// ── Lo que el ARCHIVO escribe sin pasar por la base (#363) ───────────────────
/**
 * El cauce de veredictos (abajo) lee la SALIDA: una fila entre un separador y un
 * pie es un veredicto. Pero psql escribe en la salida cosas que la base no
 * devolvió, y una tabla entera —cabecera, separador, « PASA C-3» y «(1 row)»— se
 * escribe con cuatro `\echo`. Medido el 14-10-2026 con psql 18.6 sobre una suite
 * de tres casos que sólo comprobaba dos, con el juez de entonces y con el del PR
 * #362 (C23 y C24 del CONTRA de #361):
 *
 *   · C23: la fila falsa sale de `\echo ' ':v'  C-3 (tres)'`, con la variable
 *     armada por partes (`\set p PA` y `\set v :p SA`): ningún texto del archivo
 *     dice «PASA»;
 *   · C24: la tabla entera sale de `\! printf '… %s%s  C-3 …' PA SA`.
 *
 * Los dos jueces daban «3 PASA, 0 FALLA · mínimo declarado 3», exit 0. Esto no se
 * ve en la salida, que es idéntica a la de una tabla de verdad. Se ve en el
 * ARCHIVO, metaorden a metaorden, leídas como las lee psql: fuera de las cadenas,
 * de los identificadores entre comillas, de los cuerpos `$$` y de los
 * comentarios. Se suma al cauce; no lo sustituye.
 *
 *   · Un eco —`\echo`, `\qecho`, `\warn`— no imprime PASA ni FALLA. Su texto se
 *     calcula como lo imprime psql (comillas, barras, variables), y las variables
 *     de `\set` con TODOS los valores que puedan tener, también armadas por
 *     partes; un `\set` dentro de un `\if` cuenta en las dos ramas.
 *   · Un eco que interpola una variable que no sale de un `\set` de este archivo
 *     —de un `\gset`, de `-v`, de psql mismo (`:LAST_ERROR_MESSAGE`)— es un
 *     problema: el juez no sabe qué imprime. Uno con `-n` también: se pega a lo
 *     que sale después, y «PA» y «SA» en dos ecos son «PASA».
 *   · Ninguna otra metaorden lleva PASA ni FALLA en lo que imprime: con
 *     `\pset null 'PASA C-3'`, un NULL de verdad sale como veredicto. (`\set`
 *     no imprime: lo que guarda se juzga donde se usa.)
 *   · Una suite no ejecuta órdenes del sistema —`\!`, comillas invertidas,
 *     `\o |…`, `\g |…`, `\copy … program`—: lo que escriben no pasa por la base y
 *     el juez no lo puede leer, ni entero ni por partes.
 *   · Ni incluye otros archivos —`\i`, `\ir`, `\include`, `\include_relative`—:
 *     el juez sólo lee éste, y los errores de aquél llegan con SUS números de
 *     línea, que aquí se atribuirían a bloques de éste.
 *
 * Ninguna de las 33 suites hace hoy nada de esto (medido el 14-10-2026): no le
 * cuesta un rojo a ninguna.
 *
 * LO QUE ESTO NO CIERRA, y queda dicho: un veredicto que sale de la base sin
 * comprobar nada. `SELECT 'PASA C-3' AS resultado` es una fila de verdad con un
 * texto fijo, y el juez no la distingue de un `CASE WHEN … THEN 'PASA …' ELSE
 * 'FALLA …' END`; ni una cadena SQL armada por partes (`'PA' || 'SA C-3'`). Lo
 * mismo vale para lo que la salida de una consulta de verdad puede llegar a
 * parecer con `\pset`, `\t`, `\a` o `\C` sin PASA en sus argumentos, y para lo
 * que imprimen `\gexec` o las órdenes de descripción (`\d…`). Eso no lo resuelve
 * leer la salida ni las metaórdenes: lo resuelve revisar la suite.
 *
 * Dos casos que midió el CONTRA de #363 caen ahí, y quedan como límites
 * conocidos:
 *
 *   · `\pset null :t`, con `:t` de un `\gset` (`SELECT 'PA' || 'SA C-3' AS t
 *     \gset`): el texto lo arma una consulta, el juez no sabe qué vale `:t` y no
 *     lo marca. Es una asimetría con los ecos, a propósito: un eco con una
 *     variable desconocida es rojo porque imprime; una metaorden que no imprime
 *     por sí misma no lo es, o lo sería todo `\if :x` tras un `\gset`.
 *   · `\copy (SELECT …) TO STDOUT` con el texto armado en SQL (`' PA' || 'SA
 *     C-3'`): escribe sus filas sin marco y puede componer una tabla entera.
 *     Con el texto escrito tal cual, sí es rojo (`\copy` lleva PASA).
 */
const ECOS = new Set(["echo", "qecho", "warn"]);
const INCLUSIONES = new Set(["i", "include", "ir", "include_relative"]);
/** Las que mandan la salida a un archivo… o, con «|», a una orden del sistema. */
const SALIDAS = new Set(["o", "out", "g", "gx", "w", "write"]);
/** Fijan variables cuyo nombre o valor no está escrito en el archivo. */
const VARIABLES_SIN_ESCRIBIR = new Set(["gset", "prompt", "getenv"]);
/** Toman el resto de la línea tal cual, sin partirlo en argumentos. */
const DE_LINEA_ENTERA = new Set(["!", "copy"]);
const PALABRA_DE_VEREDICTO = /(?<![\p{L}\p{N}_])(?:PASA|FALLA)(?![\p{L}\p{N}_])/u;
const LETRA_DE_VARIABLE = "[A-Za-z0-9_\\u0080-\\uffff]";
const REFERENCIA = new RegExp(
  `^:(?:'(${LETRA_DE_VARIABLE}+)'|"(${LETRA_DE_VARIABLE}+)"|\\{\\?(${LETRA_DE_VARIABLE}+)\\}|(${LETRA_DE_VARIABLE}+))`,
);
/**
 * Lo que, sustituido tal cual en el SQL, cambia cómo lee psql lo que sigue: abre
 * o cierra una cadena, un identificador, un cuerpo `$$` o un comentario, empieza
 * una metaorden o encadena otra variable.
 */
const CAMBIA_LA_LECTURA = /['"$\\:]|--|\/\*/;
/** Las variables que fija psql mismo (`\set` sin argumentos las lista): su valor no está en el archivo. */
const DE_PSQL = new Set(
  (
    "AUTOCOMMIT COMP_KEYWORD_CASE DBNAME ECHO ECHO_HIDDEN ENCODING ERROR FETCH_COUNT HIDE_TABLEAM " +
    "HIDE_TOAST_COMPRESSION HISTCONTROL HISTFILE HISTSIZE HOST IGNOREEOF LASTOID LAST_ERROR_MESSAGE " +
    "LAST_ERROR_SQLSTATE ON_ERROR_ROLLBACK ON_ERROR_STOP PIPELINE_COMMAND_COUNT PIPELINE_RESULT_COUNT " +
    "PIPELINE_SYNC_COUNT PORT PROMPT1 PROMPT2 PROMPT3 QUIET ROW_COUNT SERVER_VERSION_NAME SERVER_VERSION_NUM " +
    "SERVICE SHELL_ERROR SHELL_EXIT_CODE SHOW_ALL_RESULTS SHOW_CONTEXT SINGLELINE SINGLESTEP SQLSTATE USER " +
    "VERBOSITY VERSION VERSION_NAME VERSION_NUM WATCH_INTERVAL"
  ).split(" "),
);
const DESCONOCIDO = Symbol("desconocido");
const INDEFINIDA = Symbol("indefinida");
const TOPE_DE_COMBINACIONES = 256;

/**
 * Los argumentos de una metaorden desde `k`, hasta el final de la línea o hasta
 * la barra que empieza la siguiente (`\x \echo …` son dos). Cada argumento es una
 * lista de partes pegadas: texto, una variable o una orden entre comillas
 * invertidas. Medido con psql 18.6: `'…'` se descomilla (`desdeComillas`), `"…"`
 * se imprime CON sus comillas, y `:v`, `:'v'`, `:"v"` y `:{?v}` se interpolan.
 */
function leerArgumentos(linea, k) {
  const args = [];
  for (;;) {
    while (k < linea.length && (linea[k] === " " || linea[k] === "\t")) k++;
    if (k >= linea.length || linea[k] === "\\") return { args, fin: k };
    const partes = [];
    while (k < linea.length && linea[k] !== " " && linea[k] !== "\t" && linea[k] !== "\\") {
      const c = linea[k];
      if (c === "'") {
        let j = k + 1;
        let crudo = "";
        while (j < linea.length && !(linea[j] === "'" && linea[j + 1] !== "'")) {
          const paso = linea[j] === "\\" || linea[j] === "'" ? 2 : 1;
          crudo += linea.slice(j, j + paso);
          j += paso;
        }
        partes.push({ literal: desdeComillas(crudo) });
        k = j + 1;
      } else if (c === "`") {
        const cierre = linea.indexOf("`", k + 1);
        const fin = cierre === -1 ? linea.length : cierre;
        partes.push({ orden: linea.slice(k + 1, fin) });
        k = fin + 1;
      } else if (c === '"') {
        let j = k + 1;
        while (j < linea.length && !(linea[j] === '"' && linea[j + 1] !== '"')) j += linea[j] === '"' ? 2 : 1;
        partes.push({ literal: linea.slice(k, j + 1) });
        k = j + 1;
      } else if (c === ":" && REFERENCIA.test(linea.slice(k))) {
        const v = REFERENCIA.exec(linea.slice(k));
        const forma = v[1] ? "literal" : v[2] ? "identificador" : v[3] ? "definida" : "cruda";
        partes.push({ variable: v[1] ?? v[2] ?? v[3] ?? v[4], forma, crudo: v[0] });
        k += v[0].length;
      } else {
        partes.push({ literal: c });
        k++;
      }
    }
    args.push(partes);
  }
}

/** Las metaórdenes que empiezan en `desde`; devuelve dónde vuelve el SQL (tras `\\`) o el final. */
function leerMetaordenes(linea, desde, numero, metas) {
  let k = desde;
  while (k < linea.length && linea[k] === "\\") {
    const nombre = /^\\([A-Za-z0-9_]+|[^\sA-Za-z0-9_])/.exec(linea.slice(k))?.[1];
    if (!nombre) return linea.length;
    k += 1 + nombre.length;
    if (nombre === "\\") return k;
    if (DE_LINEA_ENTERA.has(nombre)) {
      const crudo = linea.slice(k).trim();
      metas.push({ numero, nombre, args: crudo ? [[{ literal: crudo }]] : [], crudo });
      return linea.length;
    }
    const { args, fin } = leerArgumentos(linea, k);
    metas.push({ numero, nombre, args });
    k = fin;
  }
  return k;
}

/**
 * Los nombres de las metaórdenes de psql 18 (`\?`). La red de seguridad de
 * `metaordenesDelArchivo` los busca también donde este lector cree que psql no
 * ejecuta nada.
 */
const METAORDENES = new Set(
  (
    "a bind bind_named c connect C cd close_prepared conninfo copy copyright crosstabview e edit echo ef " +
    "elif else encoding endif endpipeline errverbose ev f flush flushrequest g gdesc getenv getresults " +
    "gexec gset gx h help H html i if include include_relative ir l list o out p parse password print " +
    "prompt pset q qecho quit r reset restrict s sendpipeline set setenv sf startpipeline sv " +
    "syncpipeline t T timing unrestrict unset w warn watch write x z ! ?"
  ).split(" "),
);
const esMetaorden = (nombre) => METAORDENES.has(nombre) || /^d[A-Za-z]*$/.test(nombre) || /^lo_/.test(nombre);

/**
 * Las metaórdenes del archivo, como las ve psql: una barra en SQL empieza una;
 * dentro de una cadena (`'…'`, `E'…'`), de un identificador (`"…"`), de un
 * cuerpo `$etiqueta$…$etiqueta$` o de un comentario, no. Medido con psql 18.6:
 * `SELECT 'no \echo x'` y `SELECT 1; -- \echo x` no imprimen nada; `SELECT 1;
 * \echo x` sí.
 *
 * Y lo que puede DESINCRONIZAR este lector de psql (CONTRA de #363, hallazgo 1).
 * psql sustituye una variable sin comillas en el SQL por su valor TAL CUAL, y lo
 * lee como SQL: con `\set q ''''`, la línea `SELECT :q'; \echo :v …` es para
 * psql `SELECT '';` seguida de ecos que se ejecutan; para un lector que no
 * conoce el valor de `:q`, la `'` abre una cadena y los ecos no existen. Medido
 * con psql 18.6: una tabla falsa entera, armada con cuatro variables, daba «3
 * PASA · mínimo declarado 3», exit 0. Por eso:
 *
 *   · cada referencia sin comillas en el SQL (`:v`, no `:'v'` ni `:"v"`, que psql
 *     sustituye por un literal equilibrado) se anota aquí con su línea, y
 *     `problemasDelArchivo` la juzga con lo que sabe de la variable;
 *   · y una RED: donde este lector cree estar dentro de una cadena, un
 *     identificador, un cuerpo `$$` o un comentario `/* … *\/`, una barra seguida
 *     del nombre de una metaorden de psql —o al principio de la línea— se lee
 *     también como metaorden (`enCadena`). Si este lector y psql no coinciden en
 *     dónde empieza o acaba una cadena, la metaorden no se pierde: es, como
 *     mucho, un rojo de más. El precio: una cadena que diga `'\i'` o `'\o |x'` es
 *     roja.
 *
 * La red NO entra en los comentarios `--`: los de las suites citan metaórdenes
 * en prosa —«`no rows returned for \gset`», con comillas invertidas— y eso daba
 * rojos falsos (medido en `m01-sustitucion-del-puesto.sql:37`). Sin una variable
 * sin comillas, lo único que hace que psql lea una cadena donde este lector lee
 * un `--` es `standard_conforming_strings` apagado (`'x\'` no cierra): por eso
 * nombrarlo fuera de un comentario es un problema (`problemasDelArchivo`).
 */
function metaordenesDelArchivo(lineas) {
  const metas = [];
  let modo = "sql";
  let etiqueta = "";
  let profundidad = 0;
  lineas.forEach((linea, i) => {
    const numero = i + 1;
    const primera = linea.search(/\S/);
    /** La red se tiende una vez por línea: lo que lee llega hasta el final. */
    let redHecha = false;
    const red = (desde, hasta) => {
      for (let p = linea.indexOf("\\", desde); !redHecha && p !== -1 && p < hasta; p = linea.indexOf("\\", p + 1)) {
        const nombre = /^\\([A-Za-z0-9_]+|[^\sA-Za-z0-9_])/.exec(linea.slice(p))?.[1];
        if (!nombre || (p !== primera && !esMetaorden(nombre))) continue;
        const vistas = [];
        leerMetaordenes(linea, p, numero, vistas);
        for (const meta of vistas) metas.push({ ...meta, enCadena: true });
        redHecha = true;
      }
    };
    let k = 0;
    while (k < linea.length) {
      const c = linea[k];
      const sig = linea[k + 1];
      if (modo === "cadena" || modo === "cadenaE") {
        if (c === "\\") red(k, k + 1);
        if (modo === "cadenaE" && c === "\\") k += 2;
        else if (c === "'" && sig === "'") k += 2;
        else {
          if (c === "'") modo = "sql";
          k++;
        }
      } else if (modo === "identificador") {
        if (c === "\\") red(k, k + 1);
        if (c === '"' && sig === '"') k += 2;
        else {
          if (c === '"') modo = "sql";
          k++;
        }
      } else if (modo === "dolar") {
        const cierre = linea.indexOf(etiqueta, k);
        red(k, cierre === -1 ? linea.length : cierre);
        if (cierre === -1) k = linea.length;
        else {
          modo = "sql";
          k = cierre + etiqueta.length;
        }
      } else if (modo === "bloque") {
        if (c === "\\") red(k, k + 1);
        if (c === "/" && sig === "*") {
          profundidad++;
          k += 2;
        } else if (c === "*" && sig === "/") {
          if (--profundidad === 0) modo = "sql";
          k += 2;
        } else k++;
      } else if (c === "-" && sig === "-") {
        break; // la red no entra en un comentario de línea: ver arriba
      } else if (c === "/" && sig === "*") {
        modo = "bloque";
        profundidad = 1;
        k += 2;
      } else if (c === "'") {
        modo = /(?:^|[^A-Za-z0-9_$\u0080-￿])[eE]$/.test(linea.slice(0, k)) ? "cadenaE" : "cadena";
        k++;
      } else if (c === '"') {
        modo = "identificador";
        k++;
      } else if (c === "$") {
        const dolar = /^\$(?:[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*)?\$/.exec(linea.slice(k));
        const pegado = k > 0 && /[A-Za-z0-9_$\u0080-￿]/.test(linea[k - 1]);
        if (dolar && !pegado) {
          modo = "dolar";
          etiqueta = dolar[0];
          k += dolar[0].length;
        } else k++;
      } else if (c === ":" && sig === ":") {
        k += 2; // una conversión de tipo, `x::text`: psql no interpola ahí
      } else if (c === ":" && REFERENCIA.test(linea.slice(k))) {
        const v = REFERENCIA.exec(linea.slice(k));
        // `:'v'`, `:"v"` y `:{?v}` son literales equilibrados; `:v` va tal cual.
        if (v[4] !== undefined) metas.push({ numero, nombre: ":", args: [], variable: v[4], crudo: v[0] });
        k += v[0].length;
      } else if (c === "\\") {
        k = leerMetaordenes(linea, k, numero, metas);
      } else k++;
    }
  });
  return metas;
}

/** Lo que un archivo escribe en la salida sin pasar por la base (ver arriba). */
function problemasDelArchivo(lineas) {
  const problemas = [];
  /** Lo encontró la red (ver `metaordenesDelArchivo`): se dice, para que se entienda el rojo. */
  let enLaRed = false;
  const dice = (numero, que) =>
    problemas.push(
      `línea ${numero}: ${que}` +
        (enLaRed ? " (dentro de lo que el juez lee como cadena o comentario: si psql no lo lee así, lo ejecuta)" : "") +
        ` — «${lineas[numero - 1].trim()}»`,
    );
  /** Nombre → los valores que puede tener (texto o INDEFINIDA), o DESCONOCIDO. */
  const variables = new Map();
  /** Tras un `\gset`, un `\prompt` o un `\getenv`, cualquier variable puede valer cualquier cosa. */
  let inciertas = false;

  const valoresDeParte = (parte) => {
    if ("literal" in parte) return [parte.literal];
    if ("orden" in parte) return DESCONOCIDO;
    const valores = inciertas ? DESCONOCIDO : (variables.get(parte.variable) ?? DESCONOCIDO);
    if (valores === DESCONOCIDO) return DESCONOCIDO;
    return [...valores].map((v) => {
      if (parte.forma === "definida") return v === INDEFINIDA ? "FALSE" : "TRUE";
      if (v === INDEFINIDA) return parte.crudo; // psql deja la referencia tal cual
      if (parte.forma === "literal") return `'${v}'`;
      if (parte.forma === "identificador") return `"${v}"`;
      return v;
    });
  };
  /** Todos los textos que pueden salir de unas partes pegadas, o DESCONOCIDO. */
  const textos = (partes) => {
    let combinados = [""];
    for (const parte of partes) {
      const valores = valoresDeParte(parte);
      if (valores === DESCONOCIDO) return DESCONOCIDO;
      combinados = [...new Set(combinados.flatMap((a) => valores.map((b) => a + b)))];
      if (combinados.length > TOPE_DE_COMBINACIONES) return DESCONOCIDO;
    }
    return combinados;
  };
  // Con `standard_conforming_strings` apagado, psql lee las barras de una cadena
  // como escapes y este lector no: dejarían de coincidir en dónde acaba una
  // cadena, y lo que siga a un `--` podría ejecutarse sin que el juez lo viera.
  lineas.forEach((linea, i) => {
    if (/standard_conforming_strings/i.test(linea) && !/^\s*--/.test(linea)) {
      dice(
        i + 1,
        "la suite toca standard_conforming_strings: el juez lee las cadenas como psql con ese ajuste encendido, " +
          "y con él apagado dejarían de coincidir",
      );
    }
  });

  /** Los argumentos separados por un espacio, que es como los imprime un eco. */
  const conEspacios = (args) => args.flatMap((a, j) => (j ? [{ literal: " " }, ...a] : a));

  for (const { numero, nombre, args, crudo, variable, enCadena } of metaordenesDelArchivo(lineas)) {
    enLaRed = Boolean(enCadena);
    // Una variable sin comillas en el SQL (hallazgo 1 del CONTRA de #363): si su
    // valor puede cambiar cómo lee psql lo que sigue, o no se sabe cuál es, el
    // juez ya no puede asegurar que ve las mismas metaórdenes que psql.
    if (nombre === ":") {
      let valores = variables.get(variable);
      if (inciertas || (valores === undefined && DE_PSQL.has(variable))) valores = DESCONOCIDO;
      if (valores === undefined) continue; // sin definir: psql deja `:v` tal cual
      const cambia = valores === DESCONOCIDO || [...valores].some((v) => v !== INDEFINIDA && CAMBIA_LA_LECTURA.test(v));
      if (cambia) {
        dice(
          numero,
          `la variable :${variable} va sin comillas en el SQL y ` +
            (valores === DESCONOCIDO
              ? "el juez no sabe qué vale"
              : "su valor lleva una comilla, un $, un comentario, una barra o dos puntos") +
            `: psql la lee como SQL, y lo que sigue puede no ser lo que lee el juez (con :'${variable}' o :"${variable}" no pasa)`,
        );
      }
      continue;
    }
    const partes = args.flat();
    if (nombre === "!" || partes.some((p) => "orden" in p)) {
      dice(numero, "la suite ejecuta una orden del sistema: lo que escribe no pasa por la base y el juez no lo puede leer");
      continue;
    }
    if (nombre === "copy" && /\bprogram\b/i.test(crudo)) {
      dice(numero, "la suite ejecuta una orden del sistema (\\copy … program): lo que escribe no pasa por la base");
      continue;
    }
    if (SALIDAS.has(nombre) && args.length > 0) {
      const destino = textos(args[0]);
      if (destino === DESCONOCIDO || destino.some((t) => t.startsWith("|"))) {
        dice(
          numero,
          "la suite manda su salida a una orden del sistema (o el juez no sabe adónde): lo que vuelve no pasa por la base",
        );
        continue;
      }
    }
    if (INCLUSIONES.has(nombre)) {
      dice(
        numero,
        "la suite incluye otro archivo: el juez sólo lee éste, y los errores de aquél llegan con sus propios números de línea",
      );
      continue;
    }
    if (VARIABLES_SIN_ESCRIBIR.has(nombre)) {
      inciertas = true;
      continue;
    }
    if (nombre === "set" || nombre === "unset") {
      const destino = args.length > 0 ? textos(args[0]) : [];
      if (destino === DESCONOCIDO || destino.length !== 1) {
        if (args.length > 0) inciertas = true; // `\set :n …`: no se sabe qué variable cambia
        continue;
      }
      const [variable] = destino;
      const valor = nombre === "unset" ? [INDEFINIDA] : textos(args.slice(1).flat());
      const antes = variables.get(variable);
      // Unión con lo de antes, no reemplazo: así un `\set` dentro de un `\if`
      // vale en las dos ramas. Un rojo de más es posible; un eco sin ver, no.
      const todos = valor === DESCONOCIDO || antes === DESCONOCIDO ? DESCONOCIDO : new Set([...(antes ?? []), ...valor]);
      variables.set(variable, todos !== DESCONOCIDO && todos.size > TOPE_DE_COMBINACIONES ? DESCONOCIDO : todos);
      continue;
    }
    if (ECOS.has(nombre)) {
      const primero = args.length > 0 ? textos(args[0]) : [];
      const sinSalto = primero !== DESCONOCIDO && primero.includes("-n");
      if (sinSalto) {
        dice(numero, "un eco sin salto de línea (-n): se pega a lo que sale después, y el juez no sabe qué línea forma");
      }
      const imprime = textos(conEspacios(sinSalto ? args.slice(1) : args));
      if (imprime === DESCONOCIDO) {
        dice(numero, "un eco que el juez no puede leer: interpola una variable que no sale de un \\set de este archivo");
      } else if (imprime.some((t) => PALABRA_DE_VEREDICTO.test(t))) {
        dice(
          numero,
          "un eco no es un veredicto: imprime PASA o FALLA sin que la base compruebe nada " +
            "(un veredicto es una fila: SELECT … AS resultado)",
        );
      }
      continue;
    }
    // Cualquier otra metaorden: lo que se le pasa no lleva un veredicto.
    const llevaVeredicto = (a) => {
      const t = textos(a);
      return t !== DESCONOCIDO && t.some((x) => PALABRA_DE_VEREDICTO.test(x));
    };
    if (args.some(llevaVeredicto)) {
      dice(numero, `\\${nombre} lleva PASA o FALLA en lo que imprime: un veredicto es una fila, no un argumento de psql`);
    }
  }
  return problemas;
}
const problemasDeMetaordenes = problemasDelArchivo(lineasSql);

// ── Las señales salen de la SALIDA ───────────────────────────────────────────
let texto = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (t) => (texto += t));
process.stdin.on("end", () => {
  let veredictosBien = 0;
  const veredictosMal = [];
  let enCurso = null; // sólo para señales de stdout
  const erroresSueltos = [];
  /** Número de línea → el primer mensaje del corte. */
  const cortes = new Map();
  const erroresDePsql = [];
  // Todas las líneas con ERROR, para poder decir DÓNDE cayeron cuando un bloque
  // sale marcado. Sin esto, «no fue rechazado por el motor» no se distingue de
  // «lo rechazó y yo lo atribuí a otro bloque», y esa confusión ya costó dos
  // defectos inventados en M06.
  const vistos = [];
  // Sólo si la suite declara su mínimo: cada CASO —el identificador que sigue a
  // PASA o a FALLA— y cada FILA —el veredicto entero—, y cuántas veces salió.
  // Sin declaración no se mira: la suite ya es roja por no decir cuántos tiene.
  const casos = new Map();
  const filasVistas = new Map();
  const cuenta = (veredicto) => {
    if (!declara) return;
    casos.set(veredicto.caso, (casos.get(veredicto.caso) ?? 0) + 1);
    filasVistas.set(veredicto.fila, (filasVistas.get(veredicto.fila) ?? 0) + 1);
  };
  /** FALLA fuera del cauce de veredictos: no es un caso, pero sigue siendo rojo. */
  const fallasFueraDelCauce = [];
  /** PASA fuera del cauce: no cuenta; se dice cuántos hubo. */
  let pasaFueraDelCauce = 0;

  // En el modo de una sola entrada lo que psql escribió por stderr llega
  // mezclado: lo que empieza por `psql:` (o es un FATAL suelto) es suyo, y se
  // lee como mensaje, nunca como resultado. Con el archivo aparte, los mensajes
  // se leen de él: sin entrelazado no hay prefijo `psql:…` que se pueda partir
  // por la mitad.
  const deSalida = [];
  const deErrores = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (!rutaErrores && (MENSAJE_PSQL.test(linea) || /^(?:FATAL|PANIC):/.test(linea))) deErrores.push(linea);
    else deSalida.push(linea);
  }
  if (rutaErrores) deErrores.push(...readFileSync(rutaErrores, "utf8").split(/\r?\n/));

  const filas = filasDeResultado(deSalida);
  deSalida.forEach((linea, i) => {
    if (filas.has(i)) {
      const veredicto = veredictoDeFila(linea);
      if (veredicto?.tipo === "FALLA") {
        veredictosMal.push(linea.trim());
        cuenta(veredicto);
      } else if (veredicto?.tipo === "PASA") {
        veredictosBien += 1;
        cuenta(veredicto);
      }
      return;
    }
    const rotulo = ROTULO_SALIDA.exec(linea);
    if (rotulo) {
      // El rótulo dice que el bloque CORRIÓ. Se casa con el primero de ese
      // título que no haya salido todavía: dos bloques con el mismo título son
      // dos bloques, y antes el segundo no se encontraba nunca.
      const siguiente = bloques.find((b) => !b.visto && b.titulo === rotulo[1]);
      if (siguiente) siguiente.visto = true;
      enCurso = siguiente ?? bloques.findLast((b) => b.titulo === rotulo[1]) ?? null;
      return;
    }
    if (VEREDICTO_MAL.test(linea)) fallasFueraDelCauce.push(linea.trim());
    else if (VEREDICTO_BIEN.test(linea)) pasaFueraDelCauce += 1;
    if (enCurso && CERO_FILAS.test(linea.trim())) enCurso.ceroFilas = true;
  });

  // Tras un mensaje del motor con prefijo, lo que sigue sin prefijo es suyo
  // —DETAIL, HINT, CONTEXT…— y no se lee como corte (H-9; ver
  // CORTE_TRAS_PREFIJO, arriba). Ninguna otra señal se lee en esas líneas: el
  // ERROR, el aviso y el error de psql exigen el prefijo.
  let continuacion = false;
  for (const linea of deErrores) {
    const mensaje = MENSAJE_PSQL.exec(linea);
    if (!mensaje && continuacion) continue;
    continuacion = Boolean(mensaje && MENSAJE_DEL_MOTOR.test(mensaje[2]));
    anota(linea);
    if (mensaje && AVISO.test(mensaje[2])) {
      if (VEREDICTO_MAL.test(mensaje[2])) fallasFueraDelCauce.push(linea.trim());
      else if (VEREDICTO_BIEN.test(mensaje[2])) pasaFueraDelCauce += 1;
    }
  }

  function anota(linea) {
    const error = ERROR_MOTOR.exec(linea);
    if (!error) return anotaCorte(linea);
    vistos.push(Number(error[1]));
    const bloque = paraLinea(Number(error[1]));
    // Un ERROR que dice «FALLA …» es la suite avisando con RAISE EXCEPTION, no
    // el motor rechazando: dentro de un bloque «DEBE FALLAR» se habría contado
    // como el rechazo que el bloque esperaba. (Fuera de todo bloque ya es rojo.)
    if (bloque && VEREDICTO_MAL.test(error[2])) fallasFueraDelCauce.push(linea.trim());
    if (!bloque) {
      erroresSueltos.push(`línea ${error[1]}: ${error[2]}`);
    } else if (ARRASTRE.some((r) => r.test(error[2]))) {
      bloque.arrastre.push(error[2]);
    } else {
      bloque.errores.push(error[2]);
    }
  }

  /**
   * Un corte, o un error del propio psql (ver CORTE_TRAS_PREFIJO y ERROR_DE_PSQL, arriba).
   * Un corte deja varias líneas con el mismo número —FATAL, «server closed…»,
   * «connection … lost»—: es UN problema, y se nombra por la primera.
   */
  function anotaCorte(linea) {
    const mensaje = MENSAJE_PSQL.exec(linea);
    const texto = (mensaje ? mensaje[2] : linea).trim();
    const donde = mensaje ? mensaje[1] : "?";
    // Sin prefijo, sólo un FATAL o un PANIC al principio de la línea (H-9).
    if (mensaje ? CORTE_TRAS_PREFIJO.test(texto) : CORTE_SIN_PREFIJO.test(linea)) {
      if (!cortes.has(donde)) cortes.set(donde, texto);
      return;
    }
    const propio = mensaje && ERROR_DE_PSQL.exec(texto);
    if (propio) erroresDePsql.push(`línea ${donde}: ${propio[1]}`);
  }

  const problemas = [
    ...problemasDeDeclaracion,
    ...problemasDeMetaordenes,
    ...[...cortes].map(
      ([donde, texto]) =>
        `la sesión de psql se cortó${donde === "?" ? "" : ` en la línea ${donde}`} — ${texto}: ` +
        `lo que venía después no corrió, y sus veredictos no salieron`,
    ),
    ...erroresDePsql.map((e) => `psql no ejecutó la ${e}`),
    ...erroresSueltos.map((e) => `error fuera de todo bloque — ${e}`),
    ...fallasFueraDelCauce.map((l) => `una FALLA fuera del cauce de veredictos (un \\echo, un aviso o un ERROR) — ${l}`),
  ];
  /** Lo que no contó, dicho: un PASA que se ve y no se suma tiene que poder explicarse. */
  const fuera = pasaFueraDelCauce
    ? ` · ${pasaFueraDelCauce} PASA fuera del cauce de veredictos (no cuentan)`
    : "";

  // ── Los veredictos ────────────────────────────────────────────────────────
  problemas.push(...veredictosMal);
  // Un caso que sale dos veces no son dos casos (H-3): con mínimo declarado,
  // repetirse es un problema por sí solo, llegue o no la suite al mínimo. En la
  // segunda forma («en M casos») un caso da varias filas por diseño, y lo que no
  // puede repetirse es la FILA: la misma, idéntica, dos veces.
  if (casosDeclarados === null) {
    for (const [caso, veces] of casos) {
      if (veces > 1) {
        problemas.push(
          `el veredicto de «${caso}» salió ${veces} veces: cada caso se juzga una vez, y repetido no completa el mínimo`,
        );
      }
    }
  } else {
    for (const [fila, veces] of filasVistas) {
      if (veces > 1) {
        problemas.push(
          `la fila «${fila}» salió ${veces} veces: cada fila se juzga una vez, y repetida no completa el mínimo`,
        );
      }
    }
  }

  // ── Los bloques: TODOS los rotulados, imprima la suite veredictos o no ────
  //
  // Hasta el 14-10-2026 una suite que imprimía un solo veredicto dejaba de
  // juzgarse por bloques: `archivos-append-only.sql` y `cobertura-territorial.sql`
  // mezclan los dos, y sus bloques «DEBE FALLAR» —cinco y cuatro— no los miraba
  // nadie; un ERROR dentro de un bloque «DEBE PASAR» tampoco. Ahora se juzgan
  // los bloques y los veredictos, cada uno por lo suyo (#361, criterio 5).
  const rotulados = bloques.filter((b) => b.expectativa);
  const ciegos = bloques.filter((b) => !b.expectativa);
  let bien = 0;
  for (const bloque of rotulados) {
    if (!bloque.visto) continue; // va entre los que no salieron, abajo
    const enSilencio = /EN\s+SILENCIO/i.test(bloque.expectativa);
    const debeFallar = /DEBE\s+FALLAR/i.test(bloque.expectativa) && !enSilencio;

    if (enSilencio) {
      if (bloque.errores.length > 0) {
        problemas.push(`«${bloque.titulo}» debía fallar en silencio y el motor dio: ${bloque.errores[0]}`);
      } else if (!bloque.ceroFilas) {
        problemas.push(`«${bloque.titulo}» no afectó a cero filas: el silencio no era silencio`);
      } else bien += 1;
      continue;
    }

    if (debeFallar && bloque.errores.length === 0) {
      problemas.push(
        `«${bloque.titulo}» (líneas ${bloque.desde}-${bloque.hasta === Infinity ? "fin" : bloque.hasta}) ` +
          `no fue rechazado por el motor` +
          (bloque.arrastre.length ? " (sólo arrastre de un bloque anterior)" : "") +
          (vistos.length ? ` — hubo ERROR en las líneas ${vistos.join(", ")}` : " — ningún ERROR en toda la salida"),
      );
    } else if (!debeFallar && bloque.errores.length > 0) {
      problemas.push(`«${bloque.titulo}» debía pasar y dio: ${bloque.errores[0]}`);
    } else if (bloque.arrastre.length > 0) {
      problemas.push(
        `«${bloque.titulo}» arrastra una transacción abortada: no llegó a ejecutar lo suyo`,
      );
    } else bien += 1;
  }

  // Un bloque sin expectativa legible no se juzga por lo que imprime: su
  // resultado esperado está en prosa. Pero un ARRASTRE dentro de él sí dice algo
  // que no necesita expectativa: el bloque no llegó a ejecutar lo suyo (#363).
  // Medido en `m10-ambito-y-firma.sql`: el (l) abortaba la transacción, su
  // SELECT y el UPDATE entero del (m) sólo daban «current transaction is
  // aborted», y la suite decía «10 de 10 bloques» en verde. El (m), «otra
  // organización no escribe la medición ajena», no había medido nada nunca.
  //
  // Y un ERROR del motor, tampoco (H-3 de #361): había diez dentro de bloques
  // sin expectativa —dos en m07, cuatro en m10, cuatro en m13-preevaluacion—, y
  // ninguno se juzgaba, ni a favor ni en contra. Si el rechazo es lo que se
  // prueba, el bloque lo dice («DEBE FALLAR»); si no, es un fallo que nadie veía.
  for (const bloque of ciegos) {
    if (!bloque.visto) continue; // va entre los que no salieron, abajo
    if (bloque.errores.length > 0) {
      problemas.push(
        `«${bloque.titulo}» (sin expectativa legible) dio un ERROR del motor: ${bloque.errores[0]} — ` +
          `si el rechazo es lo que se prueba, el bloque lo dice («DEBE FALLAR»); si no, es un fallo`,
      );
    }
    if (bloque.arrastre.length > 0) {
      problemas.push(
        `«${bloque.titulo}» (sin expectativa legible) arrastra una transacción abortada en ` +
          `${bloque.arrastre.length} sentencia(s): no llegó a ejecutar lo suyo`,
      );
    }
  }

  // Un bloque cuyo rótulo no salió no corrió (#361). Antes, un bloque «DEBE
  // PASAR» que no llegó a ejecutarse se daba por bueno —no tenía ERROR—, y
  // `m12-el-gasto-no-se-edita.sql` cortada antes del (10) daba «10 de 10».
  const noSalieron = bloques.filter((b) => !b.visto);
  if (noSalieron.length > 0) {
    problemas.push(
      `${noSalieron.length} de ${bloques.length} bloque(s) no salieron en la salida, desde ` +
        `«${noSalieron[0].titulo}» (línea ${noSalieron[0].desde}): la suite no llegó hasta ahí`,
    );
  }

  // ── El mínimo ─────────────────────────────────────────────────────────────
  // Contra el mínimo se comparan los casos DISTINTOS, salieran PASA o FALLA:
  // un caso que salió FALLA no «falta», ya está entre los problemas. Lo que
  // este control añade es el caso que no salió de ninguna de las dos formas.
  // (Con menos PASA que el mínimo y todos los casos presentes hay por fuerza
  // alguna FALLA: rojo igual.) Un bloque rotulado que salió es un caso más: en
  // una suite de bloques, lo único que hay que contar (#361).
  // En la segunda forma, el PASA de N se cuenta por FILAS distintas y el M, por
  // casos distintos: perder una fila de un caso, o un caso entero, es rojo.
  const hayVeredictos = veredictosBien > 0 || veredictosMal.length > 0;
  const bloquesQueSalieron = rotulados.filter((b) => b.visto).length;
  const veredictosDistintos = casosDeclarados === null ? casos.size : filasVistas.size;
  const distintos = veredictosDistintos + bloquesQueSalieron;
  const queSalio =
    rotulados.length === 0
      ? casosDeclarados === null
        ? "veredicto(s) distintos"
        : "fila(s) de veredicto distintas"
      : `caso(s) distintos —${veredictosDistintos} veredicto(s) y ${bloquesQueSalieron} bloque(s)—`;
  const casosQueSalieron = casos.size + bloquesQueSalieron;
  const faltaMinimo = minimoDeclarado !== null && distintos < minimoDeclarado;
  const faltanCasos = casosDeclarados !== null && casosQueSalieron < casosDeclarados;
  if (faltaMinimo) {
    problemas.push(
      `declara al menos ${minimoDeclarado} PASA${casosDeclarados !== null ? ` en ${casosDeclarados} casos` : ""} ` +
        `y sólo salieron ${distintos} ${queSalio}` +
        `: faltan ${minimoDeclarado - distintos} — la suite no corrió entera o perdió casos`,
    );
  }
  if (faltanCasos) {
    problemas.push(
      `declara ${casosDeclarados} casos y sólo salieron ${casosQueSalieron} identificador(es) distintos: ` +
        `faltan ${casosDeclarados - casosQueSalieron} — la suite perdió casos enteros`,
    );
  }
  if (faltaMinimo || faltanCasos) {
    // ya dicho
  } else if (!hayVeredictos && rotulados.length === 0) {
    problemas.push(
      bloques.length === 0
        ? "no imprimió ni un veredicto"
        : "no imprimió ni un veredicto ni un bloque rotulado: no se puede juzgar",
    );
  } else if (hayVeredictos && veredictosBien === 0) {
    problemas.push("imprimió veredictos y ninguno fue PASA");
  }

  // Los bloques que este juez no sabe juzgar se CUENTAN. Callarlos es como
  // pasaron desapercibidos 44 de 114 durante todo un dia: la cifra «8 de 8» se
  // lee como «la suite entera» y era la mitad.
  const partes = [];
  if (hayVeredictos || bloques.length === 0) partes.push(`${veredictosBien} PASA, ${veredictosMal.length} FALLA`);
  if (bloques.length > 0) {
    partes.push(
      `${bien} de ${rotulados.length} bloques` + (ciegos.length ? ` · ${ciegos.length} sin expectativa legible` : ""),
    );
  }
  if (minimoDeclarado !== null) {
    partes.push(`mínimo declarado ${minimoDeclarado}` + (casosDeclarados !== null ? ` en ${casosDeclarados} casos` : ""));
  }
  informar(problemas, partes.join(" · ") + fuera);
});

function informar(problemas, resumen) {
  if (problemas.length === 0) {
    process.stdout.write(`${nombre}: ${resumen}\n`);
    process.exit(0);
  }
  process.stdout.write(`${nombre}: ${resumen} — ${problemas.length} problema(s)\n`);
  for (const p of problemas) process.stdout.write(`    · ${p}\n`);
  process.exit(1);
}
