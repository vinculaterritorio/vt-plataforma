/**
 * Capturas 390 px al final del scroll (Needs/Projects/Challenges/Agreements):
 * antes = padding de `origin/main` (Shell.module.css real), después = CSS de la rama.
 * También operador en /internships.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const requireFromWeb = createRequire(path.join(ROOT, "apps/web/package.json"));
const { chromium } = requireFromWeb("@playwright/test");

const OUT_ANTES = path.join(
  ROOT,
  "gobernanza/evidencia/m07-ux-integracion/antes-compartido",
);
const OUT_DESPUES = path.join(
  ROOT,
  "gobernanza/evidencia/m07-ux-integracion/despues-compartido",
);
const OUT_OPER = path.join(ROOT, "gobernanza/evidencia/m07-ux-integracion/despues");
const ART = "/opt/cursor/artifacts";
mkdirSync(OUT_ANTES, { recursive: true });
mkdirSync(OUT_DESPUES, { recursive: true });
mkdirSync(OUT_OPER, { recursive: true });
mkdirSync(ART, { recursive: true });

const WEB = process.env.URL_WEB || "http://127.0.0.1:3000";
const APPS_API = path.join(ROOT, "apps/api");

const MARIA = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
};

const OPERADOR = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000002",
  role: "gestor_regional",
};

function acunarSid(quien) {
  const out = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "src/tools/acunar-sesion.cli.ts",
      quien.identityId,
      quien.organizationId,
      quien.role,
    ],
    {
      cwd: APPS_API,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    },
  );
  const sid = out.trim().split("\n").pop()?.trim() ?? "";
  if (!/^[0-9a-f]{64}$/.test(sid)) throw new Error(`sid inválido: ${out}`);
  return sid;
}

async function ocultarIndicadorN(page) {
  await page.addStyleTag({
    content: `
      [data-nextjs-dev-tools-button],
      nextjs-portal,
      #__next-build-watcher,
      button[aria-label*="Next.js"],
      button[aria-label*="next.js"] {
        display: none !important;
        visibility: hidden !important;
      }
    `,
  });
}

/**
 * Padding inferior de `origin/main` (var(--vt-space-4xl)), no un valor inventado.
 * Fuente: apps/web/src/components/Shell.module.css en main.
 */
async function paddingDeMain(page) {
  await page.addStyleTag({
    content: `
      @media (max-width: 767px) {
        main {
          padding: var(--vt-space-lg) var(--vt-space-lg) var(--vt-space-4xl) !important;
        }
      }
    `,
  });
}

async function irAlFinal(page) {
  await page.evaluate(async () => {
    const main = document.querySelector("main");
    const el = main ?? document.scrollingElement ?? document.documentElement;
    el.scrollTop = el.scrollHeight;
    window.scrollTo(0, document.body.scrollHeight);
  });
  await page.waitForTimeout(500);
}

async function shot(page, dir, name) {
  await ocultarIndicadorN(page);
  const dest = path.join(dir, `${name}.png`);
  const art = path.join(ART, `m07-${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  copyFileSync(dest, art);
  console.log("ok", name);
}

const RUTAS = [
  ["needs", "/needs"],
  ["projects", "/projects"],
  ["challenges", "/challenges"],
  ["agreements", "/agreements"],
];

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-dev-shm-usage"],
});

{
  const sid = acunarSid(MARIA);
  // ANTES: CSS real de origin/main + final del scroll
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      baseURL: WEB,
    });
    await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
    const page = await context.newPage();
    for (const [name, ruta] of RUTAS) {
      await page.goto(ruta, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForTimeout(800);
      await paddingDeMain(page);
      await irAlFinal(page);
      await shot(page, OUT_ANTES, `${name}-fin-scroll-390`);
      if (!existsSync(path.join(OUT_ANTES, `${name}-390.png`))) {
        await page.evaluate(() => {
          const main = document.querySelector("main");
          (main ?? document.scrollingElement).scrollTop = 0;
        });
        await page.waitForTimeout(300);
        await shot(page, OUT_ANTES, `${name}-390`);
      }
    }
    await context.close();
  }
  // DESPUÉS: CSS real del Shell + final del scroll
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      baseURL: WEB,
    });
    await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
    const page = await context.newPage();
    for (const [name, ruta] of RUTAS) {
      await page.goto(ruta, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForTimeout(800);
      await irAlFinal(page);
      await shot(page, OUT_DESPUES, `${name}-fin-scroll-390`);
      await page.evaluate(() => {
        const main = document.querySelector("main");
        (main ?? document.scrollingElement).scrollTop = 0;
      });
      await page.waitForTimeout(300);
      await shot(page, OUT_DESPUES, `${name}-390`);
    }
    await context.close();
  }
}

{
  let sid;
  try {
    sid = acunarSid(OPERADOR);
  } catch (e) {
    console.warn("operador no acuñable:", e instanceof Error ? e.message : e);
    sid = null;
  }
  if (sid) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      baseURL: WEB,
    });
    await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
    const page = await context.newPage();
    await page.goto("/internships", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForTimeout(1000);
    await shot(page, OUT_OPER, "operador-oportunidades-escritorio");
    const texto = await page.locator("main").innerText();
    if (/\+\s*Solicitar una práctica/i.test(texto)) {
      console.error("FALLO: operador aún muestra «+ Solicitar una práctica»");
      process.exitCode = 1;
    } else {
      console.log("operador sin Solicitar: OK");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await shot(page, OUT_OPER, "operador-oportunidades-390");
    await context.close();
  }
}

await browser.close();
console.log("listo capturas compartido fin-scroll / operador");
