/**
 * Capturas de pantallas de referencia + /internships (escritorio y 390).
 * Antes: renombra carreras de prueba a nombres legibles.
 * Cookie acuñada como e2e. API :3001, web :3000.
 * Roles: universidad (María), empresa (Rodrigo).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const requireFromWeb = createRequire(path.join(ROOT, "apps/web/package.json"));
const { chromium } = requireFromWeb("@playwright/test");
const requireFromApi = createRequire(path.join(ROOT, "apps/api/package.json"));
const pg = requireFromApi("pg");

const OUT = path.join(ROOT, "gobernanza/evidencia/m07-ux-integracion/despues-estandar");
const ART = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });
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

const RODRIGO = {
  identityId: "00000000-0000-4000-8000-000000000032",
  organizationId: "00000000-0000-4000-8000-000000000004",
  role: "representante_empresarial",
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
    // Plantillas con el mismo título de prueba → nombres distintos en la tabla.
    const plantillas = await c.query(
      `SELECT id, title, audience, report_kind, version
         FROM internship_report_template
        WHERE organization_id = $1
        ORDER BY created_at NULLS LAST, title, version`,
      [MARIA.organizationId],
    );
    const vistos = new Map();
    let renombradas = 0;
    for (const t of plantillas.rows) {
      const clave = `${t.title}|${t.version}`;
      const n = (vistos.get(clave) ?? 0) + 1;
      vistos.set(clave, n);
      if (n === 1 && !/^Informe B4 IA$/i.test(String(t.title))) continue;
      const audiencia = t.audience === "empresa" ? "empresa" : "universidad";
      const tipo = t.report_kind === "parcial" ? "parcial" : "final";
      const nuevo =
        n === 1 && /^Informe B4 IA$/i.test(String(t.title))
          ? `Informe ${tipo} · ${audiencia}`
          : `Informe ${tipo} · ${audiencia} (${n})`;
      await c.query(`UPDATE internship_report_template SET title = $2 WHERE id = $1`, [
        t.id,
        nuevo,
      ]);
      renombradas += 1;
    }
    await c.query("COMMIT");
    console.log("carreras legibles:", i, "plantillas renombradas:", renombradas);
  } catch (e) {
    await c.query("ROLLBACK");
    console.warn("no se pudieron renombrar carreras:", e instanceof Error ? e.message : e);
  } finally {
    c.release();
    await pool.end();
  }
}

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

async function capturarRol(browser, quien, prefijo, pestanasEscritorio, pestanas390) {
  const sid = acunarSid(quien);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    baseURL: WEB,
  });
  await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
  const page = await context.newPage();

  await page.goto("/needs", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1000);
  await shot(page, `${prefijo}-needs-escritorio`);

  await page.goto("/internships", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1000);
  for (const [name, re] of pestanasEscritorio) {
    const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
    await grupo.getByRole("button", { name: re }).click();
    await page.waitForTimeout(800);
    // Incluye el botón de alta bajo la tabla (mismo patrón que Estudiantes).
    const dest = path.join(OUT, `${prefijo}-${name}-escritorio.png`);
    const art = path.join(ART, `m07-${prefijo}-${name}-escritorio.png`);
    await page.screenshot({ path: dest, fullPage: true });
    copyFileSync(dest, art);
    console.log("ok", `${prefijo}-${name}-escritorio`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/needs", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await shot(page, `${prefijo}-needs-390`);
  // Medición SegmentedFilter 390: Necesidades vs Prácticas (mismo componente).
  const estilosNeeds = await page.evaluate(() => {
    const g = document.querySelector('[role="group"][aria-label*="estado" i], [role="group"][aria-label*="Filtrar" i]');
    if (!g) return null;
    const cs = getComputedStyle(g);
    const btn = g.querySelector("button");
    const bcs = btn ? getComputedStyle(btn) : null;
    return {
      grupo: {
        display: cs.display,
        borderTopWidth: cs.borderTopWidth,
        borderStyle: cs.borderTopStyle,
        gap: cs.gap,
        background: cs.backgroundColor,
      },
      segmento: bcs
        ? {
            borderTopWidth: bcs.borderTopWidth,
            borderRadius: bcs.borderRadius,
            flex: `${bcs.flexGrow} ${bcs.flexShrink} ${bcs.flexBasis}`,
          }
        : null,
    };
  });
  console.log("estilos needs-390", JSON.stringify(estilosNeeds));

  await page.goto("/internships", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  for (const [name, re] of pestanas390) {
    const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
    await grupo.getByRole("button", { name: re }).click();
    await page.waitForTimeout(700);
    if (name === "oportunidades") {
      const estilosPract = await page.evaluate(() => {
        const g = document.querySelector('[role="group"][aria-label*="pr" i]');
        if (!g) return null;
        const cs = getComputedStyle(g);
        const btn = g.querySelector("button");
        const bcs = btn ? getComputedStyle(btn) : null;
        return {
          grupo: {
            display: cs.display,
            borderTopWidth: cs.borderTopWidth,
            borderStyle: cs.borderTopStyle,
            gap: cs.gap,
            background: cs.backgroundColor,
          },
          segmento: bcs
            ? {
                borderTopWidth: bcs.borderTopWidth,
                borderRadius: bcs.borderRadius,
                flex: `${bcs.flexGrow} ${bcs.flexShrink} ${bcs.flexBasis}`,
              }
            : null,
        };
      });
      console.log("estilos practicas-390", JSON.stringify(estilosPract));
    }
    await shot(page, `${prefijo}-${name}-390`);
  }

  // Plantillas: el botón «+ Nueva plantilla» queda bajo la tabla; forzar scroll.
  if (pestanasEscritorio.some(([n]) => n === "plantillas")) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/internships", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(600);
    const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
    await grupo.getByRole("button", { name: /^plantillas$/i }).click();
    await page.waitForTimeout(700);
    const btn = page.getByRole("button", { name: /\+?\s*Nueva plantilla/i });
    if (await btn.count()) {
      await btn.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      const dest = path.join(OUT, `${prefijo}-plantillas-boton-nueva.png`);
      const art = path.join(ART, `m07-${prefijo}-plantillas-boton-nueva.png`);
      await page.screenshot({ path: dest, fullPage: false });
      copyFileSync(dest, art);
      console.log("ok", `${prefijo}-plantillas-boton-nueva`);
    }
  }

  await context.close();
}

await nombresLegiblesEnBd();

// Conserva Necesidades 390 de la punta anterior (con media query de cajas) como «antes».
{
  const prev = path.join(OUT, "needs-390.png");
  const antes = path.join(OUT, "needs-390-antes-segmented.png");
  if (existsSync(prev) && !existsSync(antes)) {
    copyFileSync(prev, antes);
    copyFileSync(prev, path.join(ART, "m07-needs-390-antes-segmented.png"));
    console.log("ok needs-390-antes-segmented (copia de captura previa)");
  }
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--disable-dev-shm-usage"],
});

// Referencias de plataforma (universidad, un solo set sin prefijo de rol)
{
  const sid = acunarSid(MARIA);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    baseURL: WEB,
  });
  await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
  const page = await context.newPage();
  const refs = [
    ["needs-escritorio", "/needs"],
    ["projects-escritorio", "/projects"],
    ["challenges-escritorio", "/challenges"],
    ["agreements-escritorio", "/agreements"],
    ["mi-trabajo-escritorio", "/mi-trabajo"],
    ["indicators-escritorio", "/indicators"],
    ["territorio-cifras-escritorio", "/territorio/cifras"],
  ];
  for (const [name, ruta] of refs) {
    await page.goto(ruta, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForTimeout(1000);
    await shot(page, name);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [name, ruta] of [
    ["needs-390", "/needs"],
    ["projects-390", "/projects"],
    ["challenges-390", "/challenges"],
    ["agreements-390", "/agreements"],
  ]) {
    await page.goto(ruta, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    await shot(page, name);
  }
  await context.close();
}

await capturarRol(
  browser,
  MARIA,
  "univ",
  [
    ["oportunidades", /^oportunidades$/i],
    ["oferta", /^oferta$/i],
    ["estudiantes", /^estudiantes$/i],
    ["asignaciones", /^asignaciones$/i],
    ["plantillas", /^plantillas$/i],
  ],
  [
    ["oportunidades", /^oportunidades$/i],
    ["oferta", /^oferta$/i],
    ["estudiantes", /^estudiantes$/i],
    ["asignaciones", /^asignaciones$/i],
    ["plantillas", /^plantillas$/i],
  ],
);

// Alias sin prefijo (compat con REPORTE y capturas previas)
for (const base of [
  "oportunidades",
  "oferta",
  "estudiantes",
  "asignaciones",
  "plantillas",
]) {
  for (const vp of ["escritorio", "390"]) {
    const src = path.join(OUT, `univ-${base}-${vp}.png`);
    const dest = path.join(OUT, `internships-${base}-${vp}.png`);
    try {
      copyFileSync(src, dest);
      copyFileSync(src, path.join(ART, `m07-internships-${base}-${vp}.png`));
    } catch {
      /* si falta una pestaña, no aborta el resto */
    }
  }
}

await capturarRol(
  browser,
  RODRIGO,
  "empresa",
  [
    ["oportunidades", /^oportunidades$/i],
    ["asignaciones", /^asignaciones$/i],
    ["oferta", /^oferta$/i],
  ],
  [
    ["oportunidades", /^oportunidades$/i],
    ["asignaciones", /^asignaciones$/i],
    ["oferta", /^oferta$/i],
  ],
);

await browser.close();
console.log("listo", OUT);
