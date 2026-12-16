/**
 * Capturas de pantallas de referencia + /internships (escritorio y 390).
 * Antes: renombra carreras de prueba a nombres legibles.
 * Cookie acuñada como e2e. API :3001, web :3000.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const OUT = path.join(ROOT, "gobernanza/evidencia/m07-ux-integracion/despues-estandar");
const CMP = path.join(ROOT, "gobernanza/evidencia/m07-ux-integracion/comparacion");
const ART = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });
mkdirSync(CMP, { recursive: true });
mkdirSync(ART, { recursive: true });

const WEB = process.env.URL_WEB || "http://127.0.0.1:3000";
const APPS_API = path.join(ROOT, "apps/api");
const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://vt_app:vt_password_dev@127.0.0.1:55432/vt";

const MARIA = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
};

const NOMBRES_LEGIBLES = [
  "Ingeniería Comercial",
  "Agronomía",
  "Enfermería",
  "Pedagogía en Educación Básica",
];

async function nombresLegiblesEnBd() {
  const urlSuper = DATABASE_URL.replace(
    /\/\/[^@]+@/,
    `//postgres:${encodeURIComponent("vt_password_dev")}@`,
  );
  const pool = new pg.Pool({ connectionString: urlSuper });
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL row_security = off");
    const { rows } = await c.query(
      `SELECT id, name FROM academic_program
        WHERE organization_id = $1
        ORDER BY created_at NULLS LAST, name`,
      [MARIA.organizationId],
    );
    let i = 0;
    for (const r of rows) {
      const nombre = NOMBRES_LEGIBLES[i % NOMBRES_LEGIBLES.length];
      i += 1;
      if (/^Carrera\s/i.test(String(r.name)) || /B[0-9]|mx[a-z0-9]+/i.test(String(r.name))) {
        await c.query(`UPDATE academic_program SET name = $2 WHERE id = $1`, [r.id, nombre]);
      }
    }
    await c.query("COMMIT");
    console.log("carreras legibles:", i);
  } catch (e) {
    await c.query("ROLLBACK");
    console.warn("no se pudieron renombrar carreras:", e instanceof Error ? e.message : e);
  } finally {
    c.release();
    await pool.end();
  }
}

function acunarSid() {
  const out = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "src/tools/acunar-sesion.cli.ts",
      MARIA.identityId,
      MARIA.organizationId,
      MARIA.role,
    ],
    {
      cwd: APPS_API,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    },
  );
  const sid = out.trim().split("\n").pop()?.trim() ?? "";
  if (!/^[0-9a-f]{64}$/.test(sid)) {
    throw new Error(`sid inválido: ${JSON.stringify(out)}`);
  }
  return sid;
}

async function shot(page, name) {
  const dest = path.join(OUT, `${name}.png`);
  const art = path.join(ART, `m07-${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  copyFileSync(dest, art);
  console.log("ok", name);
}

await nombresLegiblesEnBd();
const sid = acunarSid();
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-dev-shm-usage"],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  baseURL: WEB,
});
await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
const page = await context.newPage();

const rutas = [
  ["needs-escritorio", "/needs"],
  ["projects-escritorio", "/projects"],
  ["challenges-escritorio", "/challenges"],
  ["mi-trabajo-escritorio", "/mi-trabajo"],
  ["indicators-escritorio", "/indicators"],
  ["territorio-cifras-escritorio", "/territorio/cifras"],
  ["internships-oportunidades-escritorio", "/internships"],
];

for (const [name, ruta] of rutas) {
  await page.goto(ruta, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1200);
  await shot(page, name);
}

await page.goto("/internships", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1000);
const pestanas = [
  ["internships-oferta-escritorio", /^oferta$/i],
  ["internships-estudiantes-escritorio", /^estudiantes$/i],
  ["internships-asignaciones-escritorio", /^asignaciones$/i],
  ["internships-plantillas-escritorio", /^plantillas$/i],
];
for (const [name, re] of pestanas) {
  const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
  await grupo.getByRole("button", { name: re }).click();
  await page.waitForTimeout(800);
  await shot(page, name);
}

await page.setViewportSize({ width: 390, height: 844 });
await page.goto("/needs", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
await shot(page, "needs-390");

const movil = [
  ["internships-oportunidades-390", /^oportunidades$/i],
  ["internships-oferta-390", /^oferta$/i],
  ["internships-estudiantes-390", /^estudiantes$/i],
  ["internships-asignaciones-390", /^asignaciones$/i],
  ["internships-plantillas-390", /^plantillas$/i],
];
await page.goto("/internships", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
for (const [name, re] of movil) {
  const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
  await grupo.getByRole("button", { name: re }).click();
  await page.waitForTimeout(700);
  await shot(page, name);
}

await browser.close();
console.log("listo", OUT);
