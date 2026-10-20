// Pruebas del juicio del humo autenticado (#67). No abren red: miden las
// funciones puras, por los dos lados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, readdirSync } from "node:fs";
import {
  comprobarSesion,
  dentroDelRepo,
  elegirCampo,
  filasPara,
  indistinguible,
  juzgar,
  leerCookie,
  listaEsperada,
} from "../smoke-prod-burp-set.mjs";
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

test("la sesión: una cookie de otro rol, de otro tipo o sin plataforma no mide este rol (#348)", () => {
  const gore = { role: "gestor_regional", organizationKind: "estado", platformAdmin: false };
  const sesion = (role, organizationKind, platformAdmin = false) => ({
    platformAdmin,
    activeContext: role ? { role, organizationKind } : null,
  });
  assert.equal(comprobarSesion(gore, sesion("gestor_regional", "estado")), null);
  assert.match(comprobarSesion(gore, sesion("gestor_regional", "operador")), /tipo=operador/);
  assert.match(comprobarSesion(gore, sesion("gestor_institucional", "estado")), /rol=gestor_institucional/);
  assert.match(comprobarSesion(gore, sesion("gestor_regional", "estado", true)), /platformAdmin/);
  const plataforma = { platformAdmin: true, contexto: true };
  assert.equal(comprobarSesion(plataforma, sesion("representante_empresarial", "empresa", true)), null);
  assert.match(comprobarSesion(plataforma, sesion(null, null, true)), /sin contexto/);
  assert.match(comprobarSesion(plataforma, sesion("representante_empresarial", "empresa")), /platformAdmin/);
  assert.match(comprobarSesion(gore, { estado: 429 }), /respondió 429/);
});

test("el aislamiento: un 404 con otro código o mensaje que el de una inexistente es distinguible (#348)", () => {
  const no = (code, message, correlationId) => JSON.stringify({ error: { code, message, correlationId } });
  const inexistente = { status: 404, cuerpo: no("VT_NOT_FOUND", "La necesidad no existe o no está disponible.", "a") };
  assert.equal(
    indistinguible({ status: 404, cuerpo: no("VT_NOT_FOUND", "La necesidad no existe o no está disponible.", "b") }, inexistente),
    null,
  );
  assert.match(indistinguible({ status: 404, cuerpo: no("VT_NOT_FOUND", "No tienes acceso.", "b") }, inexistente), /ajena/);
  assert.match(indistinguible({ status: 403, cuerpo: no("VT_AUTH_FORBIDDEN", "x", "b") }, inexistente), /403/);
});

test("el set: cada fila dice qué espera cada rol, cada rol declara su sesión y cada aislamiento su control (#348)", () => {
  const set = JSON.parse(readFileSync(join(RAIZ, "docs/api/smoke-prod-burp-set.json"), "utf8"));
  const roles = set.roles_exigidos;
  for (const f of [...set.core_vs01, ...set.diseno_skew_404, ...set.web_main]) {
    for (const rol of roles) {
      assert.ok(Array.isArray(f.por_rol?.[rol]) && f.por_rol[rol].length > 0, `${f.method} ${f.path} sin por_rol de ${rol}`);
      assert.ok(!f.por_rol[rol].includes(401), `${f.method} ${f.path}: un 401 no mide el producto`);
    }
  }
  for (const rol of roles) assert.ok(set.sesiones?.[rol], `sin sesión declarada para ${rol}`);
  for (const rol of roles) {
    const suyas = set.aislamiento.filter((f) => f.rol === rol);
    assert.ok(suyas.length >= 1, `${rol} sin fila de aislamiento`);
    for (const f of suyas) {
      assert.deepEqual(f.por_rol[rol], [404]);
      assert.ok(f.control_inexistente && f.control_inexistente !== f.path, `${f.path} sin control inexistente`);
    }
  }
});

test("un 429 falla y se nombra como límite de peticiones, no como fallo del producto (#348)", () => {
  const v = juzgar(fila, "esperado_tras_redeploy", { status: 429, ...json({ error: { code: "VT_RATE_LIMITED" } }) });
  assert.equal(v.ok, false);
  assert.match(v.motivo, /límite de peticiones/);
});
