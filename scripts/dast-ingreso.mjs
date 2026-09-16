#!/usr/bin/env node
/**
 * DAST del ingreso — conduce la aplicación REAL con una sesión REAL.
 *
 * ──────────────────────────────────────────────────── POR QUÉ ASÍ Y NO CON GOOGLE
 *
 * Google rechaza los navegadores instrumentados, y automatizar la cuenta del
 * dueño no es aceptable. Pero la parte del flujo que falla NO es el intercambio
 * con Google: es lo que ocurre DESPUÉS, cuando la aplicación arranca con una
 * sesión sin contexto activo y auto-activa. Eso se puede provocar entero
 * sembrando una sesión legítima en `vt_session` —la misma tabla y el mismo hash
 * que escribe `SessionService.createSession`— y poniendo su cookie en el
 * navegador.
 *
 * No es un mock: la sesión es real, la cookie es real, la API es la que corre, y
 * la rotación de sid que provoca el fallo ocurre de verdad. Lo único que se
 * salta es la pantalla de Google, que no es donde está el defecto.
 *
 * ────────────────────────────────────────────────────────────── QUÉ SE MIDE
 *
 *  1. ¿Rebota a `/login?reason=expirada`? Ése era el bucle.
 *  2. ¿Queda algún error visible en pantalla —«No se pudieron cargar…»—?
 *     Ése es el defecto que el primer arreglo dejaba abierto: sin expulsión,
 *     pero con la pantalla rota.
 *  3. ¿Se reintentaron las peticiones que cogieron la rotación a medias?
 *
 * Uso:  node scripts/dast-ingreso.mjs
 */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";

const exigir = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { chromium } = exigir("@playwright/test");

const WEB = process.env.VT_WEB ?? "http://localhost:3000";
const IDENTIDAD = "00000000-0000-4000-8000-000000000032"; // Rodrigo Pérez, 1 contexto
const lineas = [];
const di = (t) => {
  console.log(t);
  lineas.push(t);
};

function psql(consulta) {
  return execSync(
    `docker exec vt_postgres psql -U postgres -d vt_dev -tAF"|" -c "${consulta.replace(/"/g, '\\"')}"`,
    { encoding: "utf8", maxBuffer: 8e6 },
  ).trim();
}

// ── Sembrar una sesión legítima (mismo hash que SessionService) ─────────────
const sid = randomBytes(32).toString("hex");
const hash = createHash("sha256").update(sid, "utf8").digest("hex");
psql(
  `INSERT INTO vt_session (sid_hash, vt_identity_id, idle_expires_at, absolute_expires_at) ` +
    `VALUES ('${hash}','${IDENTIDAD}', now()+interval '1 hour', now()+interval '12 hours')`,
);

di("# DAST del ingreso");
di("");
di("Sesión sembrada en `vt_session` para una identidad con **1 contexto y sin");
di("contexto activo** — el estado exacto que dispara la auto-activación.");
di("");

const navegador = await chromium.launch({ headless: true });
const contexto = await navegador.newContext();
await contexto.addCookies([
  { name: "vt_sid", value: sid, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
]);
const pagina = await contexto.newPage();

const peticiones = [];
pagina.on("response", async (res) => {
  const u = res.url();
  if (!u.includes("/api/v1/")) return;
  peticiones.push({
    ruta: u.replace(/^https?:\/\/[^/]+/, ""),
    estado: res.status(),
    metodo: res.request().method(),
  });
});

const consola = [];
pagina.on("console", (m) => {
  if (m.type() === "error") consola.push(m.text().slice(0, 160));
});

await pagina.goto(WEB + "/mi-trabajo", { waitUntil: "domcontentloaded" });
// Tiempo para que la auto-activación rote, y para que los reintentos ocurran.
await pagina.waitForTimeout(6000);

const urlFinal = pagina.url();
const textoPantalla = await pagina.evaluate(() => document.body.innerText);

// ── 1. ¿Rebotó? ────────────────────────────────────────────────────────────
di("## 1 · ¿Rebotó a la puerta de acceso?");
di("");
const reboto = urlFinal.includes("/login");
di(reboto ? "**SÍ — " + urlFinal + "**" : "NO. URL final: `" + urlFinal + "`");

// ── 2. ¿Errores visibles? ──────────────────────────────────────────────────
di("");
di("## 2 · ¿Errores visibles en pantalla?");
di("");
const SENALES = [
  "No se pudieron cargar",
  "No se pudo cargar",
  "no se pudo",
  "Vuelve a ingresar",
  "sesión caducó",
  "Error",
];
const encontrados = SENALES.filter((s) => textoPantalla.toLowerCase().includes(s.toLowerCase()));
di(
  encontrados.length
    ? "**SÍ:** " + encontrados.map((e) => "`" + e + "`").join(", ")
    : "Ninguno. La pantalla cargó sus datos.",
);

// ── 3. El tráfico ──────────────────────────────────────────────────────────
di("");
di("## 3 · Peticiones a la API");
di("");
di("| método | ruta | estado |");
di("|---|---|---|");
for (const p of peticiones) di("| " + p.metodo + " | `" + p.ruta + "` | " + p.estado + " |");

const activaciones = peticiones.filter((p) => p.ruta.includes("actions/activate"));
const cuatroCeroUno = peticiones.filter((p) => p.estado === 401);
const repetidas = peticiones.filter(
  (p, i) => peticiones.findIndex((q) => q.ruta === p.ruta && q.metodo === p.metodo) !== i,
);

di("");
di("- Activaciones de contexto: **" + activaciones.length + "** (antes del arreglo: 2)");
di("- Respuestas 401: **" + cuatroCeroUno.length + "**");
di("- Peticiones repetidas (reintentos): **" + repetidas.length + "**");

di("");
di("## 4 · Errores de consola");
di("");
di("```");
di(consola.join("\n") || "(ninguno)");
di("```");

// ── Veredicto ──────────────────────────────────────────────────────────────
di("");
di("## Veredicto");
di("");
if (reboto) {
  di("**FALLA.** Sigue expulsando a la puerta de acceso.");
} else if (encontrados.length) {
  di("**FALLA PARCIAL.** No expulsa, pero deja errores pintados en la pantalla:");
  di("es el defecto que el primer arreglo no cerraba.");
} else if (activaciones.length > 1) {
  di("**FALLA PARCIAL.** No expulsa y no hay errores, pero la activación sigue");
  di("disparándose " + activaciones.length + " veces: el candado de StrictMode no cerró.");
} else {
  di("**PASA.** Una sola activación, sin rebote y sin errores en pantalla.");
}

di("");
di("### Estado de la sesión en la base tras la prueba");
di("");
di("```");
di(
  psql(
    "SELECT created_at, coalesce(revoked_reason,'(viva)'), (absolute_expires_at>now()) " +
      "FROM vt_session WHERE created_at > now() - interval '3 minutes' ORDER BY created_at",
  ) || "(ninguna)",
);
di("```");

await navegador.close();
mkdirSync("reports", { recursive: true });
writeFileSync("reports/dast-ingreso.md", lineas.join("\n") + "\n", "utf8");
console.log("\n  Informe en reports/dast-ingreso.md");
