// Pruebas del juicio del humo autenticado (#67). No abren red: miden las
// funciones puras, por los dos lados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dentroDelRepo, elegirCampo, esperadosPorPerfil, ejecutarMatriz, juzgar, leerCookie, medirCobertura, validarMatriz, validarPerfil } from "../smoke-prod-burp-set.mjs";
import { readFileSync } from "node:fs";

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

test("un 401 nunca acredita autorización aunque el set lo espere", () => {
  const v = juzgar(fila, "esperado_tras_redeploy", { status: 401, ...json({ error: { code: "VT_AUTH_REQUIRED" } }) });
  assert.equal(v.ok, false);
  assert.match(v.motivo, /sesión/);
  const conmutada = { ...fila, esperado_tras_redeploy: [400, 401, 403, 409] };
  assert.equal(juzgar(conmutada, "esperado_tras_redeploy", { status: 401, ...json({}) }).ok, false);
  assert.equal(juzgar(fila, "esperado_tras_redeploy", { status: 401, ...json({}) }).noMedido, true);
});

test("cada perfil tiene una expectativa exclusiva respaldada por su grupo de política", () => {
  const perfiles = [
    { id: "universidad_gestora", expectedContext: { organizationKind: "universidad", role: "gestor_institucional" }, platformAdmin: false, expectedByPolicy: { platform_admin: [403] } },
    { id: "platform_admin", expectedContext: null, platformAdmin: true, expectedByPolicy: { platform_admin: [200] } },
  ];
  const admin = { ...fila, policy_group: "platform_admin" };
  assert.deepEqual(esperadosPorPerfil(admin, "universidad_gestora", perfiles), [403]);
  assert.deepEqual(esperadosPorPerfil(admin, "platform_admin", perfiles), [200]);
  assert.equal(esperadosPorPerfil(admin, "perfil_ausente", perfiles), null);
  assert.equal(validarPerfil("platform_admin", { platformAdmin: true, activeContext: null }, perfiles), "");
  assert.match(validarPerfil("platform_admin", { platformAdmin: false, activeContext: null }, perfiles), /tipo de cuenta/);
});

test("la cobertura usa operaciones web únicas, no filas ni repeticiones por perfil", () => {
  const set = JSON.parse(readFileSync(join(RAIZ, "docs", "api", "smoke-prod-burp-set.json"), "utf8"));
  const m = medirCobertura(set);
  assert.equal(m.ilegibles.length, 0);
  assert.equal(m.operacionesWeb, 186);
  assert.equal(m.filasSet, 28);
  assert.ok(m.operacionesCubiertas < m.operacionesWeb);
  assert.ok(m.operacionesPendientes.includes("PATCH /capabilities/*"));
  assert.ok(m.operacionesPendientes.includes("GET /challenges/*"));
});

test("todas las filas existentes tienen expectativas HTTP exactas para los cinco perfiles", () => {
  const set = JSON.parse(readFileSync(join(RAIZ, "docs", "api", "smoke-prod-burp-set.json"), "utf8"));
  assert.deepEqual(set.smoke_profiles.map((p) => p.id), [
    "universidad_gestora", "empresa_representante", "st_regional", "gore_regional", "platform_admin",
  ]);
  for (const f of [...set.core_vs01, ...set.diseno_skew_404]) {
    assert.ok(f.policy_group, `${f.method} ${f.path} debe declarar grupo de política`);
    for (const perfil of set.smoke_profiles) {
      const esperados = esperadosPorPerfil(f, perfil.id, set.smoke_profiles);
      assert.equal(esperados?.length, 1, `${perfil.id} · ${f.method} ${f.path} debe esperar un único estado`);
      assert.ok(!esperados.includes(401));
    }
  }
});

test("la matriz completa no admite una sola cookie ni hereda una sesión genérica", () => {
  const perfiles = ["universidad_gestora", "empresa_representante", "st_regional", "gore_regional", "platform_admin"].map((id) => ({ id }));
  const env = { VT_SID_FILE: FUERA, VT_SID: "secreto" };
  assert.match(validarMatriz(perfiles, env), /VT_SID_FILE_UNIVERSIDAD_GESTORA/);
  let llamadas = 0;
  const incompleta = ejecutarMatriz(perfiles, env, () => { llamadas += 1; return { status: 0 }; });
  assert.equal(incompleta.code, 2);
  assert.equal(llamadas, 0);
  for (const { id } of perfiles) env[`VT_SID_FILE_${id.toUpperCase()}`] = FUERA;
  assert.equal(validarMatriz(perfiles, env), "");
  const resultado = ejecutarMatriz(perfiles, env, (_bin, _args, opciones) => {
    llamadas += 1;
    assert.equal(opciones.env.VT_SID, undefined);
    assert.equal(opciones.env.VT_SID_FILE, FUERA);
    assert.ok(opciones.env.SMOKE_PROFILE);
    return { status: 0 };
  });
  assert.equal(resultado.code, 0);
  assert.equal(llamadas, 5);
  assert.equal(validarMatriz(perfiles.slice(0, 4), env), "el set debe declarar exactamente los cinco perfiles requeridos");
  const fallaPerfil = ejecutarMatriz(perfiles, env, (_bin, _args, opciones) => ({ status: opciones.env.SMOKE_PROFILE === "st_regional" ? 1 : 0 }));
  assert.equal(fallaPerfil.code, 1);
  const noMedida = ejecutarMatriz(perfiles, env, (_bin, _args, opciones) => ({ status: opciones.env.SMOKE_PROFILE === "gore_regional" ? 2 : 0 }));
  assert.equal(noMedida.code, 2);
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
