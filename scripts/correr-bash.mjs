#!/usr/bin/env node
/**
 * Lanza un script .sh con un bash de verdad, tambien en Windows.
 *
 * Por que existe: `"verify": "bash scripts/verify.sh"` no basta. pnpm ejecuta
 * los scripts por `cmd.exe`, y en una instalacion normal de Windows el unico
 * `bash` del PATH es `C:\Windows\System32\bash.exe` — el lanzador de WSL, que
 * sin distro instalada muere con `execvpe(/bin/bash) failed`. El bash util, el
 * de Git for Windows, NO esta en el PATH.
 *
 * Asi que la puerta local-first no arrancaba con el comando publicado: ni
 * `pnpm verify`, ni `pnpm verify:quick`, ni `pnpm gate`. Ver #146.
 *
 * Uso:  node scripts/correr-bash.mjs scripts/verify.sh --rapido
 * Salida de emergencia: VT_BASH=/ruta/a/bash
 */
import { spawnSync, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const argumentos = process.argv.slice(2);
if (argumentos.length === 0) {
  console.error("correr-bash: falta el script a ejecutar.");
  process.exit(2);
}

/** Los dos bash de Windows que NO son bash: el relay de WSL y su alias de Store. */
const BARRA = String.fromCharCode(92);
const IMPOSTORES = [BARRA + "system32" + BARRA, BARRA + "windowsapps" + BARRA];

function utilizable(ruta) {
  if (!ruta) return false;
  const normal = ruta.toLowerCase();
  if (IMPOSTORES.some((impostor) => normal.includes(impostor))) return false;
  return existsSync(ruta);
}

function* candidatos() {
  if (process.env.VT_BASH) yield process.env.VT_BASH;
  // Git Bash exporta SHELL; cmd.exe no.
  if (process.env.SHELL) yield process.env.SHELL;
  // Deducir la raiz de Git for Windows desde donde el propio git guarda sus ordenes.
  try {
    const exec = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
    const raiz = exec.split(/\/mingw(?:32|64)\//i)[0];
    if (raiz && raiz !== exec) {
      yield `${raiz}/bin/bash.exe`;
      yield `${raiz}/usr/bin/bash.exe`;
    }
  } catch {
    // git no esta en el PATH: seguimos con las rutas fijas.
  }
  yield "C:/Program Files/Git/bin/bash.exe";
  yield "C:/Program Files (x86)/Git/bin/bash.exe";
}

function resolverBash() {
  if (process.platform !== "win32") return "bash";
  for (const ruta of candidatos()) if (utilizable(ruta)) return ruta;
  return null;
}

const bash = resolverBash();
if (!bash) {
  console.error(
    [
      "correr-bash: no hay un bash utilizable en esta maquina.",
      "",
      "El `bash` del PATH de Windows es el lanzador de WSL, no sirve para los",
      "scripts del repositorio. Instala Git for Windows (trae Git Bash) o",
      `apunta a uno con:  set VT_BASH=C:${BARRA}ruta${BARRA}a${BARRA}bash.exe`,
    ].join("\n"),
  );
  process.exit(127);
}

const resultado = spawnSync(bash, argumentos, { stdio: "inherit", windowsHide: true });
if (resultado.error) {
  console.error(`correr-bash: no se pudo ejecutar ${bash}: ${resultado.error.message}`);
  process.exit(127);
}
if (resultado.signal) {
  console.error(`correr-bash: ${argumentos[0]} terminado por señal ${resultado.signal}`);
  process.exit(1);
}
process.exit(resultado.status ?? 1);
