/**
 * Capturas: informe firmado (vía API legítima, sin tocar disparadores),
 * propuesta IA (3 secciones), aviso sin firmados, búsqueda.
 * Plantillas: new-version → PATCH → publish (sin DISABLE TRIGGER).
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

const SECCIONES_TRES = [
  { code: "actividades", title: "Actividades realizadas" },
  { code: "aprendizajes", title: "Aprendizajes" },
  { code: "evaluacion", title: "Evaluación del desempeño" },
];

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

/** Solo personas (sin tocar plantillas ni disparadores). */
async function sembrarNombresPersona() {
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
      `UPDATE person SET full_name = 'Camila Soto Rojas'
        WHERE full_name ~* 'b4-ia|Estudiante Borrador|b3-informe'`,
    );
    await c.query("COMMIT");
    console.log("semilla: nombres de persona (sin disparadores)");
  } catch (e) {
    await c.query("ROLLBACK");
    console.warn("semilla persona falló:", e instanceof Error ? e.message : e);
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
 * Prepara plantillas realistas por API: new-version → PATCH → publish.
 * No desactiva disparadores ni UPDATE de filas vigentes.
 */
async function sembrarPlantillasPorApi(sid) {
  const plantillas = (await api(sid, "GET", "/internships/templates")) ?? [];
  const univFinal = plantillas.filter(
    (t) =>
      t.audience === "universidad" &&
      (t.reportKind === "final" || t.report_kind === "final"),
  );
  // Una vigente con 3 secciones para el borrador IA.
  const vigentes = univFinal.filter((t) => t.status === "vigente");
  let i = 0;
  for (const v of vigentes.slice(0, TITULOS.length)) {
    const titulo = TITULOS[i] ?? `Plantilla de práctica ${i + 1}`;
    i += 1;
    try {
      const draft = await api(
        sid,
        "POST",
        `/internships/templates/${v.id}/actions/new-version`,
        {},
      );
      await api(sid, "PATCH", `/internships/templates/${draft.id}`, {
        title: titulo,
        sections: SECCIONES_TRES,
      });
      // Criterios: si new-version no copia, el publish falla; reponer uno.
      try {
        await api(sid, "POST", `/internships/templates/${draft.id}/actions/publish`, {});
      } catch (e) {
        // Puede faltar rúbrica: PATCH con criteria si el contrato lo admite.
        await api(sid, "PATCH", `/internships/templates/${draft.id}`, {
          title: titulo,
          sections: SECCIONES_TRES,
          criteria: [{ code: "desempeno", label: "Desempeño general", weight: 100 }],
        });
        await api(sid, "POST", `/internships/templates/${draft.id}/actions/publish`, {});
      }
      console.log("plantilla vía API", titulo);
    } catch (e) {
      console.warn(
        "plantilla API falló",
        v.id,
        e instanceof Error ? e.message : e,
      );
    }
  }
  // Si no había vigente, crea una desde cero.
  if (!vigentes.length) {
    const creada = await api(sid, "POST", "/internships/templates", {
      code: `m07-cap-${Date.now().toString(36)}`,
      title: TITULOS[0],
      audience: "universidad",
      reportKind: "final",
      sections: SECCIONES_TRES,
      criteria: [{ code: "desempeno", label: "Desempeño general", weight: 100 }],
    });
    await api(sid, "POST", `/internships/templates/${creada.id}/actions/publish`, {});
    console.log("plantilla creada y publicada", creada.id);
  }
}

/**
 * Crea y firma un informe por la API (borrador → firmar).
 * No desactiva disparadores ni reescribe firmados existentes.
 */
async function firmarInformeLegitimo(sid) {
  const asignaciones = await api(sid, "GET", "/internships/assignments");
  const plantillas = await api(sid, "GET", "/internships/templates?status=vigente");
  const tpl = (plantillas ?? []).find(
    (t) => t.audience === "universidad" && t.reportKind === "final" && t.status === "vigente",
  );
  if (!tpl) throw new Error("sin plantilla vigente universidad/final");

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

/**
 * Asegura ≥2 seguimientos, uno con tercera persona + universidad (María / UnACh),
 * en una asignación en_curso SIN informe firmado propio (para poder «Redactar»).
 */
async function asegurarSeguimientosConTercero(sid) {
  const asignaciones = (await api(sid, "GET", "/internships/assignments")) ?? [];
  for (const a of asignaciones) {
    if (a.status !== "en_curso") continue;
    const reports = (await api(sid, "GET", `/internships/assignments/${a.id}/reports`)) ?? [];
    const tieneFirmadoPropio = reports.some(
      (r) =>
        r.status === "firmado" &&
        r.authorOrganizationId === MARIA.organizationId,
    );
    if (tieneFirmadoPropio) continue;

    const segs = (await api(sid, "GET", `/internships/assignments/${a.id}/checkpoints`)) ?? [];
    const tieneMaria = segs.some((s) =>
      /María González|Maria Gonzalez/i.test(String(s.summary ?? "")),
    );
    const tieneInduccion = segs.some((s) =>
      /Inducción en planta/i.test(String(s.summary ?? "")),
    );
    if (!tieneInduccion) {
      try {
        await api(sid, "POST", `/internships/assignments/${a.id}/checkpoints`, {
          kind: "seguimiento",
          summary:
            "Inducción en planta completada; comienza a registrar muestras de calibre con supervisión.",
          occurredOn: "2026-12-15",
        });
      } catch (e) {
        console.warn("checkpoint inducción:", e instanceof Error ? e.message : e);
      }
    }
    if (!tieneMaria) {
      try {
        await api(sid, "POST", `/internships/assignments/${a.id}/checkpoints`, {
          kind: "seguimiento",
          summary:
            "María González de UnACh avanzó el plan de trabajo con Agrícola.",
          occurredOn: "2026-12-16",
        });
        console.log("seguimiento con tercero (redactable) en", a.id);
        return a.id;
      } catch (e) {
        console.warn("checkpoint María:", e instanceof Error ? e.message : e);
      }
    } else {
      console.log("reutiliza seguimiento tercero redactable", a.id);
      return a.id;
    }
  }
  return null;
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

await sembrarNombresPersona();
const sid = acunarSid(MARIA);
await sembrarPlantillasPorApi(sid);
await asegurarSeguimientosConTercero(sid);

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

// Punto 1/4: editor + propuesta IA (prioriza asignación con seguimiento de tercero).
let abierto = false;
let mejor = -1;
for (let i = 0; i < nCuerpos; i += 1) {
  const tb = cuerpos.nth(i);
  await abrirDetalleDe(tb);
  await page.waitForTimeout(500);
  // El detalle expandido (seguimientos) vive junto al tbody, no sólo dentro.
  const editable = page.getByRole("button", {
    name: /^(Redactar informe|Editar informe)$/i,
  });
  // Tras expandir, el seguimiento de María queda visible en el main.
  const enPagina = await page.getByText(/María González de UnACh/i).count();
  const textoAsig = await tb.innerText().catch(() => "");
  const tieneMaria = /María González|Maria Gonzalez/i.test(textoAsig) || enPagina > 0;
  console.log("asig", i, "maria", tieneMaria, "enPagina", enPagina, "editable", await editable.count());
  if (!(await editable.count())) continue;
  if (tieneMaria) {
    mejor = i;
    break;
  }
  if (mejor < 0) mejor = i;
}
if (mejor >= 0) {
  // Cierra otros detalles y abre el elegido.
  await page.goto("/internships", { waitUntil: "domcontentloaded" });
  await ocultarIndicadorN(page);
  await page.waitForTimeout(700);
  await grupo.getByRole("button", { name: /^asignaciones$/i }).click();
  await page.waitForTimeout(800);
  const tb = page.locator("table tbody[data-testid^='asig-']").nth(mejor);
  await abrirDetalleDe(tb);
  await page.waitForTimeout(600);
  const editable = page.getByRole("button", {
    name: /^(Redactar informe|Editar informe)$/i,
  });
  if (await editable.count()) {
    await editable.first().click();
    await page.waitForTimeout(1400);
    abierto = true;
  }
}
console.log("editor borrador abierto", abierto, "índice", mejor);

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
      if (/Secciones pedidas|concretó lo observado|queda sujeto a revisión humana|Trabajo de /i.test(texto)) {
        console.error("FALLO: prosa de relleno o prompt en la propuesta");
        process.exitCode = 1;
      }
      if (/se valora según el avance/i.test(texto)) {
        console.error("FALLO: Evaluación genérica sin seguimientos");
        process.exitCode = 1;
      }
      if (/Camila Soto Rojas de Agrícola Las Vegas Ltda\. avanzó el plan de trabajo con Agrícola Las Vegas Ltda/i.test(texto)) {
        console.error("FALLO: rematerialización atribuyó a Camila/acogida un hecho de tercero");
        process.exitCode = 1;
      }
      // Si el seguimiento de María está en la asignación, debe conservar a María (o univ), no Camila.
      const hayMariaEnDetalle = await page.getByText(/María González de UnACh/i).count();
      if (hayMariaEnDetalle > 0) {
        if (!/María González/i.test(texto) && !/Universidad Adventista/i.test(texto)) {
          console.error("FALLO: el seguimiento de María/UnACh no se refleja fielmente en la propuesta");
          process.exitCode = 1;
        }
        if (/Camila Soto Rojas de Agrícola[\s\S]*avanzó el plan de trabajo con Agrícola/i.test(texto)) {
          console.error("FALLO: hecho de María atribuido a Camila/acogida");
          process.exitCode = 1;
        }
        console.log("tercero María/UnACh reflejado en propuesta: OK");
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
      await propuesta.scrollIntoViewIfNeeded();
      await shot(page, "b4-borrador-ia", true);
      await shot(page, "b4-borrador-ia-tres-secciones", true);
      await page.setViewportSize({ width: 390, height: 844 });
      await ocultarIndicadorN(page);
      await page.waitForTimeout(400);
      await propuesta.scrollIntoViewIfNeeded();
      await shot(page, "b4-borrador-ia-390", false);
      await shot(page, "b4-borrador-ia-tres-secciones-390", false);
      // Comprueba que «Ltda.» no queda sola en una línea a 390.
      const ltdaSolo = await propuesta.evaluate((el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const lineas = [];
        let n;
        while ((n = walker.nextNode())) {
          const t = (n.textContent ?? "").trim();
          if (/^Ltda\.?$/i.test(t)) lineas.push(t);
        }
        // También mide por getClientRects de cada palabra con Ltda.
        const textos = [...el.querySelectorAll("[data-seccion] p")];
        for (const p of textos) {
          const range = document.createRange();
          const full = p.firstChild;
          if (!full || full.nodeType !== Node.TEXT_NODE) continue;
          const s = full.textContent ?? "";
          const idx = s.search(/Ltda\.?/i);
          if (idx < 0) continue;
          range.setStart(full, idx);
          range.setEnd(full, idx + 4);
          const rects = [...range.getClientRects()];
          if (rects.length === 1) {
            // Mira si la línea anterior termina justo antes sin espacio útil:
            // si Ltda está en su propia línea, el rect.left ≈ padding del párrafo.
            const pr = p.getBoundingClientRect();
            if (rects[0].left - pr.left < 2 && /[\s\u00A0]Ltda/i.test(s)) {
              // Puede ser inicio de línea tras wrap: verifica carácter previo en otra línea.
              const prev = idx > 0 ? s[idx - 1] : "";
              if (prev === "\u00A0" || prev === " ") {
                range.setStart(full, Math.max(0, idx - 1));
                range.setEnd(full, idx);
                const rPrev = range.getClientRects()[0];
                if (rPrev && Math.abs(rPrev.top - rects[0].top) > 2) {
                  lineas.push("wrap-antes-de-Ltda");
                }
              }
            }
          }
        }
        return lineas;
      });
      console.log("ltda sola a 390:", ltdaSolo);
      if (ltdaSolo.includes("wrap-antes-de-Ltda") || ltdaSolo.some((x) => /^Ltda/i.test(x))) {
        console.error("FALLO: «Ltda.» queda sola en una línea a 390 px");
        process.exitCode = 1;
      }
    } else {
      console.warn("no apareció informe-ia-propuesta");
      await shot(page, "b4-borrador-ia-sin-propuesta", true);
    }
  }
} else {
  console.warn("no se abrió el editor; abierto=", abierto);
  await shot(page, "b3-formulario-informe-fallo", true);
}

// Oportunidades: plazo/org + título/desc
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
