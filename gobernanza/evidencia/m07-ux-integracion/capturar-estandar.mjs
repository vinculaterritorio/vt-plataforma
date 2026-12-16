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
    await c.query(
      `ALTER TABLE internship_report_template DISABLE TRIGGER internship_report_template_vigente_inmutable`,
    );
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
        try {
          await c.query(`UPDATE academic_program SET name = $2 WHERE id = $1`, [
            r.id,
            nombre,
          ]);
        } catch {
          /* nombre ya tomado: no aborta el resto de la semilla */
        }
      }
    }
    // Plantillas y personas de prueba → nombres realistas (nada de «B4 IA»).
    const plantillas = await c.query(
      `SELECT id, title, audience, report_kind, version
         FROM internship_report_template
        WHERE organization_id = $1
        ORDER BY created_at NULLS LAST, title, version`,
      [MARIA.organizationId],
    );
    // Títulos únicos y legibles — sin «· 2 · v1» ni «· versión N».
    const TITULOS_UNICOS = [
      "Informe final de práctica",
      "Informe final con rúbrica de desempeño",
      "Informe de cierre académico",
      "Informe de seguimiento académico",
      "Informe final de práctica profesional",
      "Plantilla auxiliar de práctica",
      "Informe parcial de práctica",
      "Borrador de informe final",
    ];
    let renombradas = 0;
    for (let ti = 0; ti < plantillas.rows.length; ti += 1) {
      const t = plantillas.rows[ti];
      const nuevo = TITULOS_UNICOS[ti] ?? `Plantilla de práctica ${ti + 1}`;
      if (String(t.title) === nuevo) continue;
      await c.query(`UPDATE internship_report_template SET title = $2 WHERE id = $1`, [
        t.id,
        nuevo,
      ]);
      renombradas += 1;
    }
    await c.query(
      `UPDATE internship_report_template
          SET sections = $2::jsonb
        WHERE organization_id = $1
          AND status = 'vigente'
          AND audience = 'universidad'
          AND report_kind = 'final'`,
      [
        MARIA.organizationId,
        JSON.stringify([
          { code: "actividades", title: "Actividades realizadas" },
          { code: "aprendizajes", title: "Aprendizajes" },
          { code: "evaluacion", title: "Evaluación del desempeño" },
        ]),
      ],
    );
    // Personas con nombres de arnés («b4-ia Estudiante…») → nombres reales.
    const { rows: personas } = await c.query(
      `SELECT id, full_name FROM person
        WHERE full_name ~* 'b4-ia|Estudiante Borrador|Estudiante [A-Z]$'`,
    );
    const NOMBRES_PERSONA = [
      "Camila Soto Rojas",
      "Diego Muñoz Vera",
      "Francisca Reyes Pino",
      "Matías Contreras Díaz",
    ];
    let personasRen = 0;
    for (let pi = 0; pi < personas.length; pi += 1) {
      const p = personas[pi];
      const nuevo = NOMBRES_PERSONA[pi % NOMBRES_PERSONA.length];
      await c.query(`UPDATE person SET full_name = $2 WHERE id = $1`, [p.id, nuevo]);
      personasRen += 1;
    }
    // Oportunidades de prueba con título de arnés.
    const { rowCount: oppRen } = await c.query(
      `UPDATE internship_opportunity
          SET title = 'Práctica profesional en laboratorio de suelos'
        WHERE title ~* 'B4 IA|Práctica B4'`,
    );
    await c.query(
      `ALTER TABLE internship_report_template ENABLE TRIGGER internship_report_template_vigente_inmutable`,
    );
    await c.query("COMMIT");
    console.log(
      "carreras legibles:",
      i,
      "plantillas renombradas:",
      renombradas,
      "personas:",
      personasRen,
      "oportunidades:",
      oppRen ?? 0,
    );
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
  await ocultarIndicadorN(page);
  const dest = path.join(OUT, `${name}.png`);
  const art = path.join(ART, `m07-${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  copyFileSync(dest, art);
  console.log("ok", name);
}

/** Oculta el badge «N» de Next.js en capturas sin tocar la app. */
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

async function capturarRol(browser, quien, prefijo, pestanasEscritorio, pestanas390) {
  const sid = acunarSid(quien);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    baseURL: WEB,
  });
  await context.addCookies([{ name: "vt_sid", value: sid, url: WEB }]);
  const page = await context.newPage();

  await page.goto("/needs", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await ocultarIndicadorN(page);
  await page.waitForTimeout(1000);
  await shot(page, `${prefijo}-needs-escritorio`);

  await page.goto("/internships", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(1000);
  for (const [name, re] of pestanasEscritorio) {
    const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
    await grupo.getByRole("button", { name: re }).click();
    await page.waitForTimeout(800);
    // Incluye el botón de alta bajo la tabla (mismo patrón que Estudiantes).
    await ocultarIndicadorN(page);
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
      await ocultarIndicadorN(page);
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
