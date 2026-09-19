/**
 * El control del catálogo territorial, probado POR LOS DOS LADOS.
 *
 * Con SQL sintético: lo que se mide es el control, no el estado del repositorio.
 * Si estas pruebas usaran la migración de verdad, dirían «verde» para siempre y
 * no habría forma de saber si el control puede ponerse rojo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  problemas,
  comunasDe,
  regionesDe,
  correccionesDe,
  catalogoFinal,
  contrastar,
  LA_PLANILLA_SE_EQUIVOCA,
} from "../check-territorio.mjs";

/** Un SQL con las regiones y comunas que se le pidan, con el formato real. */
function sqlCon(regiones, comunas) {
  return (
    "INSERT INTO region (codigo, nombre, nombre_corto, orden) VALUES\n" +
    regiones.map((r, i) => `  ('${r}', 'Región ${r}', 'R${r}', ${i + 1})`).join(",\n") +
    ";\n\nINSERT INTO comuna (cut, nombre, region_codigo) VALUES\n" +
    comunas.map(([cut, nombre]) => `  ('${cut}', '${nombre}', '${cut.slice(0, 2)}')`).join(",\n") +
    ";\n"
  );
}

/** El reparto oficial, que es el que el control exige. */
const REPARTO = {
  "15": 4, "01": 7, "02": 9, "03": 9, "04": 15, "05": 38, "13": 52, "06": 33,
  "07": 30, "16": 21, "08": 33, "09": 32, "14": 12, "10": 30, "11": 10, "12": 11,
};

/** Un catálogo completo y correcto, generado para la prueba. */
function catalogoBueno() {
  const comunas = [];
  for (const [region, cuantas] of Object.entries(REPARTO)) {
    for (let i = 1; i <= cuantas; i++) {
      comunas.push([`${region}${String(i).padStart(3, "0")}`, `Comuna ${region}-${i}`]);
    }
  }
  return { regiones: Object.keys(REPARTO), comunas };
}

test("un catálogo completo y coherente pasa", () => {
  const { regiones, comunas } = catalogoBueno();
  assert.deepEqual(problemas(sqlCon(regiones, comunas)), []);
});

test("le falta una comuna, rojo", () => {
  const { regiones, comunas } = catalogoBueno();
  const p = problemas(sqlCon(regiones, comunas.slice(0, -1)));
  assert.ok(p.some((x) => /345 comunas/.test(x)), p.join(" | "));
});

test("el total cuadra pero el reparto no, rojo", () => {
  // La prueba que de verdad importa: 346 en total, cambiada de sitio. Un control
  // que sólo cuente el total no distingue esto de un catálogo correcto.
  const { regiones, comunas } = catalogoBueno();
  const trucado = comunas.slice();
  const iNuble = trucado.findIndex(([cut]) => cut.startsWith("16"));
  trucado[iNuble] = ["09900", "Mudada a La Araucanía"];
  const p = problemas(sqlCon(regiones, trucado));
  assert.ok(p.some((x) => /región 16: hay 20/.test(x)), p.join(" | "));
  assert.ok(p.some((x) => /región 09: hay 33/.test(x)), p.join(" | "));
});

test("un CUT repetido, rojo", () => {
  const { regiones, comunas } = catalogoBueno();
  const trucado = comunas.slice();
  trucado[5] = [trucado[4][0], "Clonada"];
  const p = problemas(sqlCon(regiones, trucado));
  assert.ok(p.some((x) => /CUT repetido/.test(x)), p.join(" | "));
});

test("faltan regiones, rojo", () => {
  const { regiones, comunas } = catalogoBueno();
  const p = problemas(sqlCon(regiones.slice(0, 15), comunas));
  assert.ok(p.some((x) => /15 regiones/.test(x)), p.join(" | "));
});

test("una comuna de una región no declarada, rojo", () => {
  const { regiones, comunas } = catalogoBueno();
  const p = problemas(sqlCon(regiones, [...comunas, ["99001", "De ninguna parte"]]));
  assert.ok(p.some((x) => /región 99/.test(x)), p.join(" | "));
});

test("los nombres con apóstrofo se leen enteros, no truncados", () => {
  // `O'Higgins` lleva comilla simple y en SQL va duplicada. Si el lector la
  // partiera, el contraste contra la planilla oficial compararía nombres rotos y
  // saldría rojo sin que nada estuviera mal.
  const sql = sqlCon(["06"], []).replace(
    "INSERT INTO comuna (cut, nombre, region_codigo) VALUES\n;",
    "INSERT INTO comuna (cut, nombre, region_codigo) VALUES\n  ('06101', 'O''Higgins de prueba', '06');",
  );
  assert.equal(comunasDe(sql)[0]?.nombre, "O'Higgins de prueba");
});

test("lee las regiones con su código y su nombre", () => {
  const sql = sqlCon(["16"], []);
  assert.deepEqual(regionesDe(sql), [
    { codigo: "16", nombre: "Región 16", nombreCorto: "R16" },
  ]);
});

test("una región sin nombre corto, rojo", () => {
  // El corto es lo que ve la gente y lo que el frontend canoniza EXACTO: que
  // falte no es cosmético, deja a esa región fuera del mapa.
  // Se parte del catálogo bueno y se le vacía el nombre corto a una región: así
  // lo único que cambia entre verde y rojo es lo que esta prueba mide.
  const sql = sqlCon(["16"], [["16101", "Chillán"]]).replace("'R16'", "''");
  const p = problemas(sql);
  assert.ok(
    p.some((x) => /no tiene nombre corto/.test(x)),
    p.join(" | "),
  );
});

/* ───────────────── El contraste contra la planilla, por los dos lados ───────── */

const NL = String.fromCharCode(10);

/**
 * Un par SQL/CSV minimo que YA contiene las diferencias declaradas.
 *
 * Sin ellas, `contrastar` grita --con razon-- que hay entradas declaradas que no
 * existen en el catalogo, y esa queja taparia lo que cada prueba quiere medir.
 * Cada prueba anade encima su propia fila.
 */
function par(filas = []) {
  const todas = [
    ...LA_PLANILLA_SE_EQUIVOCA.map((d) => ({
      cut: d.cut,
      base: d.decreto,
      planilla: d.planilla,
      region: d.cut.slice(0, 2),
    })),
    ...filas,
  ];
  const sql =
    "INSERT INTO comuna (cut, nombre, region_codigo) VALUES" +
    todas.map((f) => ` ('${f.cut}', '${f.base}', '${f.cut.slice(0, 2)}')`).join(",") +
    ";";
  const csv =
    "cut,nombre,region" +
    NL +
    todas.map((f) => `${f.cut},${f.planilla},${f.region}`).join(NL) +
    NL;
  return { sql, csv };
}

test("el par de control, sin tocar nada, no tiene nada que decir", () => {
  const { sql, csv } = par();
  assert.deepEqual(contrastar(catalogoFinal([sql]), csv), []);
});

test("una correccion posterior se lee, y gana sobre el INSERT sellado", () => {
  const sql =
    "INSERT INTO comuna (cut, nombre, region_codigo) VALUES ('06204', 'Marchigüe', '06');";
  const correccion = "UPDATE comuna SET nombre = 'Marchihue' WHERE cut = '06204';";

  assert.deepEqual(correccionesDe(correccion), [{ cut: "06204", nombre: "Marchihue" }]);
  assert.equal(comunasDe(sql)[0].nombre, "Marchigüe", "el INSERT sigue diciendo lo viejo");
  assert.equal(
    catalogoFinal([sql, correccion])[0].nombre,
    "Marchihue",
    "el catalogo FINAL tiene que reflejar la correccion, no el primer acto",
  );
});

test("sin la correccion, el mismo caso sale rojo", () => {
  const { sql, csv } = par([
    { cut: "06204", base: "Marchigüe", planilla: "Marchihue", region: "06" },
  ]);
  const fallos = contrastar(catalogoFinal([sql]), csv);
  assert.equal(fallos.length, 1);
  assert.match(fallos[0], /Marchigüe.*Marchihue/);
});

test("dos comunas intercambiadas de region: rojo aunque los nombres cuadren", () => {
  // El nombre coincide; lo unico distinto es la region que declara la planilla.
  const { sql, csv } = par([
    { cut: "16206", base: "Ranquil", planilla: "Ranquil", region: "08" },
  ]);
  const fallos = contrastar(catalogoFinal([sql]), csv);
  assert.equal(fallos.length, 1);
  assert.match(fallos[0], /región 16 y la planilla en la 08/);
});

test("una diferencia declarada deja de cubrir si la planilla dice OTRA cosa", () => {
  const d = LA_PLANILLA_SE_EQUIVOCA[0];
  const { sql, csv } = par();
  const torcido = csv.replace(`${d.cut},${d.planilla},`, `${d.cut},Cualquier Otro Nombre,`);
  const fallos = contrastar(catalogoFinal([sql]), torcido);
  assert.equal(fallos.length, 1);
  assert.match(fallos[0], /Cualquier Otro Nombre/);
});

test("si la planilla se corrige, la declaracion CADUCA y pone rojo", () => {
  const d = LA_PLANILLA_SE_EQUIVOCA[0];
  const { sql, csv } = par();
  // La planilla ya escribe el nombre bien: no queda nada que declarar.
  const corregido = csv.replace(`${d.cut},${d.planilla},`, `${d.cut},${d.decreto},`);
  const fallos = contrastar(catalogoFinal([sql]), corregido);
  assert.equal(fallos.length, 1);
  assert.match(fallos[0], /Borra la entrada de LA_PLANILLA_SE_EQUIVOCA/);
});
