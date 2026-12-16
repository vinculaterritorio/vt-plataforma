/**
 * Captura editor de informe (un rótulo) y propuesta IA (prosa, no prompt).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const requireFromWeb = createRequire(path.join(ROOT, "apps/web/package.json"));
const { chromium } = requireFromWeb("@playwright/test");

const OUT = path.join(ROOT, "gobernanza/evidencia/m07-ux-integracion/despues");
const ART = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });
mkdirSync(ART, { recursive: true });

const WEB = process.env.URL_WEB || "http://127.0.0.1:3000";
const APPS_API = path.join(ROOT, "apps/api");

const MARIA = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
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

async function shot(page, name, fullPage = false) {
  const dest = path.join(OUT, `${name}.png`);
  const art = path.join(ART, `m07-${name}.png`);
  await page.screenshot({ path: dest, fullPage });
  copyFileSync(dest, art);
  console.log("ok", name);
}

const sid = acunarSid(MARIA);
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-dev-shm-usage"],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  baseURL: WEB,
});
await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
const page = await context.newPage();

await page.goto("/internships", { waitUntil: "domcontentloaded", timeout: 60_000 });
await page.waitForTimeout(900);
const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
await grupo.getByRole("button", { name: /^asignaciones$/i }).click();
await page.waitForTimeout(1000);

// Expande informes de filas en curso y abre Redactar/Editar informe
const filas = page.locator("table tbody tr");
const n = await filas.count();
console.log("filas asignaciones", n);
let abierto = false;
for (let i = 0; i < n; i += 1) {
  const fila = filas.nth(i);
  const txt = await fila.innerText().catch(() => "");
  if (!/en curso/i.test(txt)) continue;
  // Botón para cargar/listar informes de la asignación
  const ver = fila.getByRole("button", { name: /informe|ver|mostrar/i });
  if (await ver.count()) {
    await ver.first().click();
    await page.waitForTimeout(800);
  }
}
// Tras expandir, busca Redactar/Editar en la página
const redactar = page.getByRole("button", { name: /^(Redactar informe|Editar informe)$/i });
if (await redactar.count()) {
  await redactar.first().click();
  await page.waitForTimeout(1200);
  abierto = true;
} else {
  // Algunos flujos usan un enlace
  const link = page.getByRole("button", { name: /informe/i });
  console.log("botones informe", await link.count());
  if (await link.count()) {
    await link.first().click();
    await page.waitForTimeout(1000);
  }
}

const editor = page.getByTestId("informe-editor");
if (await editor.count()) {
  await editor.scrollIntoViewIfNeeded();
  const labelsResumen = await page.locator('label').filter({ hasText: /^Resumen$/ }).count();
  const h3Resumen = await page.locator("h3").filter({ hasText: /^Resumen$/ }).count();
  console.log("rotulos Resumen label/h3:", labelsResumen, h3Resumen);
  await shot(page, "b3-formulario-informe", true);

  const proponer = page.getByRole("button", { name: /Proponer borrador con IA/i });
  if (await proponer.count()) {
    await proponer.click();
    await page.waitForTimeout(3000);
    const propuesta = page.getByTestId("informe-ia-propuesta");
    if (await propuesta.count()) {
      await propuesta.scrollIntoViewIfNeeded();
      const texto = await propuesta.innerText();
      if (/Secciones pedidas/i.test(texto)) {
        console.error("FALLO: la propuesta contiene «Secciones pedidas»");
        process.exitCode = 1;
      } else {
        console.log("propuesta sin prompt OK; chars=", texto.length);
      }
      await shot(page, "b4-borrador-ia", true);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(400);
      await shot(page, "b4-borrador-ia-390", true);
    } else {
      console.warn("no apareció informe-ia-propuesta");
      await shot(page, "b4-borrador-ia-sin-propuesta", true);
    }
  } else {
    console.warn("sin botón Proponer borrador");
  }
} else {
  console.warn("no se abrió el editor; abierto=", abierto);
  await shot(page, "b3-formulario-informe-fallo", true);
}

// Plantillas con títulos distintos + botón visible
await page.setViewportSize({ width: 1280, height: 800 });
await page.goto("/internships", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(700);
await grupo.getByRole("button", { name: /^plantillas$/i }).click().catch(async () => {
  await page.getByRole("group", { name: /secciones de pr[áa]cticas/i })
    .getByRole("button", { name: /^plantillas$/i }).click();
});
await page.waitForTimeout(800);
const btnNueva = page.getByRole("button", { name: /\+?\s*Nueva plantilla/i });
if (await btnNueva.count()) await btnNueva.scrollIntoViewIfNeeded();
const destTpl = path.join(
  ROOT,
  "gobernanza/evidencia/m07-ux-integracion/despues-estandar/univ-plantillas-escritorio.png",
);
await page.screenshot({ path: destTpl, fullPage: true });
copyFileSync(destTpl, path.join(ART, "m07-univ-plantillas-escritorio.png"));
if (await btnNueva.count()) {
  await btnNueva.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.join(
      ROOT,
      "gobernanza/evidencia/m07-ux-integracion/despues-estandar/univ-plantillas-boton-nueva.png",
    ),
    fullPage: false,
  });
  copyFileSync(
    path.join(
      ROOT,
      "gobernanza/evidencia/m07-ux-integracion/despues-estandar/univ-plantillas-boton-nueva.png",
    ),
    path.join(ART, "m07-univ-plantillas-boton-nueva.png"),
  );
  console.log("ok univ-plantillas (títulos + botón)");
}

await browser.close();
console.log("listo capturas informe/IA");
