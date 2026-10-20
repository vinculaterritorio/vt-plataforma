// Pruebas del juicio del humo autenticado (#67). No abren red: miden las
// funciones puras, por los dos lados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import { dentroDelRepo, elegirCampo, filasPara, juzgar, leerCookie, listaEsperada } from "../smoke-prod-burp-set.mjs";
import { denominador } from "../denominador-del-humo.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FUERA = join(RAIZ, "..", "vt-fuera-del-repo", "vt_sid.txt");
const fila = { method: "GET", path: "/api/v1/units", esperado_ahora: [404], esperado_tras_redeploy: [200, 403] };
const json = (cuerpo) => ({ tipo: "application/json; charset=utf-8", cuerpo: JSON.stringify(cuerpo) });

test("un estado esperado con JSON pasa, y trae el código de error si lo hay", () => {
  assert.equal(juzgar(fila, "esperado_tras_redeploy", { status: 200, ...json({ data: [] }) }).ok, true);
  const prohibido = juzgar(fila, "esperado_tras_redeploy", {
    status: 403,
    ...json({ error: { code: "VT_AUTH_FORBIDDEN" } }),
  });
  assert.equal(prohibido.ok, true);
  assert.equal(prohibido.codigo, "VT_AUTH_FORBIDDEN");
});

test("un estado que el set no espera falla y dice cuáles esperaba", () => {
  const v = juzgar(fila, "esperado_tras_redeploy", { status: 500, ...json({ error: { code: "VT_INTERNAL" } }) });
  assert.equal(v.ok, false);
  assert.match(v.motivo, /200\|403/);
});

test("«Cannot GET» falla aunque el set espere 404", () => {
  const v = juzgar(fila, "esperado_ahora", {
    status: 404,
    ...json({ message: "Cannot GET /api/v1/units", error: "Not Found", statusCode: 404 }),
  });
  assert.equal(v.ok, false);
  assert.match(v.motivo, /Cannot/);
});

test("HTML falla aunque el estado sea de los esperados", () => {
  const porCabecera = juzgar(fila, "esperado_tras_redeploy", {
    status: 200,
    tipo: "text/html; charset=utf-8",
    cuerpo: "<p>hola</p>",
  });
  const porCuerpo = juzgar(fila, "esperado_tras_redeploy", {
    status: 200,
    tipo: null,
    cuerpo: "<!DOCTYPE html><html></html>",
  });
  assert.equal(porCabecera.ok, false);
  assert.equal(porCuerpo.ok, false);
});

test("un 401 que el set no espera se nombra como sesión inválida, no como fallo del producto", () => {
  const v = juzgar(fila, "esperado_tras_redeploy", { status: 401, ...json({ error: { code: "VT_AUTH_REQUIRED" } }) });
  assert.equal(v.ok, false);
  assert.match(v.motivo, /sesión/);
  const conmutada = { ...fila, esperado_tras_redeploy: [400, 401, 403, 409] };
  assert.equal(juzgar(conmutada, "esperado_tras_redeploy", { status: 401, ...json({}) }).ok, true);
});

test("la columna: explícita manda; sin modo, producción compara «ahora» y lo demás «tras_redeploy»", () => {
  const prod = "https://plataforma.vinculaterritorio.cl";
  assert.equal(elegirCampo("tras_redeploy", prod, prod), "esperado_tras_redeploy");
  assert.equal(elegirCampo("ahora", "http://localhost:3000", prod), "esperado_ahora");
  assert.equal(elegirCampo(undefined, prod, prod), "esperado_ahora");
  assert.equal(elegirCampo("", "http://localhost:3000", prod), "esperado_tras_redeploy");
});

test("la cookie: se niega a leerla de dentro del repositorio", () => {
  assert.equal(dentroDelRepo(join(RAIZ, "vt_sid.txt"), RAIZ), true);
  assert.equal(dentroDelRepo(join(RAIZ, "docs", "x", "vt_sid.txt"), RAIZ), true);
  assert.equal(dentroDelRepo(FUERA, RAIZ), false);
  const v = leerCookie({ VT_SID_FILE: join(RAIZ, "vt_sid.txt") }, { leer: () => "abc", raiz: RAIZ });
  assert.match(v.error, /dentro del repositorio/);
});

test("la cookie: tolera lo que deja el Bloc de notas y nunca devuelve una vacía", () => {
  const leer = (texto) => leerCookie({ VT_SID_FILE: FUERA }, { leer: () => texto, raiz: RAIZ });
  assert.equal(leer("\uFEFFabc-123\r\n").sid, "abc-123");
  assert.equal(leer("vt_sid=abc-123; Path=/; HttpOnly").sid, "abc-123");
  assert.match(leer("   \r\n").error, /falta la cookie/);
  assert.match(leer("abc 123").error, /espacios/);
  assert.match(leerCookie({}, { raiz: RAIZ }).error, /falta la cookie/);
  assert.equal(leerCookie({ VT_SID: " abc-123 " }, { raiz: RAIZ }).sid, "abc-123");
  const ilegible = leerCookie(
    { VT_SID_FILE: FUERA },
    {
      leer: () => {
        throw new Error("ENOENT");
      },
      raiz: RAIZ,
    },
  );
  assert.match(ilegible.error, /no se pudo leer/);
});

test("con rol, un 200 donde ese rol debía 403 falla, y el 403 pasa", () => {
  const estricta = {
    ...fila,
    por_rol: { representante_empresarial: [403], administracion_plataforma: [200] },
  };
  const deMas = juzgar(estricta, "esperado_tras_redeploy", { status: 200, ...json({}) }, "representante_empresarial");
  assert.equal(deMas.ok, false);
  assert.match(deMas.motivo, /403/);
  const justo = juzgar(estricta, "esperado_tras_redeploy", { status: 403, ...json({}) }, "representante_empresarial");
  assert.equal(justo.ok, true);
  assert.deepEqual(listaEsperada(estricta, "esperado_tras_redeploy", "administracion_plataforma"), [200]);
  assert.deepEqual(listaEsperada(fila, "esperado_tras_redeploy"), [200, 403]);
});

test("el aislamiento de un rol no se le sondea a otro", () => {
  const set = {
    core_vs01: [fila],
    diseno_skew_404: [],
    aislamiento: [
      { rol: "representante_empresarial", method: "GET", path: "/api/v1/needs/ajena", esperado_tras_redeploy: [404] },
      { rol: "administracion_plataforma", method: "GET", path: "/api/v1/needs/otra", esperado_tras_redeploy: [404] },
    ],
  };
  const deLaEmpresa = filasPara(set, "representante_empresarial").map((f) => f.path);
  assert.deepEqual(deLaEmpresa, ["/api/v1/units", "/api/v1/needs/ajena"]);
});

test("el denominador escrito coincide con un recuento de los servicios", () => {
  const set = JSON.parse(readFileSync(join(RAIZ, "docs/api/smoke-prod-burp-set.json"), "utf8"));
  const dir = join(RAIZ, "apps/web/src/services");
  const textos = readdirSync(dir)
    .filter((nombre) => nombre.endsWith(".ts"))
    .map((nombre) => readFileSync(join(dir, nombre), "utf8"));
  const filas = [...set.core_vs01, ...set.diseno_skew_404, ...set.web_main, ...set.aislamiento];
  const d = denominador({ textos, filas });
  assert.equal(set.denominador.rutas_distintas_que_llama_la_web, d.rutasDistintasQueLlamaLaWeb);
  assert.equal(set.denominador.cubiertas, d.cubiertas);
  assert.equal(set.denominador.sin_cubrir, d.sinCubrir.length);
  assert.equal(set.roles_exigidos.length, 5);
  const red = set.web_main.find((f) => f.path === "/api/v1/network/by-region");
  assert.deepEqual(red.por_rol.representante_empresarial, [403]);
  assert.deepEqual(red.por_rol.gestor_regional_gore, [200]);
  assert.deepEqual(red.por_rol.administracion_plataforma, [200]);
});
