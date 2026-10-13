// Pruebas del juicio del humo autenticado (#67). No abren red: miden las
// funciones puras, por los dos lados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dentroDelRepo, elegirCampo, juzgar, leerCookie } from "../smoke-prod-burp-set.mjs";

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
