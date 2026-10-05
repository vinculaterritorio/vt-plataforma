#!/usr/bin/env node
/**
 * El foco tras cambiar de contexto, medido sobre `next build` + `next start` (#321).
 *
 * NO es parte de la suite: la suite corre `next dev`, que lleva StrictMode y
 * por eso invoca cada efecto dos veces. El defecto de foco de #321 tenía dos
 * caminos —StrictMode, y `onClose` cambiando de identidad al repintarse el
 * `Shell`— y sólo el primero se ve en desarrollo. El segundo es el de
 * producción y hasta hoy sólo estaba medido en jsdom.
 *
 * Qué hace, de principio a fin y sin tocar nada de lo que usan otros:
 *
 *   · API propio en el 3211 (OIDC simulado en 9291) contra la base de la suite
 *     (`vt_e2e`, que `pnpm e2e` deja en pie), con las mismas variables que
 *     `playwright.config.ts`;
 *   · `next build` a un directorio de salida PROPIO (`.next-medicion-321`) y
 *     `next start` en el 3210;
 *   · sesión acuñada por fuera, como `e2e/sesion.ts`;
 *   · Chrome/Edge de verdad: elegir contexto con ratón y con teclado y mirar
 *     dónde queda el foco; y entrar sin contexto para contar peticiones.
 *
 * Al terminar mata sus dos procesos, borra su directorio de salida y deja
 * `tsconfig.json` y `next-env.d.ts` como estaban: `next build` con otro
 * `distDir` añade sus tipos al `include` del primero y reescribe el segundo
 * (medido en la primera corrida), y dejarlos así ensuciaría el árbol y la
 * comprobación `artefactos-next` del preflight.
 *
 * Uso, desde la raíz y con el candado de suite (es una construcción entera):
 *   node scripts/candado-suite.mjs medir-foco -- node apps/web/scripts/medir-foco-next-start.mjs
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(AQUI, "..");
const RAIZ = path.join(WEB, "..", "..");
const API = path.join(RAIZ, "apps", "api");
const EVIDENCIA = path.join(RAIZ, "gobernanza", "evidencia", "issue-321");
const DIST = ".next-medicion-321";

const PUERTO_WEB = 3210;
const PUERTO_API = 3211;
const PUERTO_OIDC = 9291;
const URL_WEB = `http://localhost:${PUERTO_WEB}`;
const URL_API = `http://localhost:${PUERTO_API}`;

const requerir = createRequire(path.join(WEB, "package.json"));
const { chromium } = requerir("@playwright/test");
const { resolverEntornoE2e } = await import(pathToFileURL(path.join(RAIZ, "scripts", "e2e-entorno.mjs")).href);

/** María: gestora institucional en la UnACh (`db/seed-dev.sql`). */
const MARIA = "00000000-0000-4000-8000-000000000031";
const UNACH = "00000000-0000-4000-8000-000000000001";
const FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";

const entornoBase = { ...process.env, ...resolverEntornoE2e(process.env).variables };
/** Lo que `next build` reescribe y hay que devolver a su sitio. */
const A_RESTAURAR = ["tsconfig.json", "next-env.d.ts"].map((n) => {
  const ruta = path.join(WEB, n);
  return { ruta, antes: existsSync(ruta) ? readFileSync(ruta) : null };
});
const hijos = [];
const informe = { cuando: new Date().toISOString(), pasos: [] };
const anotar = (paso, dato) => {
  informe.pasos.push({ paso, ...dato });
  console.log(`· ${paso}: ${JSON.stringify(dato)}`);
};

function puertoLibre(puerto) {
  return new Promise((resolver) => {
    const s = net.createServer();
    s.once("error", () => resolver(false));
    s.once("listening", () => s.close(() => resolver(true)));
    s.listen(puerto, "127.0.0.1");
  });
}

async function esperar(url, queEs, ms = 120_000) {
  const fin = Date.now() + ms;
  let ultimo = "";
  while (Date.now() < fin) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return r.status;
      ultimo = `HTTP ${r.status}`;
    } catch (e) {
      ultimo = String(e?.cause?.code ?? e?.message ?? e);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${queEs} no respondió en ${ms / 1000} s (${url}): ${ultimo}`);
}

function lanzar(nombre, args, cwd, env) {
  const hijo = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  const registro = [];
  hijo.stdout.on("data", (d) => registro.push(String(d)));
  hijo.stderr.on("data", (d) => registro.push(String(d)));
  hijos.push({ nombre, hijo, registro });
  return { hijo, registro };
}

function matar() {
  for (const { hijo } of hijos) {
    if (hijo.exitCode !== null) continue;
    try {
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/PID", String(hijo.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        hijo.kill("SIGTERM");
      }
    } catch {
      /* ya no estaba */
    }
  }
}

function acunar(conContexto) {
  const args = ["--import", "tsx", "src/tools/acunar-sesion.cli.ts", MARIA];
  if (conContexto) args.push(UNACH, "gestor_institucional");
  const salida = execFileSync(process.execPath, args, { cwd: API, env: entornoBase, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const sid = salida.trim().split("\n").pop().trim();
  if (!/^[0-9a-f]{64}$/.test(sid)) throw new Error(`sid inutilizable: ${salida}`);
  return sid;
}

const foco = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return {
      etiqueta: !a || a === document.body ? "BODY" : a.tagName,
      nombre: (a?.getAttribute("aria-label") ?? a?.textContent ?? "").trim().slice(0, 60),
    };
  });

let salida = 1;
try {
  for (const p of [PUERTO_WEB, PUERTO_API, PUERTO_OIDC]) {
    if (!(await puertoLibre(p))) throw new Error(`el puerto ${p} está ocupado: no se mide encima de otro proceso`);
  }

  // ── 1. El API del arnés, en puertos propios ────────────────────────────────
  lanzar("api", ["--import", "tsx", "src/main.ts"], API, {
    ...entornoBase,
    PORT: String(PUERTO_API),
    NODE_ENV: "development",
    AUTH0_DOMAIN: `http://127.0.0.1:${PUERTO_OIDC}`,
    VT_OIDC_MOCK: "1",
    VT_OIDC_MOCK_PORT: String(PUERTO_OIDC),
    APP_BASE_URL: URL_WEB,
    AUTH0_CLIENT_ID: "vt-local-dev",
    AUTH0_CLIENT_SECRET: "vt-local-dev-secret",
    OIDC_REDIRECT_URI: `${URL_API}/api/v1/auth/callback`,
    AI_PROVIDER: "mock",
    VT_ARNES_DE_PRUEBAS: "true",
    VT_LIMITE_PETICIONES_POR_MINUTO: "1000000",
    VT_LIMITE_AUTH_POR_MINUTO: "1000000",
  });

  // ── 2. La web CONSTRUIDA, en su directorio de salida ───────────────────────
  const envWeb = { ...entornoBase, API_ORIGIN: URL_API, NEXT_DIST_DIR: DIST, NODE_ENV: "production" };
  const next = requerir.resolve("next/dist/bin/next");
  const t0 = Date.now();
  execFileSync(process.execPath, [next, "build"], { cwd: WEB, env: envWeb, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  anotar("next build", { segundos: Math.round((Date.now() - t0) / 1000), distDir: DIST });

  lanzar("web", [next, "start", "-p", String(PUERTO_WEB)], WEB, envWeb);
  anotar("API /health", { estado: await esperar(`${URL_API}/api/v1/health`, "el API") });
  anotar("web /login", { estado: await esperar(`${URL_WEB}/login`, "next start") });

  // ── 3. El navegador ────────────────────────────────────────────────────────
  const navegador = await chromium.launch({ channel: process.env.CI ? undefined : "msedge" });
  try {
    // 3a. Cambiar de contexto y mirar el foco.
    const contexto = await navegador.newContext({ baseURL: URL_WEB, viewport: { width: 1440, height: 900 } });
    await contexto.addCookies([{ name: "vt_sid", value: acunar(true), url: URL_WEB }]);
    const page = await contexto.newPage();
    const pedidas = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith("/api/v1/")) pedidas.push(`${r.method()} ${u.pathname.replace("/api/v1", "")}`);
    });
    const cuantas = (que) => pedidas.filter((p) => p === que).length;

    await page.goto("/needs", { waitUntil: "networkidle" });
    await page.getByText(FRAMBUESA).first().waitFor({ timeout: 15_000 });
    // Sin StrictMode cada efecto corre UNA vez: es la señal de que esto es
    // producción y no desarrollo, donde salen dos.
    anotar("carga inicial de /needs", { "GET /needs": cuantas("GET /needs"), "GET /session": cuantas("GET /session") });
    const esProduccion = cuantas("GET /needs") === 1 && cuantas("GET /session") === 1;

    const chip = page.getByRole("button", { name: /^Contexto activo:/ });
    pedidas.length = 0;
    await chip.click();
    await page.getByRole("button", { name: "Secretaría Técnica Ñuble, Gestor regional", exact: true }).click();
    await page.locator("dialog").waitFor({ state: "detached" });
    await page.getByRole("button", { name: /^Contexto activo: Secretaría Técnica Ñuble/ }).waitFor();
    await page.waitForLoadState("networkidle");
    const conRaton = await foco(page);
    const chipEnfocadoRaton = await chip.evaluate((el) => el === document.activeElement);
    const frambuesaTrasCambiar = await page.getByText(FRAMBUESA).count();
    anotar("ratón: universidad → Secretaría", {
      foco: conRaton,
      focoEnElChip: chipEnfocadoRaton,
      "GET /needs tras activar": cuantas("GET /needs"),
      filasDeLaUniversidad: frambuesaTrasCambiar,
    });
    mkdirSync(EVIDENCIA, { recursive: true });
    await page.screenshot({ path: path.join(EVIDENCIA, "next-start-foco-raton.png") });

    // Con teclado: Intro sobre el chip, tabular hasta la opción, Intro.
    pedidas.length = 0;
    await page.keyboard.press("Enter");
    await page.locator("dialog").waitFor();
    const deVuelta = page.getByRole("button", { name: "Universidad Adventista de Chile, Gestor institucional", exact: true });
    await deVuelta.waitFor();
    for (let i = 0; i < 12; i++) {
      if (await deVuelta.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await page.keyboard.press("Enter");
    await page.locator("dialog").waitFor({ state: "detached" });
    await page.getByRole("button", { name: /^Contexto activo: Universidad Adventista de Chile/ }).waitFor();
    await page.getByText(FRAMBUESA).first().waitFor();
    await page.waitForLoadState("networkidle");
    const conTeclado = await foco(page);
    const chipEnfocadoTeclado = await chip.evaluate((el) => el === document.activeElement);
    anotar("teclado: Secretaría → universidad", {
      foco: conTeclado,
      focoEnElChip: chipEnfocadoTeclado,
      "GET /needs tras activar": cuantas("GET /needs"),
    });
    await page.screenshot({ path: path.join(EVIDENCIA, "next-start-foco-teclado.png") });
    await contexto.close();

    // 3b. Entrar SIN contexto: la auto-activación del arranque, sin StrictMode.
    const sinContexto = await navegador.newContext({ baseURL: URL_WEB, viewport: { width: 1440, height: 900 } });
    await sinContexto.addCookies([{ name: "vt_sid", value: acunar(false), url: URL_WEB }]);
    await sinContexto.addInitScript(() => {
      window.__estados = [];
      new MutationObserver(() => {
        const t = (document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 70);
        const e = window.__estados;
        if (e[e.length - 1]?.principal !== t) e.push({ t: Math.round(performance.now()), principal: t });
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    const page2 = await sinContexto.newPage();
    const pedidas2 = [];
    page2.on("request", (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith("/api/v1/")) pedidas2.push(`${r.method()} ${u.pathname.replace("/api/v1", "")}`);
    });
    await page2.goto("/needs", { waitUntil: "networkidle" });
    await page2.getByRole("button", { name: /^Contexto activo:/ }).waitFor({ timeout: 15_000 });
    await page2.waitForLoadState("networkidle");
    const estados = await page2.evaluate(() => window.__estados);
    const cuenta = (que) => pedidas2.filter((p) => p === que).length;
    anotar("arranque sin contexto (auto-activación)", {
      peticiones: pedidas2,
      "GET /needs": cuenta("GET /needs"),
      "GET /session": cuenta("GET /session"),
      "POST activate": cuenta("POST /contexts/actions/activate"),
      vioEligeUnContexto: estados.some((e) => /Elige un contexto/.test(e.principal)),
      estados,
    });
    await page2.screenshot({ path: path.join(EVIDENCIA, "next-start-arranque.png") });
    await sinContexto.close();

    const bien =
      esProduccion &&
      chipEnfocadoRaton &&
      chipEnfocadoTeclado &&
      conRaton.etiqueta !== "BODY" &&
      conTeclado.etiqueta !== "BODY" &&
      frambuesaTrasCambiar === 0;
    informe.veredicto = bien ? "ACREDITADO" : "FALLA";
    informe.esProduccion = esProduccion;
    salida = bien ? 0 : 1;
  } finally {
    await navegador.close();
  }
} catch (error) {
  informe.veredicto = "NO MEDIDO";
  informe.error = String(error?.stack ?? error);
  for (const { nombre, registro } of hijos) informe[`registro-${nombre}`] = registro.join("").slice(-3000);
  console.error(error);
  salida = 2;
} finally {
  matar();
  try {
    rmSync(path.join(WEB, DIST), { recursive: true, force: true });
  } catch {
    /* un fichero aún abierto en Windows: se dice abajo */
  }
  for (const { ruta, antes } of A_RESTAURAR) {
    if (antes === null) rmSync(ruta, { force: true });
    else if (!existsSync(ruta) || !readFileSync(ruta).equals(antes)) writeFileSync(ruta, antes);
  }
  mkdirSync(EVIDENCIA, { recursive: true });
  writeFileSync(path.join(EVIDENCIA, "next-start-medicion.json"), JSON.stringify(informe, null, 2));
  console.log(`\n${informe.veredicto} · ${path.join(EVIDENCIA, "next-start-medicion.json")}`);
}
process.exit(salida);
