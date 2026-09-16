#!/usr/bin/env node
/**
 * Caza del 401 tras el ingreso con Google.
 *
 * ────────────────────────────────── POR QUÉ CHROME REAL Y NO PLAYWRIGHT A SECAS
 *
 * El primer intento lanzó el Chromium que trae Playwright y Google lo rechazó:
 * detecta el navegador instrumentado y no deja completar el acceso. Aquí no se
 * pelea con esa detección — se deja de provocar.
 *
 * Se arranca el Chrome REAL de la máquina con `--remote-debugging-port` y se
 * conecta por el Chrome DevTools Protocol (`connectOverCDP`). La diferencia no
 * es cosmética: Playwright no lanza ni controla el navegador, sólo se asoma al
 * mismo puerto de depuración que usa DevTools cuando lo abres tú. No se pone el
 * distintivo de automatización, así que la pantalla de Google se comporta como
 * en tu navegador de siempre. Tú haces clic; esto sólo mira y anota.
 *
 * Se usa un perfil aparte (`.chrome-diagnostico/`) para no tocar tu perfil real
 * ni exigir que cierres el Chrome que ya tengas abierto.
 *
 * ─────────────────────────────────────────────── LO QUE PLAYWRIGHT NO PUEDE VER
 *
 * En local hay DOS caminos hacia la API y sólo uno pasa por el navegador:
 *
 *   · El ingreso sale DIRECTO a `http://localhost:3001/api/v1/auth/login`,
 *     porque `rutaDeAcceso()` usa `NEXT_PUBLIC_API_BASE_URL`, que está puesta.
 *     Ese tramo SÍ se ve, y con él el `Set-Cookie` del callback.
 *   · Las llamadas de sesión salen a `/api/v1/...` RELATIVO (el apiClient usa
 *     `API_BASE = '/api/v1'`), o sea al :3000, y ahí Next las reescribe por
 *     dentro hacia `http://api:3001`. Ese segundo salto ocurre en el servidor
 *     de Next: no lo ve ningún navegador, ni con DevTools abierto.
 *
 * Por eso el informe cruza el tráfico del navegador con el log del contenedor de
 * la API y con la tabla `vt_session`. Los tres juntos dicen quién pierde la
 * cookie; cualquiera por separado, no.
 *
 * ─────────────────────────────────────────────────────────────── SOBRE SECRETOS
 *
 * NO se imprime ni un valor de cookie, ni el `code` de OAuth, ni un token. De
 * cada secreto sale si está, cuánto mide y sus cuatro primeros caracteres, que
 * es cuanto hace falta para saber si viaja y si es el mismo de un salto a otro.
 * `data/privacidad.md` §2 no admite credenciales en un log, y esto es un log que
 * alguien va a pegar en un chat.
 *
 * Uso:  node scripts/diagnostico-401-login.mjs
 */
import { createRequire } from "node:module";
import { spawn, execSync } from "node:child_process";
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { setTimeout as esperar } from "node:timers/promises";

const exigir = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { chromium } = exigir("@playwright/test");

const WEB = process.env.VT_WEB ?? "http://localhost:3000";
const PUERTO_CDP = 9222;
const PERFIL = ".chrome-diagnostico";
const INFORME = "reports/diagnostico-401.md";

const CANDIDATOS_CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  process.env.LOCALAPPDATA + "\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

const huella = (v) =>
  !v ? "(ausente)" : "presente · " + v.length + " car · empieza «" + v.slice(0, 4) + "…»";
const redactarSetCookie = (s) =>
  s.replace(/^([^=]+)=([^;]*)/, (_m, n, v) => n + "=<" + huella(v) + ">");
const resumirCookie = (s) =>
  !s ? "SIN cabecera Cookie" : s.split(";").map((c) => c.trim().split("=")[0]).join(", ");

const interesa = (url) => url.includes("localhost:3000") || url.includes("localhost:3001");
const REDACTAR_URL = /([?&](code|state|id_token|access_token)=)[^&]*/g;

const eventos = [];
const lineas = [];
const di = (t) => {
  console.log(t);
  lineas.push(t);
};

function sql(consulta) {
  try {
    return execSync(
      `docker exec vt_postgres psql -U postgres -d vt_dev -tAF"|" -c "${consulta.replace(/"/g, '\\"')}"`,
      { encoding: "utf8", maxBuffer: 8e6 },
    ).trim();
  } catch (e) {
    return "(no se pudo consultar: " + e.message.split("\n")[0] + ")";
  }
}

function escribirInforme() {
  try {
    mkdirSync("reports", { recursive: true });
    writeFileSync(INFORME, lineas.join("\n") + "\n", "utf8");
    console.log("\n  Informe escrito en " + INFORME);
  } catch (e) {
    console.error("No se pudo escribir el informe:", e.message);
  }
}

// ── 1. Arrancar el Chrome real ──────────────────────────────────────────────
const chrome = CANDIDATOS_CHROME.find((p) => p && existsSync(p));
if (!chrome) {
  console.error("No encuentro Chrome. Rutas probadas:\n  " + CANDIDATOS_CHROME.join("\n  "));
  process.exit(1);
}

console.log("");
console.log("  Chrome real: " + chrome);
console.log("  Perfil aparte: " + PERFIL + " (no se toca tu perfil de siempre)");
console.log("");

const proceso = spawn(
  chrome,
  [
    `--remote-debugging-port=${PUERTO_CDP}`,
    `--user-data-dir=${PERFIL}`,
    "--no-first-run",
    "--no-default-browser-check",
    WEB + "/login",
  ],
  { detached: false, stdio: "ignore" },
);

// Se espera a que el puerto de depuración conteste.
let navegador = null;
for (let intento = 0; intento < 40 && !navegador; intento += 1) {
  await esperar(500);
  try {
    navegador = await chromium.connectOverCDP(`http://127.0.0.1:${PUERTO_CDP}`);
  } catch {
    /* todavía arrancando */
  }
}
if (!navegador) {
  console.error("Chrome no abrió el puerto de depuración " + PUERTO_CDP + ".");
  proceso.kill();
  process.exit(1);
}

const contexto = navegador.contexts()[0];

function vigilar(pagina) {
  pagina.on("response", async (res) => {
    const url = res.url();
    if (!interesa(url)) return;
    const pet = res.request();
    const cabRes = await res.headersArray().catch(() => []);
    const cabPet = await pet.allHeaders().catch(() => ({}));
    const registro = {
      metodo: pet.method(),
      url: url.replace(REDACTAR_URL, "$1<redactado>"),
      estado: res.status(),
      localizacion: (cabRes.find((h) => h.name.toLowerCase() === "location") || {}).value || null,
      cookieEnviada: resumirCookie(cabPet.cookie),
      setCookie: cabRes
        .filter((h) => h.name.toLowerCase() === "set-cookie")
        .map((h) => redactarSetCookie(h.value)),
      cuerpo: null,
    };
    if (res.status() === 401 || res.status() === 403) {
      registro.cuerpo = await res.text().catch(() => "(no legible)");
    }
    eventos.push(registro);
  });
}

contexto.pages().forEach(vigilar);
contexto.on("page", vigilar);

console.log("  ══════════════════════════════════════════════════════════");
console.log("  ENTRA CON TU CUENTA DE GOOGLE en la ventana de Chrome.");
console.log("  Es Chrome de verdad: no debería bloquearte.");
console.log("");
console.log("  Cuando termines —da igual si entras o si te expulsa a");
console.log("  /login?reason=expirada— cierra la ventana de Chrome, o");
console.log("  espera: se corta solo a los 5 minutos.");
console.log("  ══════════════════════════════════════════════════════════");
console.log("");

// ── 2. Esperar el desenlace ─────────────────────────────────────────────────
const LIMITE = 5 * 60 * 1000;
const t0 = Date.now();
let desenlace = "(tiempo agotado sin aterrizar)";
let vivo = true;
proceso.on("exit", () => {
  vivo = false;
});

while (vivo && Date.now() - t0 < LIMITE) {
  let url = "";
  try {
    const paginas = contexto.pages();
    url = paginas.length ? paginas[paginas.length - 1].url() : "";
  } catch {
    break; // navegador cerrado
  }
  if (url.startsWith(WEB) && !url.includes("/login")) {
    await esperar(4000); // que SessionGuard llame y, si rebota, rebote
    try {
      const u2 = contexto.pages().slice(-1)[0].url();
      desenlace = u2.includes("/login") ? "REBOTÓ a " + u2 : "aterrizó en " + u2;
    } catch {
      desenlace = "aterrizó en " + url + " (ventana cerrada después)";
    }
    break;
  }
  if (url.includes("/login?") && url.includes("reason=")) {
    desenlace = "REBOTÓ a " + url;
    break;
  }
  await esperar(500);
}

let galleta = [];
try {
  galleta = await contexto.cookies();
} catch {
  /* navegador cerrado antes de tiempo */
}

// ── 3. El informe ───────────────────────────────────────────────────────────
di("# Diagnóstico del 401 tras el ingreso");
di("");
di("## A · El callback y su Set-Cookie");
di("");
const callbacks = eventos.filter((e) => e.url.includes("/auth/callback"));
if (!callbacks.length) di("No se observó ninguna respuesta de `/auth/callback` en el navegador.");
for (const c of callbacks) {
  di("- `" + c.estado + "` " + c.metodo + " " + c.url);
  di("  - Location: " + (c.localizacion || "(ninguna)"));
  di("  - Set-Cookie: " + (c.setCookie.length ? "" : "**NINGUNO — esto sería el fallo**"));
  for (const sc of c.setCookie) di("    - `" + sc + "`");
}

di("");
di("## Tarro de cookies tras el ingreso");
di("");
if (!galleta.length) di("**VACÍO** o no legible (ventana cerrada antes de leerlo).");
for (const c of galleta) {
  di(
    "- `" + c.name + "` · domain=`" + c.domain + "` · path=`" + c.path +
      "` · httpOnly=" + c.httpOnly + " · sameSite=" + c.sameSite +
      " · secure=" + c.secure + " · valor: " + huella(c.value),
  );
}

di("");
di("## B · Peticiones que devolvieron 401/403");
di("");
const fallos = eventos.filter((e) => e.estado === 401 || e.estado === 403);
if (!fallos.length) di("Ninguna visible en el navegador.");
for (const f of fallos) {
  di("- `" + f.estado + "` " + f.metodo + " " + f.url);
  di("  - Cookies que VIAJARON: **" + f.cookieEnviada + "**");
  di("  - Cuerpo: `" + (f.cuerpo || "").slice(0, 300) + "`");
}

di("");
di("## C · El otro extremo: la API y la base");
di("");
di("Sesiones creadas en los últimos 10 minutos:");
di("");
const sesiones = sql(
  "SELECT created_at, absolute_expires_at, coalesce(revoked_reason,'(viva)'), " +
    "(absolute_expires_at > now()) AS vigente FROM vt_session " +
    "WHERE created_at > now() - interval '10 minutes' ORDER BY created_at DESC LIMIT 10",
);
di("```");
di(sesiones || "(ninguna)");
di("```");
di("");
di("401 registrados por la API:");
di("");
let logApi = "";
try {
  logApi = execSync("docker logs vt_api --since 10m 2>&1", { encoding: "utf8", maxBuffer: 3e7 });
} catch {
  /* sin docker */
}
const cuatroCeroUno = logApi.split("\n").filter((l) => l.includes('"status":401'));
di("```");
di(cuatroCeroUno.slice(-12).join("\n") || "(ninguno)");
di("```");

di("");
di("## Veredicto");
di("");
const huboSesionViva = sesiones.includes("|t");
const hubo401Navegador = fallos.length > 0;
const hubo401Api = cuatroCeroUno.length > 0;

if (!sesiones.trim() || sesiones.startsWith("(no se pudo")) {
  di("**No se creó ninguna sesión.** El fallo está antes de la cookie: el");
  di("intercambio con Google o la provisión de identidad. Mira el apartado A.");
} else if (huboSesionViva && hubo401Navegador && !hubo401Api) {
  di("**Sesión viva, 401 en el navegador, NADA en la API.** El proxy de Next no");
  di("llegó a llamar a la API, o llamó sin la cookie. Fallo de TRANSPORTE.");
} else if (huboSesionViva && hubo401Navegador && hubo401Api) {
  di("**Sesión viva, 401 en los dos lados.** La petición llegó a la API y la API");
  di("la rechazó. Si el apartado B dice «SIN cabecera Cookie», el proxy la perdió;");
  di("si la cookie viajaba, la API no reconoce ese `sid`.");
} else if (!huboSesionViva) {
  di("**Se creó sesión pero NO está vigente.** Mira la columna de estado: si dice");
  di("`logout`, algo la revocó; si está caducada, nació con un TTL demasiado corto.");
} else {
  di("No se observó 401. O el intento salió bien, o el rebote vino de otro sitio.");
}

di("");
di("## Desenlace observado");
di("");
di(desenlace);

di("");
di("## Traza completa (:3000 y :3001; secretos redactados)");
di("");
for (const e of eventos) {
  di(
    "- `" + e.estado + "` " + e.metodo + " " + e.url +
      (e.localizacion ? " → " + e.localizacion : ""),
  );
  for (const sc of e.setCookie) di("    - Set-Cookie: `" + sc + "`");
}

escribirInforme();

try {
  await navegador.close();
} catch {
  /* ya cerrado */
}
if (vivo) proceso.kill();
