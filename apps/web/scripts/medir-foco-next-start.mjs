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
 *   · API propio en el 3211 (OIDC simulado en 9291; los tres puertos se cambian
 *     con `VT_MEDIR_FOCO_*`, ver más abajo) contra la base de la suite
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
 *
 * Puertos, por variables de entorno (la misma convención que `VT_E2E_*` en
 * `e2e/entorno.ts`, con prefijo propio para no chocar con la suite):
 *   VT_MEDIR_FOCO_WEB_PORT   3210   `next start`
 *   VT_MEDIR_FOCO_API_PORT   3211   el API del arnés
 *   VT_MEDIR_FOCO_OIDC_PORT  9291   el proveedor de identidad simulado
 * Si uno está ocupado, o coincide con los del stack de uso o con los de la
 * suite, el guion SE NIEGA antes de construir nada y dice cuál.
 *
 * Salida: 0 ACREDITADO (se cumple TODO lo de `EXIGE`, más abajo) · 1 FALLA,
 * diciendo qué condición no se cumplió · 2 NO MEDIDO (no se llegó a medir).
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

const requerir = createRequire(path.join(WEB, "package.json"));
const { chromium } = requerir("@playwright/test");
const { resolverEntornoE2e, PUERTOS_DE_USO } = await import(
  pathToFileURL(path.join(RAIZ, "scripts", "e2e-entorno.mjs")).href
);

/** Negarse ANTES de medir: mensaje claro, salida 2, y la evidencia guardada no se toca. */
function negarse(motivo) {
  console.error(`\nNO MEDIDO · el guion se niega a arrancar: ${motivo}`);
  process.exit(2);
}

const PUERTOS_POR_DEFECTO = {
  VT_MEDIR_FOCO_WEB_PORT: 3210,
  VT_MEDIR_FOCO_API_PORT: 3211,
  VT_MEDIR_FOCO_OIDC_PORT: 9291,
};

/** Igual que `puerto()` de `e2e/entorno.ts`: vacío → el de por defecto; si no, un puerto utilizable. */
function puerto(nombre) {
  const crudo = process.env[nombre]?.trim();
  if (!crudo) return PUERTOS_POR_DEFECTO[nombre];
  const n = Number(crudo);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) {
    negarse(`${nombre}="${crudo}" no es un puerto utilizable (1024 a 65535).`);
  }
  return n;
}

const PUERTO_WEB = puerto("VT_MEDIR_FOCO_WEB_PORT");
const PUERTO_API = puerto("VT_MEDIR_FOCO_API_PORT");
const PUERTO_OIDC = puerto("VT_MEDIR_FOCO_OIDC_PORT");
/** Cada puerto con la variable que lo cambia, para poder decirla en el mensaje. */
const PUERTOS = [
  { que: "la web (next start)", variable: "VT_MEDIR_FOCO_WEB_PORT", puerto: PUERTO_WEB },
  { que: "el API del arnés", variable: "VT_MEDIR_FOCO_API_PORT", puerto: PUERTO_API },
  { que: "el OIDC simulado", variable: "VT_MEDIR_FOCO_OIDC_PORT", puerto: PUERTO_OIDC },
];
const URL_WEB = `http://localhost:${PUERTO_WEB}`;
const URL_API = `http://localhost:${PUERTO_API}`;

/** María: gestora institucional en la UnACh (`db/seed-dev.sql`). */
const MARIA = "00000000-0000-4000-8000-000000000031";
const UNACH = "00000000-0000-4000-8000-000000000001";
const FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";

const entornoE2e = resolverEntornoE2e(process.env);
const entornoBase = { ...process.env, ...entornoE2e.variables };

// Ni los del stack de uso ni los de la suite de navegador: medir encima de
// cualquiera de los dos sería medir otra cosa. Y tres distintos.
{
  const deLaSuite = [entornoE2e.puertos.web, entornoE2e.puertos.api, entornoE2e.puertos.oidc];
  for (const { que, variable, puerto: p } of PUERTOS) {
    if (PUERTOS_DE_USO.includes(p)) negarse(`el puerto ${p} (${que}) es del stack de uso. Cambia ${variable}.`);
    if (deLaSuite.includes(p)) {
      negarse(`el puerto ${p} (${que}) es de la suite de navegador (VT_E2E_*). Cambia ${variable}.`);
    }
  }
  if (new Set(PUERTOS.map((x) => x.puerto)).size !== PUERTOS.length) {
    negarse(
      `los tres puertos tienen que ser distintos: ${PUERTOS.map((x) => `${x.variable}=${x.puerto}`).join(", ")}.`,
    );
  }
}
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

/**
 * ¿Se puede escuchar en ese puerto? Se prueba en 127.0.0.1 y en la dirección
 * por defecto (la que usa `next start`): otro proceso puede tener sólo una.
 * Que la máquina no tenga esa familia de direcciones no cuenta como ocupado.
 */
function puertoLibre(numero) {
  const probar = (host) =>
    new Promise((resolver) => {
      const s = net.createServer();
      s.once("error", (e) => resolver(e?.code !== "EADDRINUSE" && e?.code !== "EACCES"));
      s.once("listening", () => s.close(() => resolver(true)));
      if (host) s.listen(numero, host);
      else s.listen(numero);
    });
  return probar("127.0.0.1").then((libre) => (libre ? probar(undefined) : false));
}

// Antes de construir nada y fuera del `try`: un puerto ocupado no es una
// medición fallida, es no haber medido, y no debe pisar la evidencia guardada.
{
  const ocupados = [];
  for (const p of PUERTOS) if (!(await puertoLibre(p.puerto))) ocupados.push(p);
  if (ocupados.length) {
    negarse(
      ocupados
        .map((p) => `el puerto ${p.puerto} (${p.que}) está ocupado; libéralo o cambia ${p.variable}`)
        .join("; ") + ". No se mide encima de otro proceso.",
    );
  }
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
    /** Los títulos de las filas a la vista: cada una es un enlace a su ficha. */
    const filas = () =>
      page
        .locator('main a[href^="/needs/"]:not([href="/needs/new"])')
        .evaluateAll((as) => as.map((a) => (a.textContent ?? "").trim()).filter(Boolean));
    const deLaUniversidad = await filas();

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
    const deLaSecretaria = await filas();
    // Filas de la organización ANTERIOR que siguen a la vista: la conocida por
    // su nombre y cualquier otra de las que se leyeron antes de cambiar.
    const quedanDeLaUniversidad =
      frambuesaTrasCambiar + deLaSecretaria.filter((f) => deLaUniversidad.includes(f)).length;
    const datosRaton = cuantas("GET /needs");
    anotar("ratón: universidad → Secretaría", {
      foco: conRaton,
      focoEnElChip: chipEnfocadoRaton,
      "GET /needs tras activar": datosRaton,
      filasDeLaUniversidad: quedanDeLaUniversidad,
      filasQueTeniaLaUniversidad: deLaUniversidad.length,
      filasALaVista: deLaSecretaria.length,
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
    const soloDeLaSecretaria = deLaSecretaria.filter((f) => !deLaUniversidad.includes(f));
    const alVolver = await filas();
    const quedanDeLaSecretaria = alVolver.filter((f) => soloDeLaSecretaria.includes(f)).length;
    const datosTeclado = cuantas("GET /needs");
    anotar("teclado: Secretaría → universidad", {
      foco: conTeclado,
      focoEnElChip: chipEnfocadoTeclado,
      "GET /needs tras activar": datosTeclado,
      filasDeLaSecretaria: quedanDeLaSecretaria,
      // Con 0 no hay qué buscar a la vuelta: esa condición se cumple en vacío.
      filasQueTeniaLaSecretaria: soloDeLaSecretaria.length,
      filasALaVista: alVolver.length,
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
    /** El arranque que se exige, en este orden y cada paso UNA vez. */
    const SECUENCIA = ["GET /session", "GET /contexts", "POST /contexts/actions/activate", "GET /needs"];
    const secuencia = pedidas2.filter((p) => SECUENCIA.includes(p));
    const vioEligeUnContexto = estados.some((e) => /Elige un contexto/.test(e.principal));
    anotar("arranque sin contexto (auto-activación)", {
      peticiones: pedidas2,
      secuencia,
      "GET /needs": cuenta("GET /needs"),
      "GET /session": cuenta("GET /session"),
      "POST activate": cuenta("POST /contexts/actions/activate"),
      vioEligeUnContexto,
      estados,
    });
    await page2.screenshot({ path: path.join(EVIDENCIA, "next-start-arranque.png") });
    await sinContexto.close();

    /*
     * EL VEREDICTO EXIGE TODO LO QUE EL GUION DICE COMPROBAR. Hasta el 05-10 la
     * auto-activación y el número de peticiones se anotaban y no contaban: el
     * guion podía salir verde sin que se cumplieran. Una condición que se mide
     * y no se exige no es una comprobación.
     */
    const PETICIONES_POR_CAMBIO = 1;
    const EXIGE = [
      {
        que: "es producción: sin StrictMode, la carga inicial pide los datos y la sesión una vez cada uno",
        cumple: esProduccion,
        medido: { esProduccion },
      },
      {
        que: "con ratón, el foco queda en el chip de contexto tras elegir",
        cumple: chipEnfocadoRaton && conRaton.etiqueta !== "BODY",
        medido: conRaton,
      },
      {
        que: "con teclado, el foco queda en el chip de contexto tras elegir",
        cumple: chipEnfocadoTeclado && conTeclado.etiqueta !== "BODY",
        medido: conTeclado,
      },
      {
        que: "con ratón, exactamente una petición de datos por el cambio de contexto",
        cumple: datosRaton === PETICIONES_POR_CAMBIO,
        medido: { "GET /needs": datosRaton, exigidas: PETICIONES_POR_CAMBIO },
      },
      {
        que: "con teclado, exactamente una petición de datos por el cambio de contexto",
        cumple: datosTeclado === PETICIONES_POR_CAMBIO,
        medido: { "GET /needs": datosTeclado, exigidas: PETICIONES_POR_CAMBIO },
      },
      {
        que: "tras pasar a la Secretaría, cero filas de la universidad",
        cumple: quedanDeLaUniversidad === 0,
        medido: { filas: quedanDeLaUniversidad, deLasQueTenia: deLaUniversidad.length },
      },
      {
        que: "tras volver a la universidad, cero filas de la Secretaría",
        cumple: quedanDeLaSecretaria === 0,
        medido: { filas: quedanDeLaSecretaria, deLasQueTenia: soloDeLaSecretaria.length },
      },
      {
        que: "arranque sin contexto: sesión → contextos → activar → datos, en ese orden y una vez cada uno",
        cumple: JSON.stringify(secuencia) === JSON.stringify(SECUENCIA),
        medido: { secuencia },
      },
      {
        que: "arranque sin contexto: nunca se pintó «Elige un contexto»",
        cumple: !vioEligeUnContexto,
        medido: { vioEligeUnContexto },
      },
    ];
    const incumplidas = EXIGE.filter((c) => !c.cumple);
    console.log("\nLo que exige el veredicto:");
    for (const c of EXIGE) {
      console.log(`  ${c.cumple ? "CUMPLE   " : "NO CUMPLE"} · ${c.que} · ${JSON.stringify(c.medido)}`);
    }
    informe.condiciones = EXIGE;
    informe.incumplidas = incumplidas.map((c) => c.que);
    informe.veredicto = incumplidas.length === 0 ? "ACREDITADO" : "FALLA";
    informe.esProduccion = esProduccion;
    salida = incumplidas.length === 0 ? 0 : 1;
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
  for (const que of informe.incumplidas ?? []) console.log(`  no se cumple: ${que}`);
  console.log(`salida ${salida}`);
}
process.exit(salida);
