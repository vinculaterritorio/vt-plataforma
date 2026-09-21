import { test } from "node:test";
import assert from "node:assert/strict";
import { percentil, veredicto } from "../percentiles.mjs";

test("el percentil es una muestra REAL, no un punto interpolado", () => {
  // 1..10: el p95 por rango más cercano es la posición ceil(0,95*10)=10 → 10.
  const m = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(percentil(m, 95), 10);
  assert.equal(percentil(m, 50), 5);
  assert.equal(percentil(m, 100), 10);
  assert.ok(m.includes(percentil(m, 95)), "el valor publicado ocurrió de verdad");
});

test("no depende del orden de llegada", () => {
  assert.equal(percentil([9, 1, 5, 3, 7], 50), 5);
});

test("sin muestras no inventa un número", () => {
  assert.equal(percentil([], 95), null);
  assert.equal(percentil(null, 95), null);
});

test("un percentil imposible se rechaza en vez de devolver algo", () => {
  assert.throws(() => percentil([1, 2], 0), /fuera de rango/);
  assert.throws(() => percentil([1, 2], 101), /fuera de rango/);
});

test("por debajo del umbral, cumple", () => {
  const v = veredicto({ muestras: Array(40).fill(100), umbralMs: 2000 });
  assert.equal(v.cumple, true);
  assert.equal(v.p95, 100);
  assert.equal(v.n, 40);
});

test("por encima del umbral, no cumple", () => {
  // 37 rápidas y 3 lentas de 40: las lentas son el 7,5%, así que el p95 cae
  // dentro de ellas.
  const v = veredicto({
    muestras: [...Array(37).fill(100), 9000, 9000, 9000],
    umbralMs: 2000,
  });
  assert.equal(v.cumple, false);
  assert.equal(v.p95, 9000);
});

/*
 * EL BORDE, QUE ES CONTRAINTUITIVO Y HAY QUE SABERLO ANTES DE LEER UN INFORME.
 *
 * Con 40 muestras y DOS lentas, las lentas son el 5% exacto: el p95 cae en la
 * última rápida y el veredicto es que CUMPLE. No es un fallo de la medida, es lo
 * que «p95» significa --el 95% está por debajo-- y por eso un p95 verde NO dice
 * que nadie esperó nueve segundos: dice que menos del 5% lo hizo.
 *
 * Esta prueba existe porque yo escribí la de arriba esperando lo contrario, y el
 * código tenía razón. Queda para que el siguiente no lo lea como un fallo.
 */
test("el 5% exacto de lentas NO mueve el p95, y eso es la definición", () => {
  const v = veredicto({ muestras: [...Array(38).fill(100), 9000, 9000], umbralMs: 2000 });
  assert.equal(v.cumple, true);
  assert.equal(v.p95, 100);
  assert.equal(v.p99, 9000, "el p99 sí las ve: por eso se publica también");
});

/*
 * EL CASO QUE SEPARA UN INSTRUMENTO DE UN ADORNO.
 *
 * Sin él, `veredicto` podría devolver `cumple: false` con tres muestras y el
 * informe diría «no cumple» cuando lo cierto es «no lo sé». Un requisito sin
 * medir que parece medido es peor que uno declarado sin medir: el segundo se
 * arregla, el primero se da por cerrado.
 */
test("sin muestras suficientes dice NO LO SÉ, no «no cumple»", () => {
  const v = veredicto({ muestras: [10, 20, 30], umbralMs: 2000, minimoMuestras: 30 });
  assert.equal(v.cumple, null);
  assert.equal(v.p95, null);
  assert.match(v.motivo, /sólo 3 muestras/);
});
