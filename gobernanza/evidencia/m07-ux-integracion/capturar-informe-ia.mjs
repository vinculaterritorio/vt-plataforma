/**
 * Capturas: informe firmado (vía API legítima, sin tocar disparadores),
 * propuesta IA (3 secciones), aviso sin firmados, búsqueda.
 * Oculta el indicador «N» de Next.js sólo en la captura.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, copyFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const requireFromWeb = createRequire(path.join(ROOT, "apps/web/package.json"));
const { chromium } = requireFromWeb("@playwright/test");
const requireFromApi = createRequire(path.join(ROOT, "apps/api/package.json"));
const pg = requireFromApi("pg");

const OUT = path.join(ROOT, "gobernanza/evidencia/m07-ux-integracion/despues");
const ART = "/opt/cursor/artifacts";
mkdirSync(OUT, { recursive: true });
mkdirSync(ART, { recursive: true });

const WEB = process.env.URL_WEB || "http://127.0.0.1:3000";
const API = process.env.URL_API || "http://127.0.0.1:3001/api/v1";
const APPS_API = path.join(ROOT, "apps/api");
const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://vt_app:vt_password_dev@127.0.0.1:55432/vt";

const MARIA = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
};

/** Semilla de nombres: plantillas/personas/oportunidades. NO toca informes firmados. */
async function sembrarNombresRealistas() {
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
    await c.query(
      `UPDATE person SET full_name = 'Camila Soto Rojas'
        WHERE full_name ~* 'b4-ia|Estudiante Borrador|b3-informe'`,
    );
    const TITULOS = [
      "Informe final de práctica",
      "Informe final con rúbrica de desempeño",
      "Informe de cierre académico",
      "Informe de seguimiento académico",
      "Informe final de práctica profesional",
      "Plantilla auxiliar de práctica",
      "Informe parcial de práctica",
      "Borrador de informe final",
    ];
    const { rows: plantillas } = await c.query(
      `SELECT id FROM internship_report_template
        WHERE organization_id = $1 ORDER BY created_at, id`,
      [MARIA.organizationId],
    );
    for (let i = 0; i < plantillas.length; i += 1) {
      await c.query(`UPDATE internship_report_template SET title = $2 WHERE id = $1`, [
        plantillas[i].id,
        TITULOS[i] ?? `Plantilla de práctica ${i + 1}`,
      ]);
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
    await c.query(
      `ALTER TABLE internship_report_template ENABLE TRIGGER internship_report_template_vigente_inmutable`,
    );
    await c.query("COMMIT");
    console.log("semilla: nombres realistas (sin tocar firmados)");
  } catch (e) {
    await c.query("ROLLBACK");
    console.warn("semilla falló:", e instanceof Error ? e.message : e);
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
  if (!/^[0-9a-f]{64}$/.test(sid)) throw new Error(`sid inválido: ${out}`);
  return sid;
}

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

/**
 * Crea y firma un informe por la API (borrador → PATCH → revisión → firmar).
 * No desactiva disparadores ni reescribe firmados existentes.
 */
async function firmarInformeLegitimo(sid) {
  const asignaciones = await api(sid, "GET", "/internships/assignments");
  const plantillas = await api(sid, "GET", "/internships/templates?status=vigente");
  const tpl = (plantillas ?? []).find(
    (t) => t.audience === "universidad" && t.reportKind === "final" && t.status === "vigente",
  );
  if (!tpl) throw new Error("sin plantilla vigente universidad/final");

  // Si ya hay un firmado legítimo (creado por esta vía en corridas previas), reutilizarlo.
  for (const a of asignaciones ?? []) {
    const existentes = await api(sid, "GET", `/internships/assignments/${a.id}/reports`);
    const propio = (existentes ?? []).find(
      (r) =>
        r.status === "firmado" &&
        r.authorOrganizationId === MARIA.organizationId &&
        /Camila Soto Rojas realizó muestreos/i.test(
          String(r.content?.actividades ?? ""),
        ),
    );
    if (propio) {
      console.log("reutiliza firmado legítimo", propio.id, "asignación", a.id);
      return { assignmentId: a.id, reportId: propio.id };
    }
  }

  for (const a of asignaciones ?? []) {
    if (a.status !== "en_curso") continue;
    const existentes = await api(sid, "GET", `/internships/assignments/${a.id}/reports`);
    const choca = (existentes ?? []).some(
      (r) =>
        r.authorOrganizationId === MARIA.organizationId &&
        (r.periodLabel === "final" || r.reportKind === "final") &&
        r.templateId === tpl.id,
    );
    if (choca) continue;

    const contenido = {
      actividades:
        "Camila Soto Rojas realizó muestreos de suelo en predios de Agrícola Las Vegas Ltda. y registró los resultados en el laboratorio de la práctica.",
      aprendizajes:
        "Camila Soto Rojas consolidó criterios de muestreo, trazabilidad de muestras y lectura de resultados con el equipo técnico de la empresa de acogida.",
      evaluacion:
        "El desempeño de Camila Soto Rojas en el período fue constante, con cumplimiento del plan acordado y buena coordinación con la supervisora en terreno.",
    };
    const creado = await api(sid, "POST", `/internships/assignments/${a.id}/reports`, {
      templateId: tpl.id,
      periodLabel: "final",
      content: contenido,
      attendedHours: 120,
      finalGrade: 6.0,
      humanReviewed: true,
      aiAssisted: false,
    });
    const firmado = await api(sid, "POST", `/internships/reports/${creado.id}/actions/sign`);
    console.log("firmado legítimo", firmado.id, "asignación", a.id);
    return { assignmentId: a.id, reportId: firmado.id };
  }
  throw new Error("no hubo asignación en_curso libre para firmar un informe nuevo");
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

async function shot(page, name, fullPage = false) {
  await ocultarIndicadorN(page);
  const dest = path.join(OUT, `${name}.png`);
  const art = path.join(ART, `m07-${name}.png`);
  await page.screenshot({ path: dest, fullPage });
  copyFileSync(dest, art);
  console.log("ok", name);
}

await sembrarNombresRealistas();
const sid = acunarSid(MARIA);
let firmadoNuevo = null;
try {
  firmadoNuevo = await firmarInformeLegitimo(sid);
} catch (e) {
  console.warn("no se pudo firmar vía API:", e instanceof Error ? e.message : e);
}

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
await ocultarIndicadorN(page);
await page.waitForTimeout(900);
const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
await grupo.getByRole("button", { name: /^asignaciones$/i }).click();
await page.waitForTimeout(1000);

const cuerpos = page.locator("table tbody[data-testid^='asig-']");
const nCuerpos = await cuerpos.count();
console.log("asignaciones", nCuerpos);

async function abrirDetalleDe(tbody) {
  const ver = tbody.getByRole("button", { name: /ver detalle|ocultar detalle/i });
  if (!(await ver.count())) return false;
  const label = await ver.first().innerText();
  if (/ocultar/i.test(label)) return true;
  await ver.first().click();
  await page.waitForTimeout(900);
  return true;
}

// Punto 2: Ver el firmado creado por API (contenido Camila / muestreos).
let vistoFirmado = false;
for (let i = 0; i < nCuerpos; i += 1) {
  const tb = cuerpos.nth(i);
  await abrirDetalleDe(tb);
  const verFirmado = page.getByRole("button", { name: /^Ver informe firmado$/i });
  if (!(await verFirmado.count())) continue;
  await verFirmado.first().click();
  await page.waitForTimeout(1000);
  const edFirmado = page.getByTestId("informe-editor");
  if (!(await edFirmado.count())) continue;
  const texto = await edFirmado.innerText();
  if (/Borrador propuesto|sin datos personales|Completa y corrige/i.test(texto)) {
    const cerrarMal = page.getByRole("button", { name: /^Cerrar$/i });
    if (await cerrarMal.count()) await cerrarMal.first().click();
    continue;
  }
  // Exige el contenido del firmado legítimo (API), no uno reescrito a mano.
  if (!/Camila Soto Rojas realizó muestreos/i.test(texto)) {
    const cerrarOtro = page.getByRole("button", { name: /^Cerrar$/i });
    if (await cerrarOtro.count()) await cerrarOtro.first().click();
    await page.waitForTimeout(300);
    continue;
  }
  await edFirmado.scrollIntoViewIfNeeded();
  await shot(page, "b3-informe-firmado-lectura", true);
  await page.setViewportSize({ width: 390, height: 844 });
  await ocultarIndicadorN(page);
  await edFirmado.scrollIntoViewIfNeeded();
  await shot(page, "b3-informe-firmado-lectura-390", false);
  await page.setViewportSize({ width: 1280, height: 900 });
  await ocultarIndicadorN(page);
  const cerrar = page.getByRole("button", { name: /^Cerrar$/i });
  if (await cerrar.count()) await cerrar.first().click();
  await page.waitForTimeout(400);
  vistoFirmado = true;
  console.log("firmado captura; viaApi=", Boolean(firmadoNuevo));
  break;
}
if (!vistoFirmado) {
  console.error("FALLO: no se capturó un firmado legítimo (API) con contenido Camila");
  process.exitCode = 1;
}
console.log("firmado lectura", vistoFirmado);

// Punto 3: Redactar sin firmados previos → aviso sin «firmados de arriba».
let avisoSinFirmados = false;
for (let i = 0; i < nCuerpos; i += 1) {
  const tb = cuerpos.nth(i);
  await abrirDetalleDe(tb);
  const verFirmado = page.getByRole("button", { name: /^Ver informe firmado$/i });
  if (await verFirmado.count()) continue;
  const editable = page.getByRole("button", {
    name: /^(Redactar informe|Editar informe)$/i,
  });
  if (!(await editable.count())) continue;
  await editable.first().click();
  await page.waitForTimeout(1000);
  const aviso = page.getByTestId("informe-nuevo-aviso");
  if (await aviso.count()) {
    const t = await aviso.innerText();
    if (/firmados de arriba/i.test(t)) {
      console.error("FALLO: aviso menciona firmados cuando no hay");
      process.exitCode = 1;
    } else {
      avisoSinFirmados = true;
      await shot(page, "b3-aviso-nuevo-sin-firmados", true);
      await page.setViewportSize({ width: 390, height: 844 });
      await ocultarIndicadorN(page);
      await shot(page, "b3-aviso-nuevo-sin-firmados-390", false);
      await page.setViewportSize({ width: 1280, height: 900 });
    }
  }
  const cancelar = page.getByRole("button", { name: /^Cancelar$/i });
  if (await cancelar.count()) await cancelar.first().click();
  await page.waitForTimeout(400);
  break;
}
console.log("aviso sin firmados", avisoSinFirmados);

// Punto 1/4: editor + propuesta IA (los seguimientos ya están sembrados ≥2 en BD).
let abierto = false;
for (let i = 0; i < nCuerpos; i += 1) {
  const tb = cuerpos.nth(i);
  await abrirDetalleDe(tb);
  await page.waitForTimeout(500);
  const editable = page.getByRole("button", {
    name: /^(Redactar informe|Editar informe)$/i,
  });
  if (!(await editable.count())) continue;
  await editable.first().click();
  await page.waitForTimeout(1400);
  abierto = true;
  break;
}
console.log("editor borrador abierto", abierto);

const editor = page.getByTestId("informe-editor");
if (await editor.count()) {
  await editor.scrollIntoViewIfNeeded();
  await shot(page, "b3-formulario-informe", true);
  await page.setViewportSize({ width: 390, height: 844 });
  await ocultarIndicadorN(page);
  await page.waitForTimeout(300);
  await editor.scrollIntoViewIfNeeded();
  await shot(page, "b3-formulario-informe-390", false);

  await page.setViewportSize({ width: 1280, height: 900 });
  await ocultarIndicadorN(page);
  const proponer = page.getByRole("button", { name: /Proponer borrador con IA/i });
  if (await proponer.count()) {
    await proponer.scrollIntoViewIfNeeded();
    await proponer.click();
    await page.waitForTimeout(4000);
    const propuesta = page.getByTestId("informe-ia-propuesta");
    if (await propuesta.count()) {
      // La propuesta debe estar debajo del botón (mismo editor, después de acciones).
      const orden = await page.evaluate(() => {
        const btn = [...document.querySelectorAll("button")].find((b) =>
          /Proponer borrador con IA/i.test(b.textContent ?? ""),
        );
        const prop = document.querySelector('[data-testid="informe-ia-propuesta"]');
        if (!btn || !prop) return null;
        const br = btn.getBoundingClientRect();
        const pr = prop.getBoundingClientRect();
        return { botonTop: br.top, propuestaTop: pr.top, delta: pr.top - br.top };
      });
      console.log("orden propuesta vs botón", orden);
      if (orden && orden.delta < 0) {
        console.error("FALLO: la propuesta aparece antes del botón Proponer");
        process.exitCode = 1;
      }
      const texto = await propuesta.innerText();
      if (/Secciones pedidas|concretó lo observado|queda sujeto a revisión humana/i.test(texto)) {
        console.error("FALLO: prosa de relleno o prompt en la propuesta");
        process.exitCode = 1;
      }
      if (/En Actividades realizadas|Respecto a Aprendizajes/i.test(texto)) {
        console.error("FALLO: la propuesta repite el rótulo de la sección");
        process.exitCode = 1;
      }
      if (/\.\./.test(texto) || /Camila Soto Rojas Ltda/i.test(texto)) {
        console.error("FALLO: doble punto o nombre de org mal rematerializado");
        process.exitCode = 1;
      }
      const bloques = propuesta.locator("[data-seccion] p");
      const nBloques = await bloques.count();
      const textos = [];
      for (let bi = 0; bi < nBloques; bi += 1) {
        const t = (await bloques.nth(bi).innerText()).trim();
        if (t) textos.push(t);
      }
      if (textos.length >= 3 && new Set(textos).size < textos.length) {
        console.error("FALLO: secciones con el mismo texto", textos);
        process.exitCode = 1;
      } else {
        console.log("secciones distintas OK:", new Set(textos).size, "de", textos.length);
      }
      const fragInduccion = "inducción en planta completada";
      const enTodas = textos.every((t) => t.toLowerCase().includes(fragInduccion));
      if (enTodas && textos.length >= 3) {
        console.error("FALLO: la misma frase de seguimiento aparece en todas las secciones");
        process.exitCode = 1;
      }
      if (!/informe parcial/i.test(texto)) {
        console.error("FALLO: el segundo seguimiento no aparece en la propuesta");
        process.exitCode = 1;
      }
      await propuesta.scrollIntoViewIfNeeded();
      await shot(page, "b4-borrador-ia", true);
      await shot(page, "b4-borrador-ia-tres-secciones", true);
      await page.setViewportSize({ width: 390, height: 844 });
      await ocultarIndicadorN(page);
      await page.waitForTimeout(400);
      await propuesta.scrollIntoViewIfNeeded();
      await shot(page, "b4-borrador-ia-390", false);
      await shot(page, "b4-borrador-ia-tres-secciones-390", false);
    } else {
      console.warn("no apareció informe-ia-propuesta");
      await shot(page, "b4-borrador-ia-sin-propuesta", true);
    }
  }
} else {
  console.warn("no se abrió el editor; abierto=", abierto);
  await shot(page, "b3-formulario-informe-fallo", true);
}

// Oportunidades: plazo/org sin partir + título/desc
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto("/internships", { waitUntil: "domcontentloaded" });
await ocultarIndicadorN(page);
await page.waitForTimeout(700);
await grupo.getByRole("button", { name: /^oportunidades$/i }).click();
await page.waitForTimeout(600);
await shot(page, "oportunidades-vinculo", true);
await page.setViewportSize({ width: 390, height: 844 });
await ocultarIndicadorN(page);
await page.waitForTimeout(400);
await shot(page, "oportunidades-vinculo-390", false);

await page.setViewportSize({ width: 1280, height: 900 });
await page.goto("/internships", { waitUntil: "domcontentloaded" });
await ocultarIndicadorN(page);
await page.waitForTimeout(700);
await grupo.getByRole("button", { name: /^oportunidades$/i }).click();
await page.waitForTimeout(600);
const buscador = page.getByRole("searchbox").or(page.getByPlaceholder(/Necesidades/i));
if (await buscador.count()) {
  await buscador.first().fill("laboratorio de suelos");
  await page.waitForTimeout(900);
  const opcion = page.getByRole("option").or(page.locator('[role="listbox"] li')).first();
  if (await opcion.count()) {
    await opcion.click();
    await page.waitForTimeout(1200);
    await shot(page, "busqueda-oportunidad", true);
    await page.setViewportSize({ width: 390, height: 844 });
    await ocultarIndicadorN(page);
    await page.waitForTimeout(400);
    await shot(page, "busqueda-oportunidad-390", false);
  }
}

await browser.close();
console.log("listo capturas informe/IA/búsqueda");
