/**
 * El SEGUNDO NIVEL del inventario de organización, probado por los dos lados.
 *
 * Va en su propio archivo y no junto al primero porque el volcado que consume
 * tiene otra forma —`nivel|tabla|columnas`— y mezclar los dos ejemplos en un
 * mismo fichero haría que ninguno se leyera de un vistazo.
 *
 * Con inventarios y volcados SINTÉTICOS: lo que se mide es el juicio del
 * control, no el estado del repositorio. Los dos lados en vivo también están
 * medidos, contra la base real el 21-09-2026: quitando `meeting_minutes` del
 * inventario, exit 1 por «segundo nivel sin clasificar»; poniendo una columna
 * inventada en un `via`, exit 1 por «via que no resuelve»; con el inventario
 * completo, exit 0 con 38 tablas y 12 colgadas.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  colgadasDe,
  columnasDe,
  contrastarColgadas,
  entradasDe,
  exclusionesDe,
  exclusionesRotas,
  ordenesRotos,
  tablasDe,
} from "../check-inventario-organizacion.mjs";

/**
 * El volcado trae `nivel|tabla|columnas`, los dos niveles en un solo texto
 * porque la consulta es una sola: nivel 1 son las tablas con `organization_id`,
 * nivel 2 las que cuelgan de ellas por una llave foránea.
 */
const VOLCADO = [
  "1|need|created_at,id,organization_id,title",
  "1|meeting|held_at,id,organization_id,title",
  "1|session|id,organization_id,sid",
  "2|meeting_minutes|content,created_at,id,meeting_id,version",
  "",
  "-- un comentario",
].join("\n");

const PRIMER_NIVEL = ["need", "meeting", "session"];

test("el volcado separa los dos niveles y descarta el ruido", () => {
  assert.deepEqual(tablasDe(VOLCADO, 1), PRIMER_NIVEL);
  assert.deepEqual(tablasDe(VOLCADO, 2), ["meeting_minutes"]);
  // Sin nivel pedido, el primero: es el caso mayoritario y el histórico.
  assert.deepEqual(tablasDe(VOLCADO), PRIMER_NIVEL);
});

test("las columnas se leen de los dos niveles por igual", () => {
  const cols = columnasDe(VOLCADO);
  assert.ok(cols.get("need").has("created_at"));
  assert.ok(cols.get("meeting_minutes").has("version"));
  // Y una colgada NO tiene `organization_id`: es justo lo que la hace colgada.
  assert.ok(!cols.get("meeting_minutes").has("organization_id"));
});

test("ROJO: un orden que nombra una columna inexistente", () => {
  // El defecto real del 21-09-2026: cuatro órdenes escritos por convención,
  // ninguna de esas columnas existía, y el fallo salió como un 500 genérico en
  // una prueba de integración en vez de por aquí.
  const ts = `[{ tabla: "need", sirve: true, orden: "fecha_inventada, id" }];`;
  assert.deepEqual(ordenesRotos(entradasDe(ts), columnasDe(VOLCADO)), ["need.fecha_inventada"]);
});

test("sin columnas conocidas NO inventa problemas", () => {
  // No saber no es lo mismo que saber que está mal: con un volcado sin columnas
  // el control calla, en vez de ponerse rojo sobre un inventario correcto. Un
  // rojo permanente enseña a ignorar la puerta.
  const ts = `[{ tabla: "need", sirve: true, orden: "lo_que_sea" }];`;
  assert.deepEqual(ordenesRotos(entradasDe(ts), new Map()), []);
});

const COLGADAS_MINIMO = `
export const INVENTARIO_COLGADAS = [
  {
    tabla: "meeting_minutes",
    sirve: true,
    via: { padre: "meeting", columna: "meeting_id" },
    orden: "meeting_id, version",
  },
];
`;

test("lee una colgada con su padre y su columna", () => {
  const e = colgadasDe(COLGADAS_MINIMO);
  assert.equal(e.length, 1);
  assert.deepEqual(
    [e[0].tabla, e[0].sirve, e[0].padre, e[0].columna, e[0].orden],
    ["meeting_minutes", true, "meeting", "meeting_id", "meeting_id, version"],
  );
});

test("verde: la colgada declarada cuadra con el esquema", () => {
  const r = contrastarColgadas(
    ["meeting_minutes"],
    colgadasDe(COLGADAS_MINIMO),
    columnasDe(VOLCADO),
    PRIMER_NIVEL,
  );
  assert.deepEqual([r.sinClasificar, r.muertas, r.sinMotivo, r.viaRota], [[], [], [], []]);
});

test("ROJO: una colgada del esquema que nadie declaró", () => {
  // Sin esto, una tabla nueva de segundo nivel se queda FUERA del archivo de
  // portabilidad sin que nada lo diga: el cliente se lleva menos de lo suyo y
  // el archivo sigue teniendo aspecto de completo.
  const r = contrastarColgadas(
    ["meeting_minutes", "meeting_participant"],
    colgadasDe(COLGADAS_MINIMO),
    columnasDe(VOLCADO),
    PRIMER_NIVEL,
  );
  assert.deepEqual(r.sinClasificar, ["meeting_participant"]);
});

test("ROJO: una declaración que el esquema ya no tiene", () => {
  const r = contrastarColgadas([], colgadasDe(COLGADAS_MINIMO), columnasDe(VOLCADO), PRIMER_NIVEL);
  assert.deepEqual(r.muertas, ["meeting_minutes"]);
});

test("ROJO: el via apunta a una columna que no existe", () => {
  const malo = COLGADAS_MINIMO.replace('columna: "meeting_id"', 'columna: "reunion_id"');
  const r = contrastarColgadas(["meeting_minutes"], colgadasDe(malo), columnasDe(VOLCADO), PRIMER_NIVEL);
  assert.equal(r.viaRota.length, 1);
  assert.match(r.viaRota[0], /reunion_id/);
});

test("ROJO: el padre declarado no es una tabla de primer nivel", () => {
  // Un padre que tampoco tiene dueño no resuelve nada: el JOIN se escribiría,
  // pero el `WHERE p.organization_id` apuntaría a una columna inexistente.
  const malo = COLGADAS_MINIMO.replace('padre: "meeting"', 'padre: "meeting_participant"');
  const r = contrastarColgadas(["meeting_minutes"], colgadasDe(malo), columnasDe(VOLCADO), PRIMER_NIVEL);
  assert.equal(r.viaRota.length, 1);
  assert.match(r.viaRota[0], /no es una tabla de primer nivel/);
});

test("una omisión de segundo nivel sin motivo es ROJA", () => {
  const ts = `
export const INVENTARIO_COLGADAS = [
  { tabla: "meeting_minutes", sirve: false },
];
`;
  const r = contrastarColgadas(["meeting_minutes"], colgadasDe(ts), columnasDe(VOLCADO), PRIMER_NIVEL);
  assert.deepEqual(r.sinMotivo, ["meeting_minutes"]);
});

test("cero colgadas leídas NO se lee como verde", () => {
  // Mismo principio que en el primer nivel: un lector que no encuentra nada no
  // puede afirmar que todo está clasificado. Si cambia la forma del literal,
  // esto sale rojo en vez de callar.
  const r = contrastarColgadas(["meeting_minutes"], colgadasDe("nada que ver"), new Map(), []);
  assert.deepEqual(r.sinClasificar, ["meeting_minutes"]);
});

// ──────────────────────────────────────────── columnas excluidas de una tabla

const CON_EXCLUSION = `
export const INVENTARIO_ORGANIZACION = [
  {
    tabla: "file_asset",
    sirve: true,
    orden: "created_at, id",
    sinColumnas: [
      { columna: "content", motivo: "Los bytes: van aparte, y en JSON pesan por cuatro." },
    ],
  },
];
`;

const COLS_FILE_ASSET = new Map([
  ["file_asset", new Set(["id", "content", "created_at", "file_name"])],
]);

test("lee la exclusión con su tabla, su columna y su motivo", () => {
  const e = exclusionesDe(CON_EXCLUSION);
  assert.equal(e.length, 1);
  assert.equal(e[0].tabla, "file_asset");
  assert.equal(e[0].columna, "content");
  assert.ok(e[0].motivo.length > 0);
});

test("verde: la columna excluida existe y tiene motivo", () => {
  assert.deepEqual(exclusionesRotas(exclusionesDe(CON_EXCLUSION), COLS_FILE_ASSET), []);
});

test("ROJO: la columna que se excluye no existe", () => {
  /*
   * Es el fallo mudo que este control existe para impedir. Una columna mal
   * escrita en una exclusión NO da error: la consulta se construye igual, la
   * exportación funciona, y ENTREGA justo lo que se quería dejar fuera. Aquí lo
   * que se escaparía son los bytes de cada documento.
   */
  const malo = CON_EXCLUSION.replace('columna: "content"', 'columna: "conten"');
  const r = exclusionesRotas(exclusionesDe(malo), COLS_FILE_ASSET);
  assert.equal(r.length, 1);
  assert.match(r[0], /no existe/);
});

test("ROJO: una exclusión sin motivo escrito", () => {
  // Sacar una columna del archivo de un cliente sin decir por qué es el mismo
  // silencio que omitir una tabla entera sin motivo.
  const malo = CON_EXCLUSION.replace(
    ', motivo: "Los bytes: van aparte, y en JSON pesan por cuatro." }',
    " }",
  );
  const r = exclusionesRotas(exclusionesDe(malo), COLS_FILE_ASSET);
  assert.equal(r.length, 1);
  assert.match(r[0], /SIN MOTIVO/);
});

test("sin columnas conocidas, una exclusión con motivo no se inventa un problema", () => {
  assert.deepEqual(exclusionesRotas(exclusionesDe(CON_EXCLUSION), new Map()), []);
});

test("una tabla sin `sinColumnas` no produce exclusiones", () => {
  const sin = `export const INVENTARIO_ORGANIZACION = [
    { tabla: "need", sirve: true, orden: "created_at, id" },
  ];`;
  assert.deepEqual(exclusionesDe(sin), []);
});
