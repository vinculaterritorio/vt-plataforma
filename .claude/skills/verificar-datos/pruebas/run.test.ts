/**
 * El orquestador, por su código de salida: es lo que leerá la puerta cuando
 * D1-4 la cablee. 0 = todo verde · 1 = algo rojo o sin medir · 2 = sin base.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { DIR_SKILL } from "../scripts/lib.ts";
import { baseDePrueba, NEED_ORG_1 } from "./_apoyo.ts";

const correr = (args: string[], env: NodeJS.ProcessEnv) =>
  spawnSync(process.execPath, [join(DIR_SKILL, "scripts", "run.ts"), ...args, "--sin-reporte"], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });

test("run · sin base, todo NO MEDIDO y salida 2", () => {
  const r = correr(["--criterios", "V-01,V-03"], { VD_BASE: "vd_base_que_no_existe" });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout, /NO MEDIDO V-01/);
});

test("run · un criterio desconocido no se ignora: salida 2", () => {
  const r = correr(["--criterios", "V-99"], {});
  assert.equal(r.status, 2);
  assert.match(r.stderr, /desconocidos: V-99/);
});

test("run · lo pedido en verde, salida 0; con un defecto, salida 1", async () => {
  const limpia = await baseDePrueba();
  const rota = await baseDePrueba(`UPDATE need SET status = 'converted' WHERE id = '${NEED_ORG_1}';`);
  try {
    const verde = correr(["--criterios", "V-01,V-03"], { VD_BASE: limpia.conexion.base });
    assert.equal(verde.status, 0, verde.stdout + verde.stderr);
    const rojo = correr(["--criterios", "V-01,V-03"], { VD_BASE: rota.conexion.base });
    assert.equal(rojo.status, 1, rojo.stdout + rojo.stderr);
  } finally {
    await limpia.borrar();
    await rota.borrar();
  }
});

test("run · un criterio NO MEDIDO impide el verde: salida 1", async () => {
  const limpia = await baseDePrueba();
  try {
    // V-04 es NO MEDIDO sin esquema analytics.
    const r = correr(["--criterios", "V-01,V-04"], { VD_BASE: limpia.conexion.base });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /Veredicto: ROJO/);
  } finally {
    await limpia.borrar();
  }
});
