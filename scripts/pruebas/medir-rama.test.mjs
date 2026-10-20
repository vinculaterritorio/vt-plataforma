// #383: medir-rama mide en árbol y base desechables. Lo que no puede romperse sin que nadie lo vea.
// Incluye los ataques del CONTRA (H1 a H4, H6, H7), que fallaban antes del arreglo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { comprobarNombre, entornoDeLaBase } from "../medir-rama-base.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUION = readFileSync(join(RAIZ, "scripts", "medir-rama.sh"), "utf8");
const MEDIR = join(RAIZ, "scripts", "medir-rama-medir.sh");

/** Corre `medir` de verdad, con una orden que imprime `salida` y sale con `codigo`. */
function medir(exige, salida, codigo = 0) {
  const guion = `
    set -euo pipefail
    source "$1"
    en_el_aparte() { :; }
    REGISTROS="$(mktemp -d)"; FALLOS=0; RESUMEN=()
    medir "prueba" "Tests|passed|skipped|Tasks" "$2" bash -c 'printf "%s\\n" "$1"; exit "$2"' _ "$3" "$4" >/dev/null
    rm -rf "$REGISTROS"
    echo "FALLOS=$FALLOS"`;
  const r = spawnSync("bash", ["-c", guion, "_", MEDIR, exige, salida, String(codigo)], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return Number(/FALLOS=(\d+)/.exec(r.stdout)[1]);
}
const VITEST = "^ *Tests +[1-9][0-9]* passed";
const PLAYWRIGHT = "^ *[1-9][0-9]* passed";
const TURBO = "Tasks: +[1-9][0-9]* successful, [1-9][0-9]* total";

test("medir: verde sólo si sale 0 Y pasó al menos una (H1, H3)", () => {
  assert.equal(medir(VITEST, " Test Files  116 passed (116)\n      Tests  1749 passed (1749)"), 0);
  assert.equal(medir(VITEST, "      Tests  2534 passed | 1 skipped (2535)"), 0);
  assert.equal(medir(VITEST, "      Tests  1749 skipped (1749)"), 1, "todo saltado no es verde");
  assert.equal(medir(VITEST, "      Tests  0 passed (0)"), 1, "cero pasadas no es verde");
  assert.equal(medir(VITEST, "nada que contar"), 1, "sale 0 sin cuenta: rojo");
  assert.equal(medir(VITEST, "      Tests  1749 passed (1749)", 1), 1, "sale 1 con cuenta: rojo");
  assert.equal(medir(VITEST, "      Tests  1 failed | 1749 passed (1750)", 1), 1);
  assert.equal(medir(PLAYWRIGHT, "  8 passed (42.4s)"), 0);
  assert.equal(medir(PLAYWRIGHT, "  8 skipped"), 1, "un spec todo saltado no es verde");
  assert.equal(medir(TURBO, " Tasks:    6 successful, 6 total"), 0);
  assert.equal(medir(TURBO, " Tasks:    0 successful, 0 total"), 1, "turbo sin tareas no es verde");
});

test("cada medición del guion exige al menos una pasada (H1)", () => {
  const llamadas = GUION.split("\n").filter((l) => /^\s*medir "/.test(l));
  assert.equal(llamadas.length, 5);
  for (const l of llamadas) assert.match(l, /\[1-9\]\[0-9\]\* (passed|successful)/, l);
});

test("sólo opera sobre bases vt_e2e_mr_…: nunca la de uso ni la de pnpm e2e", () => {
  assert.equal(comprobarNombre("vt_e2e_mr_20261015_1"), "vt_e2e_mr_20261015_1");
  for (const ajena of ["vt", "vt_dev", "vt_e2e", "vt_e2e_main", "postgres", "vt_e2e_mr_; DROP DATABASE vt", "VT_E2E_MR_X", "", undefined]) {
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

test("el ayudante de la base corre con entorno limpio y su fallo no se pierde (H6, H7)", () => {
  const llamadas = GUION.split("\n").filter((l) => l.includes("medir-rama-base.mjs") && !l.trimStart().startsWith("#"));
  assert.ok(llamadas.length >= 3);
  for (const l of llamadas) assert.match(l, /"\$\{BASICO\[@\]\}" node/, l);
  assert.doesNotMatch(GUION, /< <\(/, "sin sustitución de proceso: set -e no ve su fallo");
});

test("el árbol aparte vive fuera del repositorio (H2)", () => {
  assert.doesNotMatch(GUION, /APARTE="\$PRINCIPAL\//);
  assert.match(GUION, /APARTE="\$\(mktemp -d "\$\{TMPDIR:-\/tmp\}\//);
  assert.match(GUION, /case "\$APARTE" in "\$PRINCIPAL"\/\*\)/);
});

test("una variable heredada no basta para saltarse el candado (H4)", () => {
  const bloque = GUION.slice(GUION.indexOf("# 0. El candado"), GUION.indexOf("huella_principal()"));
  assert.match(bloque, /VT_CANDADO_SUITE_PID/);
  assert.match(bloque, /kill -0 "\$VT_CANDADO_SUITE_PID"/);
  assert.match(bloque, /dueno_del_candado/);
  assert.doesNotMatch(GUION, /VT_MEDIR_RAMA_EN_CANDADO/);
});

test("el guion limpia en el trap, va tras el preflight y no integra ni empuja", () => {
  assert.match(GUION, /^set -euo pipefail$/m);
  assert.match(GUION, /^trap limpiar EXIT$/m);
  assert.match(GUION, /medir-rama-base\.mjs" borrar "\$BASE"/);
  assert.match(GUION, /worktree remove --force "\$APARTE"/);
  assert.ok(GUION.indexOf("preflight-entorno.mjs") < GUION.indexOf("git worktree add"));
  const ordenes = GUION.split("\n").filter((l) => !l.trimStart().startsWith("#"));
  for (const prohibida of [/\bgit\b.*\bpush\b/, /\bgit\b.*\bmerge\b/, /\bgit\b.*\breset\b/, /\bgit\b.*\bcheckout\b/]) {
    assert.ok(!ordenes.some((l) => prohibida.test(l)), String(prohibida));
  }
});
