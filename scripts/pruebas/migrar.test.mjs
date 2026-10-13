/**
 * El runner de migraciones, probado POR LOS DOS LADOS.
 *
 * Con mapas SINTÉTICOS: lo que se mide es el juicio, no el estado del
 * repositorio. Si estas pruebas usaran las 52 migraciones de verdad dirían
 * «verde» para siempre y no habría forma de saber si puede ponerse rojo.
 *
 * Lo que se aplica de verdad se prueba ejecutando contra PostgreSQL, y eso vive
 * en la bitácora de la corrida: aquí sólo está lo que decide SI se aplica.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  problemas,
  pendientes,
  leerSellos,
  selloDeBlob,
  coincideConSello,
  entornoDe,
  leerRetenidas,
  respetaRetenidas,
  problemasDeRetenidas,
  plan,
} from "../migrar.mjs";

/**
 * Tres migraciones, dos ya aplicadas y todo cuadrado.
 *
 * `enDisco` lleva el CONTENIDO, no un sello precalculado: la comprobación admite
 * el archivo crudo y el normalizado a LF, así que necesita los bytes. Los sellos
 * se derivan del contenido con la misma función que usa el guion, que es lo que
 * evita que la prueba y el código tengan dos ideas distintas de qué es un sello.
 */
const contenido = (t) => Buffer.from(t, "utf8");
const A = contenido("-- 0001\n");
const B = contenido("-- 0002\n");
const C = contenido("-- 0003\n");

const DISCO = new Map([
  ["0001_a.sql", A],
  ["0002_b.sql", B],
  ["0003_c.sql", C],
]);
const SELLOS = new Map([
  ["0001_a.sql", selloDeBlob(A)],
  ["0002_b.sql", selloDeBlob(B)],
  ["0003_c.sql", selloDeBlob(C)],
]);
const APLICADAS = new Map([
  ["0001_a.sql", selloDeBlob(A)],
  ["0002_b.sql", selloDeBlob(B)],
]);

test("el lado que pasa: disco, sellos y base de acuerdo", () => {
  assert.deepEqual(problemas({ enDisco: DISCO, sellos: SELLOS, aplicadas: APLICADAS }), []);
});

test("y lo pendiente es exactamente lo que falta, en orden de nombre", () => {
  assert.deepEqual(pendientes({ enDisco: DISCO, aplicadas: APLICADAS }), ["0003_c.sql"]);
});

test("una base al día no tiene nada pendiente", () => {
  assert.deepEqual(pendientes({ enDisco: DISCO, aplicadas: SELLOS }), []);
});

test("una base VACÍA tiene todas pendientes, ordenadas", () => {
  // El primer despliegue. El orden es el contrato: hay pares que comparten
  // número y cuál va primero lo decide la ordenación, no el azar del glob.
  assert.deepEqual(pendientes({ enDisco: DISCO, aplicadas: new Map() }), [
    "0001_a.sql",
    "0002_b.sql",
    "0003_c.sql",
  ]);
});

test("rojo: una migración en disco SIN sello", () => {
  const disco = new Map([...DISCO, ["0004_sin_sellar.sql", contenido("-- nueva")]]);
  const malos = problemas({ enDisco: disco, sellos: SELLOS, aplicadas: APLICADAS });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /0004_sin_sellar\.sql/);
  assert.match(malos[0], /nadie revisó/);
});

test("rojo: el archivo en disco NO es el que se selló", () => {
  // Alguien editó una migración sin volver a sellarla: se aplicaría algo
  // distinto de lo que se revisó, y eso no se ve en ningún diff del despliegue.
  const disco = new Map([...DISCO, ["0003_c.sql", contenido("-- 0003 EDITADA")]]);
  const malos = problemas({ enDisco: disco, sellos: SELLOS, aplicadas: APLICADAS });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /NO es el sellado/);
});

test("rojo: una YA APLICADA cambió después — es la comprobación que no existía", () => {
  /*
   * El caso que motiva el guion entero. La base guarda el sello con el que se
   * aplicó; si el repositorio dice otro, esa base y este código dejaron de contar
   * la misma historia, y aplicar lo que falte encima entierra la divergencia.
   */
  const reescrita = contenido("-- 0001 REESCRITA");
  const sellos = new Map([...SELLOS, ["0001_a.sql", selloDeBlob(reescrita)]]);
  const disco = new Map([...DISCO, ["0001_a.sql", reescrita]]);
  const malos = problemas({ enDisco: disco, sellos, aplicadas: APLICADAS });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /CAMBIÓ después de/);
  assert.match(malos[0], /0001_a\.sql/);
});

test("rojo: la base dice que aplicó una que el repositorio ya no tiene", () => {
  const aplicadas = new Map([...APLICADAS, ["0099_borrada.sql", "zzz9"]]);
  const malos = problemas({ enDisco: DISCO, sellos: SELLOS, aplicadas });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /historias distintas/);
});

test("varios problemas a la vez se dicen TODOS, no sólo el primero", () => {
  // Quien despliega necesita la lista entera para decidir: uno cada vez son
  // tantos viajes como problemas.
  const disco = new Map([
    ...DISCO,
    ["0004_sin_sellar.sql", contenido("-- nueva")],
    ["0003_c.sql", contenido("-- otra cosa")],
  ]);
  const aplicadas = new Map([...APLICADAS, ["0099_borrada.sql", "zzz9"]]);
  assert.equal(problemas({ enDisco: disco, sellos: SELLOS, aplicadas }).length, 3);
});

// ───────────────────────────────────────────── El sello y el fichero de sellos

test("el sello es el identificador que git le daría al contenido", () => {
  /*
   * Los dos valores salen de `git hash-object --stdin` EJECUTADO, no de la
   * memoria: son un oráculo externo. Si esta función dejara de coincidir con git,
   * `SELLOS.txt` y el runner hablarían de cosas distintas y el control de
   * integridad bendeciría contenido equivocado sin que nada fallara.
   */
  assert.equal(selloDeBlob(Buffer.from("")), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391");
  assert.equal(selloDeBlob(Buffer.from("hola\n")), "5c1b14949828006ed75a3e8858957f86a2f7e2eb");
});

test("el mismo archivo con CRLF sigue coincidiendo con su sello", () => {
  /*
   * EL CASO QUE COSTÓ UNA CORRIDA ENTERA. El primer diseño comparaba el sha del
   * disco tal cual y dijo que 48 de 52 migraciones estaban adulteradas: ninguna lo
   * estaba, es que en Windows los archivos salen con CRLF y git sella la versión
   * con LF. CLAUDE.md ya lo advertía --«jamás `sha256sum`»-- y se repitió igual.
   */
  const lf = Buffer.from("linea uno\nlinea dos\n", "utf8");
  const crlf = Buffer.from("linea uno\r\nlinea dos\r\n", "utf8");
  const sello = selloDeBlob(lf);
  assert.equal(coincideConSello(lf, sello), true);
  assert.equal(coincideConSello(crlf, sello), true, "el mismo archivo en Windows");
});

test("pero un contenido DISTINTO no cuela por la puerta de los finales de línea", () => {
  const sello = selloDeBlob(Buffer.from("uno\n", "utf8"));
  assert.equal(coincideConSello(Buffer.from("dos\n", "utf8"), sello), false);
});

test("un byte de diferencia cambia el sello: si no, no serviría de nada", () => {
  assert.notEqual(selloDeBlob(Buffer.from("hola\n")), selloDeBlob(Buffer.from("hola")));
});

test("leerSellos salta comentarios y líneas vacías", () => {
  const mapa = leerSellos("# un comentario\n\n  aaa1  0001_a.sql \nbbb2 0002_b.sql\n");
  assert.deepEqual([...mapa], [["0001_a.sql", "aaa1"], ["0002_b.sql", "bbb2"]]);
});

test("un fichero de sellos vacío no se inventa sellos", () => {
  assert.equal(leerSellos("").size, 0);
  assert.equal(leerSellos("# sólo comentarios\n").size, 0);
});

// ───────────────────────────────────────────── La URL no deja la clave en argv

test("la contraseña sale por el entorno, nunca como argumento", () => {
  const e = entornoDe("postgres://vt_migrator:s3cr3t@10.0.0.5:6543/vt_prod");
  assert.equal(e.PGHOST, "10.0.0.5");
  assert.equal(e.PGPORT, "6543");
  assert.equal(e.PGDATABASE, "vt_prod");
  assert.equal(e.PGUSER, "vt_migrator");
  assert.equal(e.PGPASSWORD, "s3cr3t");
});

test("sin puerto, el de PostgreSQL; y el sslmode viaja si está", () => {
  const e = entornoDe("postgres://u:p@servidor/base?sslmode=require");
  assert.equal(e.PGPORT, "5432");
  assert.equal(e.PGSSLMODE, "require");
});

test("una contraseña con caracteres escapados llega descodificada", () => {
  // `p@ss:word` en una URL viaja como %40 y %3A. Sin descodificar, psql
  // intentaría entrar con la cadena literal y el fallo parecería de credenciales.
  const e = entornoDe("postgres://usuario:p%40ss%3Aword@h/b");
  assert.equal(e.PGPASSWORD, "p@ss:word");
});

test("sin contraseña en la URL no se inventa una vacía", () => {
  // Una PGPASSWORD vacía NO es lo mismo que no ponerla: con ella, psql deja de
  // buscar en ~/.pgpass y en el resto del entorno.
  const e = entornoDe("postgres://usuario@servidor/base");
  assert.equal("PGPASSWORD" in e, false);
});

// ───────────────────────────────────────────── Migraciones retenidas (#327)
//
// El juicio, con mapas sintéticos. Que el guion ENTERO no le mande a la base la
// retenida se prueba aparte, en `migrar-retenidas.test.mjs`.

const RETENIDA_B = { archivo: "0002_b.sql", motivo: "espera la web", libera: "al integrar la web" };

test("leerRetenidas: tres campos separados por « · »; comentarios y líneas vacías se saltan", () => {
  const { retenidas, defectos } = leerRetenidas(
    "# cabecera\n\n0002_b.sql · espera la web · al integrar la web\r\n  0003_c.sql  ·  otro motivo  ·  otra condición  \n",
  );
  assert.deepEqual(defectos, []);
  assert.deepEqual(retenidas, [
    RETENIDA_B,
    { archivo: "0003_c.sql", motivo: "otro motivo", libera: "otra condición" },
  ]);
});

test("leerRetenidas: el tercer campo puede llevar más «·» dentro", () => {
  const { retenidas, defectos } = leerRetenidas("0002_b.sql · motivo · se retira · en el mismo commit\n");
  assert.deepEqual(defectos, []);
  assert.equal(retenidas[0].libera, "se retira · en el mismo commit");
});

test("leerRetenidas: sin motivo o sin qué la libera es un defecto, y dice la línea", () => {
  const { retenidas, defectos } = leerRetenidas("# c\n0002_b.sql\n0003_c.sql · motivo\n0001_a.sql ·  · condición\n");
  assert.deepEqual(retenidas, []);
  assert.equal(defectos.length, 3);
  assert.match(defectos[0], /^línea 2:/);
  assert.match(defectos[1], /^línea 3:/);
  assert.match(defectos[2], /^línea 4:/);
});

test("leerRetenidas: la misma migración dos veces es un defecto", () => {
  const { retenidas, defectos } = leerRetenidas("0002_b.sql · a · b\n0002_b.sql · c · d\n");
  assert.equal(retenidas.length, 1);
  assert.match(defectos[0], /línea 2: 0002_b\.sql está retenida dos veces/);
});

test("un fichero de retenidas vacío, o de sólo comentarios, no retiene nada", () => {
  assert.deepEqual(leerRetenidas(""), { retenidas: [], defectos: [] });
  assert.deepEqual(leerRetenidas("# sólo comentarios\n\n"), { retenidas: [], defectos: [] });
});

test("las retenidas se respetan en producción, y en una copia sólo si se pide", () => {
  assert.equal(respetaRetenidas({ destino: "produccion", comoProduccion: false }), true);
  assert.equal(respetaRetenidas({ destino: "copia:vt_ensayo", comoProduccion: false }), false);
  assert.equal(respetaRetenidas({ destino: "", comoProduccion: false }), false);
  assert.equal(respetaRetenidas({ destino: "copia:vt_ensayo", comoProduccion: true }), true);
  // Nada que se le parezca vale por producción, ni por una copia.
  assert.equal(respetaRetenidas({ destino: "Produccion", comoProduccion: false }), false);
  assert.equal(respetaRetenidas({ destino: "produccion ", comoProduccion: false }), false);
});

test("el plan, donde se respetan: la retenida se salta y las posteriores se aplican — el hueco", () => {
  const p = plan({ enDisco: DISCO, aplicadas: new Map([["0001_a.sql", selloDeBlob(A)]]), retenidas: [RETENIDA_B], respeta: true });
  assert.deepEqual(p.aplicar, ["0003_c.sql"]);
  assert.deepEqual(p.saltadas, [RETENIDA_B]);
  assert.deepEqual(p.retenidasAqui, []);
});

test("el plan, donde NO se respetan: se aplican todas, y se sabe cuáles están retenidas en producción", () => {
  const p = plan({ enDisco: DISCO, aplicadas: new Map([["0001_a.sql", selloDeBlob(A)]]), retenidas: [RETENIDA_B], respeta: false });
  assert.deepEqual(p.aplicar, ["0002_b.sql", "0003_c.sql"]);
  assert.deepEqual(p.saltadas, []);
  assert.deepEqual(p.retenidasAqui, [RETENIDA_B]);
});

test("el plan: con todo lo demás aplicado, sólo queda la retenida, y no hay nada que aplicar", () => {
  const aplicadas = new Map([["0001_a.sql", selloDeBlob(A)], ["0003_c.sql", selloDeBlob(C)]]);
  const p = plan({ enDisco: DISCO, aplicadas, retenidas: [RETENIDA_B], respeta: true });
  assert.deepEqual(p.aplicar, []);
  assert.deepEqual(p.saltadas, [RETENIDA_B]);
});

test("el plan: sin retenidas es exactamente `pendientes`", () => {
  const p = plan({ enDisco: DISCO, aplicadas: APLICADAS, retenidas: [], respeta: true });
  assert.deepEqual(p.aplicar, pendientes({ enDisco: DISCO, aplicadas: APLICADAS }));
  assert.deepEqual(p.saltadas, []);
});

test("rojo: retener una migración que NO existe, se respeten o no", () => {
  const fantasma = { archivo: "0002_bb.sql", motivo: "m", libera: "l" };
  for (const respeta of [true, false]) {
    const malos = problemasDeRetenidas({ retenidas: [fantasma], defectos: [], enDisco: DISCO, aplicadas: APLICADAS, respeta });
    assert.equal(malos.length, 1);
    assert.match(malos[0], /0002_bb\.sql, que NO existe/);
  }
});

test("rojo: retener una YA APLICADA, donde se respetan; donde no, estar aplicada es lo normal", () => {
  const args = { retenidas: [RETENIDA_B], defectos: [], enDisco: DISCO, aplicadas: APLICADAS };
  const malos = problemasDeRetenidas({ ...args, respeta: true });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /0002_b\.sql, que YA está aplicada/);
  assert.deepEqual(problemasDeRetenidas({ ...args, respeta: false }), []);
});

test("los defectos de forma del fichero salen como problemas, todos", () => {
  const { retenidas, defectos } = leerRetenidas("0002_b.sql\n0003_c.sql · motivo\n");
  const malos = problemasDeRetenidas({ retenidas, defectos, enDisco: DISCO, aplicadas: new Map(), respeta: true });
  assert.equal(malos.length, 2);
  assert.match(malos[0], /^RETENIDAS\.txt, línea 1/);
});

test("el lado que pasa: una retenida que existe y no está aplicada no es ningún problema", () => {
  const malos = problemasDeRetenidas({
    retenidas: [{ archivo: "0003_c.sql", motivo: "m", libera: "l" }],
    defectos: [],
    enDisco: DISCO,
    aplicadas: APLICADAS,
    respeta: true,
  });
  assert.deepEqual(malos, []);
});

// ─────────────────────────────── El fichero DEL REPOSITORIO, que sí puede romperse
//
// Lo de arriba mide el juicio. Esto mide el fichero de verdad, que es lo que
// alguien edita a mano: `migrar.mjs` lo rechazaría, pero al migrar producción,
// que es el peor momento para enterarse. Aquí se pone rojo antes, en `pnpm
// verify` y en la puerta.

test("db/migrations/RETENIDAS.txt está bien formado y sólo nombra migraciones que existen", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "db", "migrations");
  const fichero = join(dir, "RETENIDAS.txt");
  if (!existsSync(fichero)) return; // sin fichero no hay nada retenido: es válido
  const { retenidas, defectos } = leerRetenidas(readFileSync(fichero, "utf8"));
  assert.deepEqual(defectos, [], "RETENIDAS.txt tiene líneas mal formadas");
  const enDisco = new Set(readdirSync(dir).filter((a) => a.endsWith(".sql")));
  const fantasmas = retenidas.map((r) => r.archivo).filter((a) => !enDisco.has(a));
  assert.deepEqual(fantasmas, [], "RETENIDAS.txt nombra migraciones que no existen: no retendrían nada");
});
