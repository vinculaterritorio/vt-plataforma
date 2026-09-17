#!/usr/bin/env node
/**
 * Reproduce el fallo de /admin/users y captura la EXCEPCIÓN real.
 *
 * `app/error.tsx` —la frontera de error de Next— no imprime el mensaje en
 * pantalla a propósito: CLAUDE.md prohíbe enseñar trazas, y el mensaje de una
 * excepción puede traer datos de otra organización. Eso está bien para quien usa
 * el producto y deja ciego a quien depura.
 *
 * Pero la propia frontera hace `console.error('Error de ruta:', …)`. Esto abre la
 * pantalla con una sesión acuñada y recoge esa línea, que es la única que dice
 * qué se rompió de verdad.
 *
 * Uso:  node scripts/repro-admin-users.mjs <sid> [ruta]
 */
import { createRequire } from "node:module";
const exigir = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { chromium } = exigir("@playwright/test");

const SID = process.argv[2];
const RUTA = process.argv[3] ?? "/admin/users";
const WEB = process.env.VT_WEB ?? "http://localhost:3000";
if (!SID) {
  console.error("falta el sid: node scripts/repro-admin-users.mjs <sid> [ruta]");
  process.exit(2);
}

const navegador = await chromium.launch({ headless: true });
const contexto = await navegador.newContext();
await contexto.addCookies([
  { name: "vt_sid", value: SID, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
]);
const pagina = await contexto.newPage();

const consola = [];
const fallos = [];
pagina.on("console", (m) => {
  if (m.type() === "error" || m.text().includes("Error de ruta")) consola.push(m.text());
});
pagina.on("pageerror", (e) => fallos.push(e.message + "\n" + String(e.stack ?? "").split("\n").slice(0, 6).join("\n")));

const peticiones = [];
pagina.on("response", (r) => {
  if (r.url().includes("/api/v1/")) {
    peticiones.push(r.status() + "  " + r.url().replace(/^https?:\/\/[^/]+/, ""));
  }
});

await pagina.goto(WEB + RUTA, { waitUntil: "domcontentloaded" });
await pagina.waitForTimeout(5000);

const texto = await pagina.evaluate(() => document.body.innerText);

console.log("## Peticiones al API");
console.log(peticiones.map((p) => "  " + p).join("\n") || "  (ninguna)");

console.log("");
console.log("## ¿Saltó la frontera de error?");
const reventó = texto.includes("No pudimos cargar esta pantalla");
console.log("  " + (reventó ? "SÍ — la pantalla reventó al renderizar" : "no"));

console.log("");
console.log("## Excepciones no capturadas (pageerror)");
console.log(fallos.map((f) => "  " + f.replace(/\n/g, "\n  ")).join("\n\n") || "  (ninguna)");

console.log("");
console.log("## Consola de errores (incluye el 'Error de ruta' de error.tsx)");
console.log(consola.slice(0, 12).map((c) => "  " + c.slice(0, 300)).join("\n") || "  (ninguna)");

console.log("");
console.log("## Primeras líneas de la pantalla");
console.log(texto.split("\n").filter(Boolean).slice(0, 12).map((l) => "  " + l).join("\n"));

await navegador.close();
