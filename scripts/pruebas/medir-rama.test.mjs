// #383: medir-rama mide en árbol y base desechables. Lo que no puede romperse sin que nadie lo vea.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { comprobarNombre, entornoDeLaBase } from "../medir-rama-base.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUION = readFileSync(join(RAIZ, "scripts", "medir-rama.sh"), "utf8");

test("sólo opera sobre bases vt_e2e_mr_…: nunca la de uso ni la de pnpm e2e", () => {
  assert.equal(comprobarNombre("vt_e2e_mr_20261015_1"), "vt_e2e_mr_20261015_1");
  for (const ajena of ["vt", "vt_dev", "vt_e2e", "vt_e2e_main", "postgres", "vt_e2e_mr_; DROP DATABASE vt", "", undefined]) {
    assert.throws(() => comprobarNombre(ajena), /no es una base de medir-rama/, String(ajena));
  }
});

test("las URLs de la suite apuntan a la base desechable aunque el entorno traiga otras", () => {
  const { variables } = entornoDeLaBase("vt_e2e_mr_x", {
    DATABASE_URL: "postgresql://u:p@produccion:5432/vt",
    DATABASE_MIGRATION_URL: "postgresql://u:p@produccion:5432/vt",
    POSTGRES_URL: "postgresql://u:p@otra:5432/railway",
  });
  assert.match(variables.DATABASE_URL, /@127\.0\.0\.1:55432\/vt_e2e_mr_x$/);
  assert.match(variables.DATABASE_MIGRATION_URL, /@127\.0\.0\.1:55432\/vt_e2e_mr_x$/);
  assert.equal(variables.POSTGRES_URL, undefined);
});

test("el guion toma el candado de suite, limpia en el trap y corre con entorno limpio", () => {
  assert.match(GUION, /^set -euo pipefail$/m);
  assert.match(GUION, /candado-suite\.mjs" medir-rama --/);
  assert.match(GUION, /^trap limpiar EXIT$/m);
  assert.match(GUION, /medir-rama-base\.mjs" borrar "\$BASE"/);
  assert.match(GUION, /worktree remove --force "\$APARTE"/);
  assert.match(GUION, /LIMPIO=\(env -i /);
  // El preflight va antes de crear árbol o base: con NO LISTO no queda nada.
  assert.ok(GUION.indexOf("preflight-entorno.mjs") < GUION.indexOf("git worktree add"));
});

test("el guion no integra ni empuja", () => {
  const ordenes = GUION.split("\n").filter((l) => !l.trimStart().startsWith("#"));
  for (const prohibida of [/\bgit\b.*\bpush\b/, /\bgit\b.*\bmerge\b/, /\bgit\b.*\breset\b/, /\bgit\b.*\bcheckout\b/]) {
    assert.ok(!ordenes.some((l) => prohibida.test(l)), String(prohibida));
  }
});

test("una suite que sale 0 sin imprimir cuántas corrieron no cuenta como verde", () => {
  assert.match(GUION, /salió 0 pero no imprimió cuántas corrieron/);
});
