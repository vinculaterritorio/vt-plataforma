/**
 * Capturas de pantallas de referencia + /internships (escritorio y 390).
 * Semilla de nombres legibles: sólo por API (carreras PATCH, plantillas
 * new-version→PATCH→publish). Sin DISABLE TRIGGER ni SQL de personas.
 *
 * Personas: el producto no expone PATCH de full_name (sólo alta). No se
 * renombran por SQL; las capturas usan los nombres que ya haya o los de altas
 * nuevas vía POST /internships/students.
 * Cookie acuñada como e2e. API :3001, web :3000.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const requireFromWeb = createRequire(path.join(ROOT, "apps/web/package.json"));
const { chromium } = requireFromWeb("@playwright/test");

const OUT = path.join(ROOT, "gobernanza/evidencia/m07-ux-integracion/despues-estandar");
const ART = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });
mkdirSync(ART, { recursive: true });

const WEB = process.env.URL_WEB || "http://127.0.0.1:3000";
const API = process.env.URL_API || "http://127.0.0.1:3001/api/v1";
const APPS_API = path.join(ROOT, "apps/api");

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

const SECCIONES_TRES = [
  { code: "actividades", title: "Actividades realizadas" },
  { code: "aprendizajes", title: "Aprendizajes" },
  { code: "evaluacion", title: "Evaluación del desempeño" },
];

async function api(sid, method, ruta, body) {
  const res = await fetch(`${API}${ruta}`, {
    method,
    headers: {
      cookie: `vt_sid=${sid}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`${method} ${ruta} → ${res.status}: ${text.slice(0, 400)}`);
  }
  return json;
}

/** Semilla legible por API: sin DISABLE TRIGGER ni UPDATE de person. */
async function nombresLegiblesPorApi(sid) {
  let carreras = 0;
  let plantillas = 0;
  try {
    const progs = (await api(sid, "GET", "/internships/programs")) ?? [];
    let i = 0;
    for (const p of progs) {
      const nombre = NOMBRES_LEGIBLES[i % NOMBRES_LEGIBLES.length];
      i += 1;
      if (!/^Carrera\s/i.test(String(p.name)) && !/B[0-9]|mx[a-z0-9]+/i.test(String(p.name))) {
        continue;
      }
      try {
        await api(sid, "PATCH", `/internships/programs/${p.id}`, { name: nombre });
        carreras += 1;
      } catch (e) {
        console.warn("carrera:", e instanceof Error ? e.message : e);
      }
    }

    const tpls = (await api(sid, "GET", "/internships/templates")) ?? [];
    const vigentes = tpls.filter((t) => t.status === "vigente");
    let ti = 0;
    for (const v of vigentes.slice(0, TITULOS_UNICOS.length)) {
      const titulo = TITULOS_UNICOS[ti] ?? `Plantilla de práctica ${ti + 1}`;
      ti += 1;
      try {
        const draft = await api(
          sid,
          "POST",
          `/internships/templates/${v.id}/actions/new-version`,
          {},
        );
        await api(sid, "PATCH", `/internships/templates/${draft.id}`, {
          title: titulo,
          sections:
            v.audience === "universidad" && v.reportKind === "final"
              ? SECCIONES_TRES
              : undefined,
          criteria: [{ code: "desempeno", label: "Desempeño general", weight: 100 }],
        });
        await api(sid, "POST", `/internships/templates/${draft.id}/actions/publish`, {});
        plantillas += 1;
      } catch (e) {
        console.warn("plantilla:", e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.warn("semilla API:", e instanceof Error ? e.message : e);
  }
  console.log(
    "semilla API: carreras",
    carreras,
    "plantillas",
    plantillas,
    "(personas: sin API de rename; no se tocan por SQL)",
  );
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

{
  const sidSemilla = acunarSid(MARIA);
  await nombresLegiblesPorApi(sidSemilla);
}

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
  const refsEscritorio = [
    ["needs-escritorio", "/needs"],
    ["projects-escritorio", "/projects"],
    ["challenges-escritorio", "/challenges"],
    ["agreements-escritorio", "/agreements"],
    ["capabilities-escritorio", "/capabilities"],
    ["knowledge-escritorio", "/knowledge"],
    ["training-escritorio", "/training"],
    ["funding-escritorio", "/funding"],
    ["organizations-escritorio", "/organizations"],
    ["memberships-escritorio", "/memberships"],
    ["structure-escritorio", "/structure"],
    ["red-escritorio", "/red"],
    ["procesos-escritorio", "/procesos"],
    ["mi-trabajo-escritorio", "/mi-trabajo"],
    ["indicators-escritorio", "/indicators"],
    ["territorio-cifras-escritorio", "/territorio/cifras"],
    ["canal-validacion-escritorio", "/canal-territorial/validacion"],
    ["candidatas-fusion-escritorio", "/canal-territorial/candidatas"],
    ["cuenta-escritorio", "/cuenta"],
    ["admin-hub-escritorio", "/admin"],
    ["admin-practicas-escritorio", "/admin/practicas"],
    ["admin-indicadores-escritorio", "/admin/indicadores"],
  ];
  for (const [name, ruta] of refsEscritorio) {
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
    ["capabilities-390", "/capabilities"],
    ["knowledge-390", "/knowledge"],
    ["training-390", "/training"],
    ["funding-390", "/funding"],
    ["organizations-390", "/organizations"],
    ["memberships-390", "/memberships"],
    ["structure-390", "/structure"],
    ["red-390", "/red"],
    ["procesos-390", "/procesos"],
    ["indicators-390", "/indicators"],
    ["territorio-cifras-390", "/territorio/cifras"],
    ["canal-validacion-390", "/canal-territorial/validacion"],
    ["candidatas-fusion-390", "/canal-territorial/candidatas"],
    ["cuenta-390", "/cuenta"],
    ["admin-hub-390", "/admin"],
    ["admin-practicas-390", "/admin/practicas"],
  ]) {
    await page.goto(ruta, { waitUntil: "domcontentloaded", timeout: 60_000 });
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
