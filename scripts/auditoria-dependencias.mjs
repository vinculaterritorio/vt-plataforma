#!/usr/bin/env node
/**
 * Auditoría de dependencias de la puerta local — #319.
 *
 * `pnpm audit --audit-level=high`, más lo que ese comando calla: qué avisos se
 * están IGNORANDO, por qué y hasta cuándo. Un aviso ignorado es un riesgo
 * aceptado, no un arreglo; por eso cada uno lleva motivo y fecha de revisión en
 * `gobernanza/RIESGOS_ACEPTADOS.json`, y este paso FALLA cuando:
 *
 *   · `package.json` ignora un aviso que no está en ese registro, o al revés;
 *   · la fecha de revisión de alguno ya pasó.
 *
 * Así el paso no puede quedarse verde para siempre por un aviso que nadie
 * volvió a mirar, que es el defecto contrario al de #319 (un rojo fijo que tapó
 * avisos nuevos dos veces: #340 y `sharp`).
 */
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const raiz = new URL("..", import.meta.url);
const paquete = JSON.parse(readFileSync(new URL("package.json", raiz), "utf8"));
const registro = JSON.parse(readFileSync(new URL("gobernanza/RIESGOS_ACEPTADOS.json", raiz), "utf8"));

const ignorados = [...(paquete.pnpm?.auditConfig?.ignoreGhsas ?? [])].sort();
const aceptados = registro.avisos ?? [];
const hoy = (process.env.VT_AUDITORIA_HOY ?? new Date().toISOString().slice(0, 10));
let fallos = 0;

const registrados = aceptados.map((a) => a.ghsa).sort();
if (JSON.stringify(ignorados) !== JSON.stringify(registrados)) {
  console.error(`✗ package.json ignora [${ignorados.join(", ")}] y el registro acepta [${registrados.join(", ")}]: tienen que coincidir.`);
  fallos++;
}
for (const a of aceptados) {
  const vencido = !/^\d{4}-\d{2}-\d{2}$/.test(a.revisar ?? "") || a.revisar < hoy;
  console.log(`${vencido ? "✗" : "~"} riesgo aceptado ${a.ghsa} (${a.paquete}), revisar el ${a.revisar}: ${a.motivo}`);
  if (vencido) {
    console.error(`  la fecha de revisión de ${a.ghsa} ya pasó: vuelve a decidir (#${a.issue}) antes de seguir ignorándolo.`);
    fallos++;
  }
}
console.log(`avisos ignorados: ${ignorados.length}`);

const r = spawnSync("pnpm", ["audit", "--audit-level=high"], { stdio: "inherit", shell: process.platform === "win32" });
process.exit(r.status !== 0 || fallos > 0 ? 1 : 0);
