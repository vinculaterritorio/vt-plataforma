/**
 * El barrido de invisibles, probado POR LOS DOS LADOS.
 *
 * Con textos sintéticos: lo que se mide es el control, no el estado del
 * repositorio. Si estas pruebas leyeran los archivos de verdad dirían «verde»
 * para siempre y no habría forma de saber si puede ponerse rojo.
 *
 * Este control nació de un fallo suyo, medido el 19-09-2026: se metió un U+FEFF
 * en mitad de `const limpio = texto` y el guion dijo «sin bytes de control»,
 * exit 0. Su barrido mira BYTES menores que 0x20, y U+FEFF son EF BB BF: por
 * construcción no podía verlo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { invisiblesDe, INVISIBLES } from "../check-bytes-de-control.mjs";

test("un texto limpio no tiene nada", () => {
  assert.deepEqual(invisiblesDe("const limpio = texto;\nreturn limpio;"), []);
});

test("el caso que se escapó: un U+FEFF en mitad de una palabra", () => {
  const h = invisiblesDe("const lim\uFEFFpio = texto;");
  assert.equal(h.length, 1);
  assert.match(h[0].nombre, /U\+FEFF/);
  assert.equal(h[0].alPrincipio, false);
});

test("dice la línea y la columna, que es lo que hace falta para ir a arreglarlo", () => {
  const h = invisiblesDe("primera\nsegunda\nter\u200Bcera");
  assert.equal(h.length, 1);
  assert.equal(h[0].linea, 3);
  assert.equal(h[0].columna, 4);
});

test("el primero del archivo se marca aparte: ahí la marca significa lo que dice", () => {
  const h = invisiblesDe("\uFEFF# Un documento");
  assert.equal(h.length, 1);
  assert.equal(h[0].alPrincipio, true);
  assert.equal(h[0].linea, 1);
  assert.equal(h[0].columna, 1);
});

test("pero uno idéntico en la segunda línea NO está al principio", () => {
  const h = invisiblesDe("# Un documento\n\uFEFFtexto");
  assert.equal(h.length, 1);
  assert.equal(h[0].alPrincipio, false);
  assert.equal(h[0].linea, 2);
});

test("caza los siete, no sólo el que dolió", () => {
  // Uno por línea para que cada hallazgo tenga su sitio y se vea si falta alguno.
  const texto = [...INVISIBLES.keys()].map((c, i) => `linea${i}${c}`).join("\n");
  const h = invisiblesDe(texto);
  assert.equal(h.length, INVISIBLES.size);
  assert.equal(new Set(h.map((x) => x.nombre)).size, INVISIBLES.size);
});

test("el espacio duro también: se ve como un espacio y no lo es", () => {
  // Es el que rompe una búsqueda por «const x = 1» sin que nada parezca distinto.
  const h = invisiblesDe("const x =\u00A01;");
  assert.equal(h.length, 1);
  assert.match(h[0].nombre, /U\+00A0/);
});

test("el tabulador, el salto y el retorno NO son invisibles prohibidos", () => {
  // Son los tres de siempre, y el barrido de bytes ya los permite. Si este
  // barrido los marcara, el control sería inusable sobre cualquier archivo.
  assert.deepEqual(invisiblesDe("a\tb\r\nc"), []);
});

test("las claves del mapa están ESCAPADAS, no con el carácter dentro", () => {
  /*
   * Se escribieron con el carácter literal en el primer intento y este mismo
   * control las cazó. Esta prueba lee el archivo como TEXTO --no importa el
   * módulo-- porque lo que se comprueba es cómo está escrito, no cuánto vale.
   */
  const fuente = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "..", "check-bytes-de-control.mjs"),
    "utf8",
  );
  const mapa = fuente.slice(
    fuente.indexOf("export const INVISIBLES"),
    fuente.indexOf("]);", fuente.indexOf("export const INVISIBLES")),
  );
  for (const c of INVISIBLES.keys()) {
    assert.ok(!mapa.includes(c), `el mapa lleva dentro el carácter ${INVISIBLES.get(c)}`);
  }
});
