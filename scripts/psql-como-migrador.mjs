#!/usr/bin/env node
/**
 * `psql` como `vt_migrator`, para `scripts/migrar.mjs` (variable PSQL_BIN).
 *
 * Se entra como superusuario y se fija `role = vt_migrator` para toda la sesión
 * (PGOPTIONS): `current_user` es el migrador, sus permisos son los suyos y lo
 * que cree queda a su nombre. Es el mismo mecanismo en la copia y en producción,
 * que es lo que exige el runbook («exactamente como se piensa aplicar»).
 *
 *   VT_DESTINO=copia:<base>   →  docker exec en vt_postgres (instancia local)
 *   VT_DESTINO=produccion     →  ssh vt-pg, base `vt` (nunca `railway`)
 *
 * No recibe ni imprime ninguna contraseña. La entrada estándar pasa tal cual.
 */
import { spawnSync } from "node:child_process";

const destino = process.env.VT_DESTINO ?? "";
const args = process.argv.slice(2);
const comilla = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

let orden;
let argv;
if (/^copia:[a-z0-9_]+$/.test(destino)) {
  const base = destino.slice("copia:".length);
  if (base === "vt") {
    console.error("psql-como-migrador: la copia no puede ser la base `vt` del stack.");
    process.exit(2);
  }
  orden = "docker";
  argv = ["exec", "-i", "-e", "PGOPTIONS=-c role=vt_migrator", "vt_postgres", "psql", "-U", "postgres", "-d", base, "-X", ...args];
} else if (destino === "produccion") {
  orden = "ssh";
  const remoto = `PGOPTIONS='-c role=vt_migrator' psql "\${DATABASE_URL%/*}/vt" -X ${args.map(comilla).join(" ")}`;
  argv = ["-o", "BatchMode=yes", "vt-pg", remoto];
} else {
  console.error("psql-como-migrador: falta VT_DESTINO=copia:<base> o VT_DESTINO=produccion.");
  process.exit(2);
}

const r = spawnSync(orden, argv, { stdio: "inherit" });
process.exit(r.status ?? 1);
