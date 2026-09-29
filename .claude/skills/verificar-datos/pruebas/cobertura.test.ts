/**
 * V-07 · cobertura del diccionario. Las funciones puras, con inventarios de
 * juguete por los dos lados; y el control entero contra una base, para que la
 * consulta al catálogo también quede probada.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RAIZ } from "../scripts/lib.ts";
import {
  coberturaDiccionario, evaluarCobertura, metricasDelRegistro, rutasDeControlador, type Inventario,
} from "../scripts/checks.ts";
import { baseDePrueba, contexto } from "./_apoyo.ts";

test("V-07 · las rutas se leen de los decoradores, con el prefijo del controlador", () => {
  const fuente = `@Controller("indicators")
    class X {
      @Get("snapshot") a() {}
      @Post("definitions/:code/actions/sign") b() {}
    }`;
  assert.deepEqual(rutasDeControlador(fuente), [
    "GET /indicators/snapshot",
    "POST /indicators/definitions/:code/actions/sign",
  ]);
  assert.deepEqual(rutasDeControlador(`@Controller("network") class Y { @Get() r() {} }`), ["GET /network"]);
});

test("V-07 · el registro real define M-01…M-15", () => {
  const ids = metricasDelRegistro(readFileSync(join(RAIZ, "data/metricas.md"), "utf8"));
  assert.equal(ids.size, 15);
  assert.ok(ids.has("M-01") && ids.has("M-15"));
});

const INV: Inventario = {
  controladores: [],
  endpoints: [{ metodo: "GET", ruta: "/x", pantalla: "X", latencia: false }],
  numeros: [
    { id: "a", endpoint: "GET /x", campo: "a", widget: "X", metricas: ["M-03"] },
    { id: "b", endpoint: "GET /x", campo: "b", widget: "X", metricas: "por_definicion" },
  ],
};
const REGISTRO = new Set(["M-03", "M-04"]);
const CATALOGO = new Set(["M-03", "M-04"]);

test("V-07 · todo número con métrica registrada y catalogada: 100 %", () => {
  const r = evaluarCobertura(INV, ["GET /x"], REGISTRO, CATALOGO);
  assert.equal(r.cubiertos, r.total);
});

test("V-07 · un número sin métrica es un hueco", () => {
  const inv = { ...INV, numeros: [...INV.numeros, { id: "c", endpoint: "GET /x", campo: "c", widget: "X", metricas: [] }] };
  const r = evaluarCobertura(inv, ["GET /x"], REGISTRO, CATALOGO);
  assert.equal(r.total - r.cubiertos, 1);
});

test("V-07 · una métrica que el catálogo no tiene es un hueco", () => {
  const r = evaluarCobertura(INV, ["GET /x"], REGISTRO, new Set(["M-04"]));
  assert.ok(r.cubiertos < r.total);
});

test("V-07 · una ruta servida que el inventario no tiene es un hueco", () => {
  const r = evaluarCobertura(INV, ["GET /x", "GET /nueva"], REGISTRO, CATALOGO);
  assert.equal(r.total - r.cubiertos, 1);
  assert.ok(r.detalle.some((d) => d.includes("GET /nueva")));
});

test("V-07 · contra la base: inventario cubierto, verde; con un número sin métrica, rojo", async () => {
  const { conexion, borrar } = await baseDePrueba();
  try {
    const cubierto: Inventario = {
      controladores: [],
      endpoints: [],
      numeros: [{ id: "a", endpoint: "GET /x", campo: "a", widget: "X", metricas: ["M-03"] }],
    };
    assert.equal((await coberturaDiccionario(contexto({ conexion, inventario: cubierto }))).estado, "VERDE");
    const conHueco: Inventario = {
      ...cubierto,
      numeros: [...cubierto.numeros, { id: "b", endpoint: "GET /x", campo: "b", widget: "X", metricas: [] }],
    };
    assert.equal((await coberturaDiccionario(contexto({ conexion, inventario: conHueco }))).estado, "ROJO");
  } finally {
    await borrar();
  }
});
