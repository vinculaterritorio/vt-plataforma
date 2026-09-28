#!/usr/bin/env node
// Issue #235 — N corridas de la suite UI (packages/ui) en paralelo con la de
// apps/web, para medir el auto-dismiss del Toast bajo carga.
//
// Uso (desde la raíz del repositorio):
//   node gobernanza/evidencia/toast-235-20260928/repetir-ui-con-web.mjs <N> <dir-salida>
//
// Cada corrida arranca `pnpm --dir apps/web test` y `pnpm --dir packages/ui test`
// a la vez y espera a ambas. Escribe un log por suite y corrida en <dir-salida>
// y una línea por corrida en stdout. Una corrida UI sin línea «Tests» no midió
// nada y cuenta como fallo. Sale con 1 si hubo algún fallo UI.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const n = Number(process.argv[2]);
const out = process.argv[3];
if (!Number.isInteger(n) || n < 1 || !out) {
  console.error("uso: repetir-ui-con-web.mjs <N> <dir-salida>");
  process.exit(2);
}
mkdirSync(out, { recursive: true });

function correr(dir) {
  return new Promise((resolve) => {
    const hijo = spawn("pnpm", ["--dir", dir, "test"], {
      shell: process.platform === "win32",
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
    });
    let log = "";
    hijo.stdout.on("data", (d) => (log += d));
    hijo.stderr.on("data", (d) => (log += d));
    hijo.on("close", (rc) => resolve({ rc: rc ?? 1, log }));
  });
}

const recuento = (log) =>
  (log.match(/^\s+Tests\s+.*$/m)?.[0] ?? "").trim().replace(/\s+/g, " ");

let ok = 0;
let ko = 0;
let webKo = 0;
for (let i = 1; i <= n; i++) {
  const [web, ui] = await Promise.all([
    correr("apps/web"),
    correr("packages/ui"),
  ]);
  writeFileSync(join(out, `web-${i}.log`), web.log);
  writeFileSync(join(out, `ui-${i}.log`), ui.log);
  const tests = recuento(ui.log);
  if (ui.rc === 0 && tests) ok++;
  else ko++;
  if (web.rc !== 0) webKo++;
  console.log(
    `corrida ${i} ui_rc=${ui.rc} web_rc=${web.rc} ui: ${tests || "SIN RECUENTO"} | web: ${recuento(web.log) || "SIN RECUENTO"}`,
  );
}
console.log(`RESUMEN: ui_ok=${ok} ui_fallos=${ko} web_fallos=${webKo} de ${n}`);
process.exit(ko === 0 ? 0 : 1);
