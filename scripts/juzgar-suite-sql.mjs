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
 *   · SIN la línea —y sin nada que se le parezca— este juez se comporta
 *     exactamente como antes.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * ─── LO QUE QUEDABA FUERA DE LAS SUITES CON MÍNIMO (#361, 14-10-2026) ──────
 *
 * Medido con PostgreSQL 18 y suites reales cortadas entre dos sentencias:
 * `m09`, `membership-rls` y `la-ficha-exige-region-declarada` daban verde con
 * la mitad de sus casos. Lo que se cerró:
 *
 *   · Las 33 suites declaran su mínimo. Las de bloques, con
 *     `-- juez: al menos N bloques`; las mixtas, las dos líneas.
 *   · Un FATAL o una conexión perdida es rojo siempre (CORTE).
 *   · Un bloque rotulado cuyo rótulo no salió «no llegó a ejecutarse»: antes un
 *     «DEBE PASAR» cortado contaba como bloque que pasó.
 *   · Los bloques se juzgan también en las suites que imprimen veredictos:
 *     antes un solo PASA dejaba sin mirar sus «DEBE FALLAR».
 *   · Sólo una fila de resultado es un veredicto: ni un `\echo` (ECO) ni un
 *     mensaje del servidor (CANAL_DE_MENSAJES).
 *   · Decide el primer PASA o FALLA de la línea: «PASA x (sin FALLA)» es PASA.
 *
 * El precio de H-4 se mantiene (decisión del concilio, 14-10): un comentario en
 * prosa que diga «al menos N PASA» se toma por una declaración mal escrita.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Uso:  psql … -f - < db/tests/m12-….sql 2>&1 | node scripts/juzgar-suite-sql.mjs db/tests/m12-….sql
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
/**
 * Un veredicto explícito: «PASA VT-…» o «FALLA VT-…». No casa con «DEBE
 * FALLAR:». Decide el que aparece PRIMERO en la línea (#361, punto 5): con dos
 * expresiones separadas y FALLA mirada antes, «PASA X (no hay FALLA de nadie)»
 * se leía como FALLA —un falso rojo—. El caso es el identificador que sigue.
 */
const VEREDICTO = /(?:^|[\s|])(PASA|FALLA)\s+(\S+)/;
/**
 * Lo que psql escribe por su cuenta o lo que el servidor manda por el canal de
 * mensajes: nunca es una fila de resultado y nunca es un veredicto (#361, punto
 * 4). En la puerta va a stderr y no llega aquí; en el modo de una sola entrada
 * sí llegaba, y un `RAISE NOTICE 'PASA x'` contaba.
 */
const CANAL_DE_MENSAJES =
  /^(?:psql:[^:]*:\d+:\s*)?(?:ERROR|FATAL|PANIC|WARNING|NOTICE|INFO|LOG|DEBUG\d?|DETAIL|HINT|CONTEXT|STATEMENT|LINE \d+)\s*:/;
/**
 * La suite no terminó (#361, punto 1). Un FATAL o una conexión perdida a media
 * suite dejan sin salir los veredictos que faltaban, y sin mínimo declarado eso
 * se leía verde. Ahora es rojo siempre, declare o no.
 */
const CORTE = [
  /^(?:psql:[^:]*:\d+:\s*)?(?:FATAL|PANIC)\s*:/,
  // Anclados al prefijo de psql (CONTRA de #361, H-9): sin ancla, un ERROR
  // esperado cuyo texto nombra una conexión —dblink, postgres_fdw, un RAISE—
  // se leía como corte y daba un falso rojo.
  /^psql:[^:]*:\d+:\s*server closed the connection unexpectedly/,
  /^psql:[^:]*:\d+:\s*error: connection to server was lost/,
  /^psql: error: connection to server .*failed/,
  /^psql:[^:]*:\d+:\s*no connection to the server/,
];
const CERO_FILAS = /^(UPDATE|DELETE|INSERT)\s+0(\s+0)?\s*$/;

/**
 * Un ERROR que no es del control que se prueba sino del destrozo que dejó el
 * anterior. Contarlo como «el bloque falló bien» daría por bueno un bloque que
 * ni siquiera llegó a ejecutar su sentencia.
 */
const ARRASTRE = [/current transaction is aborted/i, /savepoint ".*" does not exist/i];

// ── Los bloques salen del ARCHIVO, con sus rangos de línea ───────────────────
const lineasSql = readFileSync(ruta, "utf8").split(/\r?\n/);
const bloques = [];
lineasSql.forEach((linea, i) => {
  const m = ROTULO_SQL.exec(linea);
  if (!m || !m[1]) return;
  const bloque = {
    // Una comilla escapada ('') sale como una sola (CONTRA de #361, H-8): sin
    // esto el título del archivo no casaba con el de la salida y el bloque se
    // daba por «no llegó a ejecutarse».
    titulo: m[1].replace(/''/g, "'"),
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
const MINIMO_DE_PASA = /^al menos (\d+) (PASA|bloques)$/;
const FORMA_PASA = "«-- juez: al menos N PASA»";
const FORMA_BLOQUES = "«-- juez: al menos N bloques»";
/** La forma que se le recuerda a quien escribió mal la línea: la de lo que quiso declarar. */
const forma = (linea) => (/bloques/i.test(linea) ? FORMA_BLOQUES : FORMA_PASA);
/** La primera línea que no es ni un comentario ni un blanco: ahí acaba la cabecera. */
const primeraSentencia = lineasSql.findIndex((linea) => linea.trim() !== "" && !/^\s*--/.test(linea));
const problemasDeDeclaracion = [];
const minimos = [];
/** Las de bloques van aparte: una suite mixta declara las dos (#361, punto 6). */
const minimosDeBloques = [];
/**
 * Lo que PARECE una declaración del mínimo, esté escrita como esté (segundo
 * CONTRA, H-4). La declaración sólo se lee si la línea empieza por «-- juez:».
 * Con una errata en esa clave —«-- juez al menos 3 PASA», «-- jues: …», un
 * comentario de bloque, una viñeta delante— la línea era un comentario más: la
 * suite no declaraba nada, y cortada volvía a dar verde. Así que un comentario
 * que dice «al menos N PASA» y no es LA declaración es un problema: o se
 * escribe bien, o se dice de otra forma.
 */
const PARECE_DECLARACION = /al\s+menos\s+\d+\s+(?:PASA|bloques)/i;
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
          `(la que se lee es ${forma(linea)}, sola en su línea)`,
      );
    }
    return;
  }
  const minimo = MINIMO_DE_PASA.exec(m[1]);
  if (!minimo) {
    problemasDeDeclaracion.push(
      `línea ${i + 1}: declaración para el juez que no se entiende — «${linea.trim()}» (la que se lee es ${forma(linea)})`,
    );
  } else if (Number(minimo[1]) < 1) {
    problemasDeDeclaracion.push(`línea ${i + 1}: un mínimo de ${minimo[1]} ${minimo[2]} no protege nada`);
  } else if (primeraSentencia !== -1 && i > primeraSentencia) {
    problemasDeDeclaracion.push(
      `línea ${i + 1}: la declaración del mínimo va en la cabecera, antes de la primera sentencia ` +
        `(línea ${primeraSentencia + 1}): más abajo, una suite cortada la perdería`,
    );
  } else {
    (minimo[2] === "PASA" ? minimos : minimosDeBloques).push(Number(minimo[1]));
  }
});
for (const [lista, que] of [[minimos, "PASA"], [minimosDeBloques, "bloques"]]) {
  if (lista.length > 1) {
    const de = que === "PASA" ? "" : ` de ${que}`;
    problemasDeDeclaracion.push(`declara su mínimo${de} ${lista.length} veces (${lista.join(", ")}): tiene que ser una`);
  }
}
/**
 * `null` = la suite no declara nada y se juzga como siempre. Si declaró algo y
 * lo declaró mal, `declara` sigue siendo cierto: una suite que QUISO un mínimo
 * no vuelve a juzgarse por bloques porque la línea tenga una errata.
 */
const minimoDeclarado = minimos.length === 1 ? minimos[0] : null;
const minimoDeBloques = minimosDeBloques.length === 1 ? minimosDeBloques[0] : null;
/** Quiso declarar veredictos (bien o mal escrito): se le cuentan los casos. */
const declara = minimos.length > 0 || (problemasDeDeclaracion.length > 0 && minimosDeBloques.length === 0);

/**
 * Lo que la suite escribe con `\echo`, tal cual sale (#361, punto 3). Una línea
 * de la salida idéntica a uno de estos textos la escribió psql, no una consulta:
 * un `\echo 'PASA algo'` no comprueba nada y no puede contar como veredicto.
 */
const ECO = /^\s*\\(?:echo|qecho)\s+(.*?)\s*$/;
/**
 * Un eco que imprime «PASA» o «FALLA» no comprueba nada (CONTRA de #361, H-1).
 * Compararlo con la salida no basta: `\echo PASA :caso`, los espacios dobles,
 * un escape, `\echo -n`, un eco detrás de una sentencia u otro metacomando en
 * la misma línea imprimen algo distinto de lo escrito, y seis así completaban un
 * mínimo de 6 sin comprobar nada. Así que se mira en el ARCHIVO: todo `\echo`,
 * `\qecho` o `\warn`, esté donde esté en la línea, cuyo texto lleve un PASA o
 * una FALLA —o una variable `\set` que los lleve— es un problema. Un veredicto
 * sale de una consulta: `SELECT CASE WHEN … THEN 'PASA …' ELSE 'FALLA …' END`.
 */
const PALABRA_DE_VEREDICTO = /(?:^|[\s'"|(])(?:PASA|FALLA)(?=[\s'"\\:]|$)/;
const ECO_EN_LINEA = /\\(?:echo|qecho|warn)\b(.*)$/;
const SET = /^\s*\\set\s+(\w+)\s+(.*)$/;
const variablesDeVeredicto = new Set(
  lineasSql.map((l) => SET.exec(l)).filter((m) => m && PALABRA_DE_VEREDICTO.test(m[2])).map((m) => m[1]),
);
lineasSql.forEach((linea, i) => {
  if (/^\s*--/.test(linea)) return;
  const m = ECO_EN_LINEA.exec(linea);
  if (!m) return;
  const usaVariable = [...m[1].matchAll(/:'?(\w+)'?/g)].some((v) => variablesDeVeredicto.has(v[1]));
  if (PALABRA_DE_VEREDICTO.test(m[1]) || usaVariable) {
    problemasDeDeclaracion.push(
      `línea ${i + 1}: un eco no es un veredicto — «${linea.trim()}» (un veredicto sale de una consulta: SELECT … AS resultado)`,
    );
  }
});

const ecos = new Set(
  lineasSql
    .map((l) => ECO.exec(l))
    .filter(Boolean)
    .map((m) => m[1].replace(/'((?:[^']|'')*)'/g, (_, t) => t.replace(/''/g, "'")).trim()),
);

// ── Las señales salen de la SALIDA ───────────────────────────────────────────
let texto = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (t) => (texto += t));
process.stdin.on("end", () => {
  let veredictosBien = 0;
  const veredictosMal = [];
  let enCurso = null; // sólo para señales de stdout
  const erroresSueltos = [];
  const cortes = [];
  // Todas las líneas con ERROR, para poder decir DÓNDE cayeron cuando un bloque
  // sale marcado. Sin esto, «no fue rechazado por el motor» no se distingue de
  // «lo rechazó y yo lo atribuí a otro bloque», y esa confusión ya costó dos
  // defectos inventados en M06.
  const vistos = [];
  // Cada CASO —el identificador que sigue a PASA o a FALLA— y cuántas veces
  // salió. Sólo cuenta para el juicio si la suite declara su mínimo de PASA.
  const casos = new Map();

  for (const linea of texto.split(/\r?\n/)) {
    if (CORTE.some((r) => r.test(linea))) cortes.push(linea.trim());
    const rotulo = ROTULO_SALIDA.exec(linea);
    if (rotulo) {
      // El primero con ese título que no se haya visto: dos bloques pueden
      // llamarse igual, y marcar siempre el primero dejaría el otro «sin llegar».
      enCurso = bloques.find((b) => b.titulo === rotulo[1] && !b.visto) ?? null;
      if (enCurso) enCurso.visto = true;
      continue;
    }
    if (CANAL_DE_MENSAJES.test(linea) || /^psql:/.test(linea)) {
      if (!rutaErrores) anota(linea);
      continue;
    }
    const veredicto = ecos.has(linea.trim()) ? null : VEREDICTO.exec(linea);
    if (veredicto) {
      if (veredicto[1] === "PASA") veredictosBien += 1;
      else veredictosMal.push(linea.trim());
      casos.set(veredicto[2], (casos.get(veredicto[2]) ?? 0) + 1);
      continue;
    }
    if (enCurso && CERO_FILAS.test(linea.trim())) enCurso.ceroFilas = true;
  }

  // Con el archivo aparte, los errores se leen de él: sin entrelazado no hay
  // prefijo `psql:…` que se pueda partir por la mitad.
  if (rutaErrores) {
    for (const linea of readFileSync(rutaErrores, "utf8").split(/\r?\n/)) {
      if (CORTE.some((r) => r.test(linea))) cortes.push(linea.trim());
      anota(linea);
    }
  }

  function anota(linea) {
    const error = ERROR_MOTOR.exec(linea);
    if (!error) return;
    vistos.push(Number(error[1]));
    const bloque = paraLinea(Number(error[1]));
    if (!bloque) {
      erroresSueltos.push(`línea ${error[1]}: ${error[2]}`);
    } else if (ARRASTRE.some((r) => r.test(error[2]))) {
      bloque.arrastre.push(error[2]);
    } else {
      bloque.errores.push(error[2]);
    }
  }

  const problemas = [
    ...problemasDeDeclaracion,
    ...[...new Set(cortes)].map((c) => `la suite se cortó: ${c}`),
    ...erroresSueltos.map((e) => `error fuera de todo bloque — ${e}`),
  ];
  const partes = [];

  // ── Los veredictos ─────────────────────────────────────────────────────────
  // Se juzgan si salió alguno o si la suite declaró cuántos tenían que salir:
  // cero veredictos en una suite que declara N son cero de N.
  const deVeredictos = veredictosBien > 0 || veredictosMal.length > 0 || declara;
  if (deVeredictos) {
    problemas.push(...veredictosMal);
    if (declara) {
      // Un caso que sale dos veces no son dos casos (H-3): con mínimo declarado,
      // repetirse es un problema por sí solo, llegue o no la suite al mínimo.
      for (const [caso, veces] of casos) {
        if (veces > 1) {
          problemas.push(
            `el veredicto de «${caso}» salió ${veces} veces: cada caso se juzga una vez, y repetido no completa el mínimo`,
          );
        }
      }
    }
    // Contra el mínimo se comparan los casos DISTINTOS, salieran PASA o FALLA:
    // un caso que salió FALLA no «falta», ya está entre los problemas.
    const distintos = casos.size;
    if (minimoDeclarado !== null && distintos < minimoDeclarado) {
      problemas.push(
        `declara al menos ${minimoDeclarado} PASA y sólo salieron ${distintos} veredicto(s) distintos: ` +
          `faltan ${minimoDeclarado - distintos} — la suite no corrió entera o perdió casos`,
      );
    } else if (veredictosBien === 0) {
      problemas.push(
        veredictosMal.length > 0 ? "imprimió veredictos y ninguno fue PASA" : "no imprimió ni un veredicto",
      );
    }
    partes.push(
      `${veredictosBien} PASA, ${veredictosMal.length} FALLA` +
        (minimoDeclarado !== null ? ` · mínimo declarado ${minimoDeclarado}` : ""),
    );
  }

  // ── Los bloques rotulados ──────────────────────────────────────────────────
  // Se juzgan SIEMPRE, también en una suite que imprime veredictos (#361, punto
  // 6): antes, un solo PASA mandaba la suite entera por el camino de los
  // veredictos y sus bloques «DEBE FALLAR» no los miraba nadie.
  const rotulados = bloques.filter((b) => b.expectativa);
  const ciegos = bloques.filter((b) => !b.expectativa);
  if (rotulados.length > 0 || minimoDeBloques !== null) {
    let bien = 0;
    for (const bloque of rotulados) {
      // Un bloque cuyo rótulo no salió no llegó a ejecutarse: sin esto, un
      // «DEBE PASAR» cortado se leía como un bloque que pasó.
      if (!bloque.visto) {
        problemas.push(`«${bloque.titulo}» no llegó a ejecutarse: su rótulo no está en la salida`);
        continue;
      }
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
        problemas.push(`«${bloque.titulo}» arrastra una transacción abortada: no llegó a ejecutar lo suyo`);
      } else bien += 1;
    }
    if (minimoDeBloques !== null && rotulados.length < minimoDeBloques) {
      problemas.push(
        `declara al menos ${minimoDeBloques} bloques con expectativa y el archivo tiene ${rotulados.length}: ` +
          `faltan ${minimoDeBloques - rotulados.length} — se borró un bloque o perdió su rótulo`,
      );
    }
    // Los bloques que este juez no sabe juzgar se CUENTAN. Callarlos es como
    // pasaron desapercibidos 44 de 114 durante todo un dia.
    partes.push(
      `${bien} de ${rotulados.length} bloques` +
        (minimoDeBloques !== null ? ` · mínimo declarado ${minimoDeBloques} bloques` : "") +
        (ciegos.length ? ` · ${ciegos.length} sin expectativa legible` : ""),
    );
  }

  if (partes.length === 0) {
    return informar(
      [...problemas, "no imprimió ni un veredicto ni un bloque rotulado: no se puede juzgar"],
      "0 bloques",
    );
  }
  informar(problemas, partes.join(" · "));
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
