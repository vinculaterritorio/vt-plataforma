/**
 * El control del inventario de datos personales, probado POR LOS DOS LADOS.
 *
 * Con declaraciones e esquemas SINTÉTICOS: lo que se mide es el control, no el
 * estado del repositorio. Si estas pruebas usaran el inventario de verdad
 * dirían «verde» para siempre y no habría forma de saber si puede ponerse rojo.
 *
 * Los dos lados en vivo también están medidos, y contra la base real: el
 * 19-09-2026 se añadió `organization.telefono_contacto` (salió rojo, exit 1), se
 * añadió `need.aprobado_por` con llave foránea a `vt_identity` (rojo, exit 1) y
 * al quitar las dos volvió a exit 0. Eso prueba el descubrimiento; esto prueba
 * el juicio.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  problemas,
  avisos,
  entradasDe,
  autoriaDe,
  patronDe,
  filasDe,
} from "../check-inventario-personal.mjs";

/** Un inventario mínimo y correcto. */
const ENTRADAS = [
  { tabla: "person", columna: "full_name", clase: "titular", alcance: "por-identidad" },
  { tabla: "membership", columna: "vt_identity_id", clase: "titular", alcance: "por-identidad" },
  { tabla: "session", columna: "vt_identity_id", clase: "operativo", alcance: "por-identidad" },
  { tabla: "comuna", columna: "nombre", clase: "no-personal", alcance: "no-aplica" },
  {
    tabla: "training_enrollment",
    columna: "person_label",
    clase: "titular",
    alcance: "sin-identidad",
  },
];

const AUTORIA = ["created_by", "author"];

/** El esquema que le corresponde: cada entrada descubierta, y dos de autoría. */
const DESCUBIERTAS = [
  { origen: "patron", tabla: "person", columna: "full_name" },
  { origen: "fk", tabla: "membership", columna: "vt_identity_id" },
  { origen: "fk", tabla: "session", columna: "vt_identity_id" },
  { origen: "patron", tabla: "comuna", columna: "nombre" },
  { origen: "patron", tabla: "training_enrollment", columna: "person_label" },
  { origen: "fk", tabla: "need", columna: "created_by" },
  { origen: "fk", tabla: "meeting_minutes", columna: "author" },
];

test("el lado que pasa: esquema e inventario cuadrados", () => {
  assert.deepEqual(problemas({ descubiertas: DESCUBIERTAS, entradas: ENTRADAS, autoria: AUTORIA }), []);
});

test("rojo: una columna del esquema sin clasificar", () => {
  const malos = problemas({
    descubiertas: [...DESCUBIERTAS, { origen: "patron", tabla: "organization", columna: "email" }],
    entradas: ENTRADAS,
    autoria: AUTORIA,
  });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /organization\.email/);
});

test("rojo: una llave foránea a una persona con nombre de autoría desconocido", () => {
  const malos = problemas({
    descubiertas: [...DESCUBIERTAS, { origen: "fk", tabla: "need", columna: "aprobado_por" }],
    entradas: ENTRADAS,
    autoria: AUTORIA,
  });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /need\.aprobado_por/);
});

test("rojo: una entrada muerta, que el esquema ya no tiene", () => {
  const malos = problemas({
    descubiertas: DESCUBIERTAS,
    entradas: [
      ...ENTRADAS,
      { tabla: "persona_vieja", columna: "correo", clase: "titular", alcance: "por-identidad" },
    ],
    autoria: AUTORIA,
  });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /persona_vieja\.correo/);
  assert.match(malos[0], /muerta/);
});

test("rojo: declarada a mano Y cubierta por la regla de autoría", () => {
  const malos = problemas({
    descubiertas: DESCUBIERTAS,
    entradas: [
      ...ENTRADAS,
      { tabla: "need", columna: "created_by", clase: "actuacion", alcance: "por-identidad" },
    ],
    autoria: AUTORIA,
  });
  assert.equal(malos.length, 1);
  assert.match(malos[0], /dos fuentes de verdad/);
});

test("rojo: una llave foránea a una persona no puede ser no-personal", () => {
  const malos = problemas({
    descubiertas: DESCUBIERTAS,
    entradas: ENTRADAS.map((e) =>
      e.tabla === "membership" ? { ...e, clase: "no-personal", alcance: "no-aplica" } : e,
    ),
    autoria: AUTORIA,
  });
  // Dos cosas mal a la vez, y las dos se dicen: la clase imposible y el alcance
  // incoherente. Que no se tapen entre ellas es el punto.
  assert.ok(malos.some((m) => /Por construcción lo es/.test(m)));
});

test("rojo: clase fuera del catálogo", () => {
  const malos = problemas({
    descubiertas: DESCUBIERTAS,
    entradas: ENTRADAS.map((e) => (e.tabla === "comuna" ? { ...e, clase: "quizas" } : e)),
    autoria: AUTORIA,
  });
  assert.ok(malos.some((m) => /clase desconocida/.test(m)));
});

test("rojo: alcance fuera del catálogo", () => {
  const malos = problemas({
    descubiertas: DESCUBIERTAS,
    entradas: ENTRADAS.map((e) => (e.tabla === "comuna" ? { ...e, alcance: "puede-ser" } : e)),
    autoria: AUTORIA,
  });
  assert.ok(malos.some((m) => /alcance desconocido/.test(m)));
});

test("rojo: no-personal con alcance que sí aplica", () => {
  const malos = problemas({
    descubiertas: DESCUBIERTAS,
    entradas: ENTRADAS.map((e) =>
      e.tabla === "comuna" ? { ...e, alcance: "por-identidad" } : e,
    ),
    autoria: AUTORIA,
  });
  assert.ok(malos.some((m) => /su alcance es «no-aplica»/.test(m)));
});

test("rojo: un dato personal declarado como no-aplica", () => {
  const malos = problemas({
    descubiertas: DESCUBIERTAS,
    entradas: ENTRADAS.map((e) => (e.tabla === "person" ? { ...e, alcance: "no-aplica" } : e)),
    autoria: AUTORIA,
  });
  assert.ok(malos.some((m) => /no es «no-aplica»/.test(m)));
});

test("el aviso cuenta y nombra lo que no se alcanza por identidad", () => {
  const dichos = avisos({ entradas: ENTRADAS });
  assert.match(dichos[0], /^1 columnas/);
  assert.ok(dichos.some((d) => /training_enrollment\.person_label/.test(d)));
  assert.ok(dichos.some((d) => /NO existe/.test(d)));
});

test("sin nada fuera de alcance, el aviso calla", () => {
  const dichos = avisos({
    entradas: ENTRADAS.filter((e) => e.alcance !== "sin-identidad"),
  });
  assert.deepEqual(dichos, []);
});

// ─────────────────────────────────────── La lectura de la declaración

const TS = `
export const COLUMNAS_DE_AUTORIA: readonly string[] = [
  "created_by",
  "author",
];

export const PATRON_COLUMNA_PERSONAL =
  /email|nombre|label/i;

export const INVENTARIO: readonly EntradaInventario[] = [
  {
    tabla: "person",
    columna: "full_name",
    clase: "titular",
    alcance: "por-identidad",
    porque: "El nombre.",
  },
  {
    tabla: "comuna",
    columna: "nombre",
    clase: "no-personal",
    alcance: "no-aplica",
    porque: "Topónimo.",
  },
];
`;

test("lee las entradas del TypeScript sin transpilarlo", () => {
  assert.deepEqual(entradasDe(TS), [
    { tabla: "person", columna: "full_name", clase: "titular", alcance: "por-identidad" },
    { tabla: "comuna", columna: "nombre", clase: "no-personal", alcance: "no-aplica" },
  ]);
});

test("lee los nombres de autoría", () => {
  assert.deepEqual(autoriaDe(TS), ["created_by", "author"]);
});

test("lee el patrón como cadena, para que lo aplique PostgreSQL", () => {
  assert.equal(patronDe(TS), "email|nombre|label");
});

test("si el archivo cambia de forma, no se inventa un inventario vacío que pase", () => {
  // Esto es lo que evita el peor fallo posible de este control: que alguien
  // renombre `INVENTARIO` y el guion diga verde con cero entradas.
  assert.deepEqual(entradasDe("export const OTRA_COSA = [];"), []);
  assert.deepEqual(autoriaDe("export const OTRA_COSA = [];"), []);
  assert.equal(patronDe("export const OTRA_COSA = /x/;"), null);
});

// ─────────────────────────────────────── La lectura de la salida de psql

test("filasDe parte la salida de psql y descarta lo que no son tres campos", () => {
  assert.deepEqual(
    filasDe("fk|membership|vt_identity_id\npatron|person|full_name\n\n(2 rows)\n"),
    [
      { origen: "fk", tabla: "membership", columna: "vt_identity_id" },
      { origen: "patron", tabla: "person", columna: "full_name" },
    ],
  );
});
