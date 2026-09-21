import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MARCA_DE_RUTA_AUSENTE,
  ausentesEnProduccion,
  rutaAusente,
  rutasSondeables,
} from "../sonda-de-rutas.mjs";

test("sondea sólo GET: un POST de sondeo escribiría en producción", () => {
  const caminos = rutasSondeables(["GET /network", "POST /organizations", "DELETE /x"]);
  assert.deepEqual(caminos, ["/network"]);
});

test("descarta las rutas con parámetro: un id inventado da 404 de dominio", () => {
  const caminos = rutasSondeables(["GET /necesidades/:id", "GET /territorio/regiones"]);
  assert.deepEqual(caminos, ["/territorio/regiones"]);
});

test("no repite un camino servido por dos controladores", () => {
  assert.deepEqual(rutasSondeables(["GET /health", "GET /health"]), ["/health"]);
});

test("un 404 del framework es una ruta ausente", () => {
  const cuerpo = { error: { code: "VT_NOT_FOUND", message: MARCA_DE_RUTA_AUSENTE + " Revisa la ruta." } };
  assert.equal(rutaAusente(404, cuerpo), true);
  assert.equal(rutaAusente(404, JSON.stringify(cuerpo)), true, "da igual texto que objeto");
});

/*
 * EL LADO QUE DEBE FALLAR, y es el que hace que la sonda valga.
 *
 * Sin esto, `rutaAusente` podría devolver `true` para cualquier 404 y las cuatro
 * pruebas de arriba seguirían verdes. Entonces el vigía diría «hay código sin
 * desplegar» cada vez que alguien pide algo que no existe, y un vigía que grita
 * por nada es un vigía que se deja de leer.
 */
test("un 404 DE DOMINIO no es una ruta ausente", () => {
  const cuerpo = { error: { code: "VT_NOT_FOUND", message: "Esa necesidad no existe o no es de tu organización." } };
  assert.equal(rutaAusente(404, cuerpo), false);
});

test("para contestar hay que existir: 401, 200 y 500 no son ausencia", () => {
  assert.equal(rutaAusente(401, { error: { message: "Tu sesión no está activa." } }), false);
  assert.equal(rutaAusente(200, { ok: true }), false);
  assert.equal(rutaAusente(500, { error: { message: MARCA_DE_RUTA_AUSENTE } }), false);
});

test("el veredicto devuelve sólo las ausentes, y conserva el orden", () => {
  const ausentes = ausentesEnProduccion([
    { camino: "/session", estado: 401, cuerpo: { error: { message: "no activa" } } },
    { camino: "/network", estado: 404, cuerpo: { error: { message: MARCA_DE_RUTA_AUSENTE } } },
    { camino: "/territorio/regiones", estado: 404, cuerpo: { error: { message: MARCA_DE_RUTA_AUSENTE } } },
  ]);
  assert.deepEqual(ausentes, ["/network", "/territorio/regiones"]);
});

test("sin ausencias, la lista es vacía: producción sirve lo que main declara", () => {
  assert.deepEqual(ausentesEnProduccion([{ camino: "/session", estado: 401, cuerpo: {} }]), []);
});
