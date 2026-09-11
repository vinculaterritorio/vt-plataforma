#!/usr/bin/env node
/**
 * Smoke del set Burp/Network de prod (docs/api/smoke-prod-burp-set.json).
 *
 * Uso:
 *   $env:VT_SID="<cookie>"; node scripts/smoke-prod-burp-set.mjs
 *   $env:VT_SID="..."; $env:SMOKE_MODE="tras_redeploy"; node scripts/smoke-prod-burp-set.mjs
 *
 * Nunca imprime ni persiste la cookie. Modo por defecto: esperado_ahora (skew).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const set = JSON.parse(
  readFileSync(join(raiz, "docs/api/smoke-prod-burp-set.json"), "utf8"),
);

const sid = (process.env.VT_SID ?? "").trim();
if (!sid) {
  console.error("Falta VT_SID (cookie de sesión; no la commits).");
  process.exit(2);
}

const modo = (process.env.SMOKE_MODE ?? "ahora").trim();
const campo =
  modo === "tras_redeploy" ? "esperado_tras_redeploy" : "esperado_ahora";

const filas = [...set.core_vs01, ...set.diseno_skew_404];
let fallos = 0;

for (const fila of filas) {
  const url = `${set.base}${fila.path}`;
  const headers = {
    Accept: "application/json",
    Cookie: `vt_sid=${sid}`,
  };
  const init = {
    method: fila.method,
    headers,
    redirect: "manual",
  };
  if (fila.method !== "GET" && fila.method !== "HEAD") {
    headers["Content-Type"] = "application/json";
    init.body = "{}";
  }
  const res = await fetch(url, init);
  const ok = fila[campo].includes(res.status);
  const cuerpo = await res.text();
  let code = "";
  try {
    code = JSON.parse(cuerpo)?.error?.code ?? "";
  } catch {
    /* HTML u otro */
  }
  const marca = ok ? "OK" : "FAIL";
  if (!ok) fallos += 1;
  console.log(
    `${marca} ${fila.method} ${fila.path} → ${res.status}${code ? ` ${code}` : ""} (esperaba ${fila[campo].join("|")})`,
  );
}

console.log(
  `\nmodo=${modo} filas=${filas.length} fallos=${fallos} railway_huella=pre-diseño_hasta_redeploy`,
);
process.exit(fallos === 0 ? 0 : 1);
