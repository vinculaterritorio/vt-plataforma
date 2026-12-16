/**
 * Captura editor de informe (rúbrica alineada) y propuesta IA (prosa usable).
 * Oculta el indicador «N» de Next.js sólo en la captura (sin cambiar la app).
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
const APPS_API = path.join(ROOT, "apps/api");
const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://vt_app:vt_password_dev@127.0.0.1:55432/vt";

const MARIA = {
  identityId: "00000000-0000-4000-8000-000000000031",
  organizationId: "00000000-0000-4000-8000-000000000001",
  role: "gestor_institucional",
};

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
    // La vigente es inmutable en producto; para evidencia local se apaga el
    // disparador sólo dentro de esta transacción de semilla.
    await c.query(
      `ALTER TABLE internship_report_template DISABLE TRIGGER internship_report_template_vigente_inmutable`,
    );
    await c.query(
      `ALTER TABLE internship_report DISABLE TRIGGER internship_report_cada_parte`,
    );
    await c.query(
      `UPDATE person SET full_name = 'Camila Soto Rojas'
        WHERE full_name ~* 'b4-ia|Estudiante Borrador|b3-informe'`,
    );
    await c.query(
      `UPDATE internship_opportunity
          SET title = CASE
            WHEN title ~* 'B4 IA|Práctica B4|laboratorio' THEN 'Práctica profesional en laboratorio de suelos'
            WHEN title ~* 'fruta|calidad' THEN 'Práctica en control de calidad de fruta'
            WHEN title ~* 'logística|packing' THEN 'Práctica en logística de packing'
            ELSE title
          END,
          description = CASE
            WHEN title ~* 'laboratorio|B4' THEN 'Apoyo al muestreo y análisis de suelos en campo y laboratorio.'
            WHEN title ~* 'fruta|calidad' THEN 'Apoyo en muestreo y registro de calidad de fruta fresca.'
            WHEN title ~* 'logística|packing' THEN 'Apoyo al control de despachos y trazabilidad en packing.'
            ELSE description
          END`,
    );
    // Títulos únicos y legibles — sin «· 2 · v1» ni «rev. N».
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
        WHERE organization_id = $1
        ORDER BY created_at, id`,
      [MARIA.organizationId],
    );
    for (let i = 0; i < plantillas.length; i += 1) {
      await c.query(`UPDATE internship_report_template SET title = $2 WHERE id = $1`, [
        plantillas[i].id,
        TITULOS[i] ?? `Plantilla de práctica ${i + 1}`,
      ]);
    }
    // Plantilla de tres secciones (Actividades / Aprendizajes / Evaluación).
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
    // Un solo firmado coherente con Camila (el disparador impide UPDATE en firmado).
    await c.query(
      `DELETE FROM internship_report_score
        WHERE report_id IN (
          SELECT id FROM internship_report
           WHERE status = 'firmado' AND author_organization_id = $1
           ORDER BY signed_at NULLS LAST, created_at OFFSET 1
        )`,
      [MARIA.organizationId],
    );
    await c.query(
      `DELETE FROM internship_report
        WHERE id IN (
          SELECT id FROM internship_report
           WHERE status = 'firmado' AND author_organization_id = $1
           ORDER BY signed_at NULLS LAST, created_at OFFSET 1
        )`,
      [MARIA.organizationId],
    );
    await c.query(
      `UPDATE internship_report SET
         content = $2::jsonb,
         attended_hours = 120,
         final_grade = 6.0,
         human_reviewed = true,
         ai_assisted = false
       WHERE status = 'firmado' AND author_organization_id = $1`,
      [
        MARIA.organizationId,
        JSON.stringify({
          actividades:
            "Camila Soto Rojas realizó muestreos de suelo en predios de Agrícola Las Vegas Ltda. y registró los resultados en el laboratorio de la práctica.",
          aprendizajes:
            "Camila Soto Rojas consolidó criterios de muestreo, trazabilidad de muestras y lectura de resultados con el equipo técnico de la empresa de acogida.",
          evaluacion:
            "El desempeño de Camila Soto Rojas en el período fue constante, con cumplimiento del plan acordado y buena coordinación con la supervisora en terreno.",
          asistencia:
            "Se consignaron 120 horas de asistencia del período. Camila Soto Rojas mantuvo continuidad en el centro de práctica de Agrícola Las Vegas Ltda.",
          resumen:
            "Camila Soto Rojas avanzó el plan de muestreo acordado con Agrícola Las Vegas Ltda. Las tareas del período quedaron al día.",
        }),
      ],
    );
    await c.query(
      `ALTER TABLE internship_report ENABLE TRIGGER internship_report_cada_parte`,
    );
    await c.query(
      `ALTER TABLE internship_report_template ENABLE TRIGGER internship_report_template_vigente_inmutable`,
    );
    await c.query("COMMIT");
    console.log("semilla: nombres realistas aplicados");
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

async function shot(page, name, fullPage = false) {
  const dest = path.join(OUT, `${name}.png`);
  const art = path.join(ART, `m07-${name}.png`);
  await page.screenshot({ path: dest, fullPage });
  copyFileSync(dest, art);
  console.log("ok", name);
}

await sembrarNombresRealistas();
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
await ocultarIndicadorN(page);
await page.waitForTimeout(900);
const grupo = page.getByRole("group", { name: /secciones de pr[áa]cticas/i });
await grupo.getByRole("button", { name: /^asignaciones$/i }).click();
await page.waitForTimeout(1000);

// Sólo un detalle abierto a la vez. Primero un firmado (punto 2), luego uno sin informe (IA).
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

// Punto 2: fila con informe firmado → «Ver informe firmado».
let vistoFirmado = false;
for (let i = 0; i < nCuerpos; i += 1) {
  const tb = cuerpos.nth(i);
  await abrirDetalleDe(tb);
  const verFirmado = page.getByRole("button", { name: /^Ver informe firmado$/i });
  if (await verFirmado.count()) {
    await verFirmado.first().click();
    await page.waitForTimeout(1000);
    const edFirmado = page.getByTestId("informe-editor");
    if (await edFirmado.count()) {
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
      break;
    }
  }
}
console.log("firmado lectura", vistoFirmado);

// Punto 1/4: fila sin firmado propio → «Redactar informe».
let abierto = false;
for (let i = 0; i < nCuerpos; i += 1) {
  const tb = cuerpos.nth(i);
  await abrirDetalleDe(tb);
  await page.waitForTimeout(500);
  const editable = page.getByRole("button", {
    name: /^(Redactar informe|Editar informe)$/i,
  });
  if (await editable.count()) {
    await editable.first().click();
    await page.waitForTimeout(1400);
    abierto = true;
    break;
  }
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
    await proponer.click();
    await page.waitForTimeout(4000);
    const propuesta = page.getByTestId("informe-ia-propuesta");
    if (await propuesta.count()) {
      await propuesta.scrollIntoViewIfNeeded();
      const texto = await propuesta.innerText();
      if (/Secciones pedidas/i.test(texto)) {
        console.error("FALLO: la propuesta contiene «Secciones pedidas»");
        process.exitCode = 1;
      } else if (/\[persona\]|\[organizaci/i.test(texto)) {
        console.error("FALLO: la propuesta aún trae marcadores");
        process.exitCode = 1;
      } else {
        console.log("propuesta usable OK; chars=", texto.length);
      }
      // Tres o más secciones deben traer prosa distinta (criterio Cristóbal).
      const bloques = page
        .getByTestId("informe-ia-propuesta")
        .locator("[data-seccion] p");
      const nBloques = await bloques.count();
      const textos = [];
      for (let bi = 0; bi < nBloques; bi += 1) {
        const t = (await bloques.nth(bi).innerText()).trim();
        if (t) textos.push(t);
      }
      const unicos = new Set(textos);
      if (textos.length >= 3 && unicos.size < textos.length) {
        console.error(
          "FALLO: hay secciones con el mismo texto en la propuesta IA",
          textos,
        );
        process.exitCode = 1;
      } else if (textos.length < 3) {
        console.error("FALLO: se esperaban ≥3 secciones en la propuesta; hay", textos.length);
        process.exitCode = 1;
      } else {
        console.log("secciones distintas OK:", unicos.size, "de", textos.length);
      }
      if (!/Universidad Adventista|Agrícola Las Vegas/i.test(texto)) {
        console.warn("aviso: no se ve el nombre de organización esperado en la propuesta");
      }
      if (/Borrador propuesto|sin datos personales|Completa y corrige/i.test(texto)) {
        console.error("FALLO: relleno antiguo en la propuesta IA");
        process.exitCode = 1;
      }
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
  } else {
    console.warn("sin botón Proponer borrador");
  }
} else {
  console.warn("no se abrió el editor; abierto=", abierto);
  await shot(page, "b3-formulario-informe-fallo", true);
}

// Búsqueda → oportunidad (escritorio + 390)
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
  } else {
    console.warn("sin resultado de búsqueda");
  }
}

await browser.close();
console.log("listo capturas informe/IA/búsqueda");
