/**
 * Validación E2E del prototipo CONECTADO (http://localhost:8787/prototipo) con Playwright.
 * Recorre el flujo esperado del VS-01 (Paquete §I): login → contexto (multi-membresía,
 * revocada deshabilitada) → Mi trabajo → registrar necesidad → IA (aplicar con edición,
 * UI-06) → convertir (7 pasos + modal) → desafío no publicado → historial de auditoría
 * real → IA caída (503 degradado) → aislamiento por tenant al cambiar de persona.
 *
 *   node src/demo/validate-flow.mjs        (requiere el server en :8787 y Microsoft Edge)
 */
import { chromium } from "playwright-core";

const BASE = "http://localhost:8787";
const resultados = [];
const check = (nombre, ok, extra = "") => {
  resultados.push({ nombre, ok });
  console.log(`${ok ? "  ✓" : "  ✗"} ${nombre}${extra ? " — " + extra : ""}`);
};

const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const erroresConsola = [];
page.on("console", (m) => { if (m.type() === "error") erroresConsola.push(m.text()); });
page.on("pageerror", (e) => erroresConsola.push(String(e)));

try {
  // WF-01 → WF-02
  await page.goto(BASE + "/prototipo");
  check("La página carga y es la versión conectada", (await page.title()).includes("conectado"));
  await page.click("#btn-entrar");
  await page.waitForSelector('section[data-p="contexto"]:not(.oculto)');
  const opts = await page.$$('#lista-ctx .opt');
  check("WF-02: María Fuentes ve sus 3 membresías (desde la API)", opts.length === 3, `${opts.length} opciones`);
  const revocada = await page.$('#lista-ctx .opt[disabled]');
  check("WF-02: la membresía revocada aparece deshabilitada (VT-IAM-RF-010)", !!revocada,
    revocada ? (await revocada.innerText()).split("\n")[0] : "no encontrada");

  // WF-03
  await page.click("#btn-continuar");
  await page.waitForSelector('section[data-p="home"]:not(.oculto)');
  check("WF-03: contexto activo visible en el chip", (await page.textContent("#chip-org")).includes("Adventista"));
  await page.waitForSelector("#home-filas tr");
  check("WF-03: la necesidad sembrada llega desde GET /needs",
    (await page.textContent("#home-filas")).includes("Pérdidas post-cosecha"));

  // WF-05: registrar necesidad
  await page.click('section[data-p="home"] [data-ir="nueva"]');
  await page.fill("#n-titulo", "Riego tecnificado en secano interior");
  await page.fill("#n-desc", "Validación E2E del flujo conectado.");
  check("WF-05: la organización derivada del contexto no es editable", await page.isDisabled("#n-org"));
  await page.click("#btn-guardar-seguir");
  await page.waitForSelector('section[data-p="detalle"]:not(.oculto)');
  check("WF-05→WF-07: POST /needs creó y abrió el detalle",
    (await page.textContent("#d-titulo")) === "Riego tecnificado en secano interior");

  // WF-06: IA — aplicar con edición (UI-06)
  await page.click("#btn-ia");
  await page.waitForSelector("#ia-salida .sug", { timeout: 8000 });
  check("WF-06: la API devolvió sugerencias del agente AI-01 (mock del contrato)",
    (await page.$$("#ia-salida .sug")).length === 4);
  const sug = (await page.$$("#ia-salida .sug"))[0];
  await (await sug.$('[data-a="ed"]')).click();
  await sug.$eval("textarea", (t) => { t.value = t.value + " [EDITADO EN E2E]"; });
  await (await sug.$('[data-a="ap"]')).click();
  await page.waitForSelector("#d-estructura:not(.oculto)");
  const estructura = await page.textContent("#d-estructura-cuerpo");
  check("UI-06: aplicar tras editar usa el TEXTO EDITADO", estructura.includes("[EDITADO EN E2E]"));
  check("UI-06: el bloque queda rotulado 'con edición'", estructura.includes("con edición"));

  // WF-08: conversión (7 pasos + modal) → WF-09
  await page.click("#btn-convertir");
  for (let i = 0; i < 6; i++) await page.click("#btn-siguiente");
  await page.click("#btn-siguiente"); // paso 7 → modal
  await page.waitForSelector("#velo-modal:not([hidden])");
  await page.click("#modal-si");
  await page.waitForSelector('section[data-p="desafio"]:not(.oculto)');
  check("WF-08→WF-09: POST /actions/convert creó el desafío",
    (await page.textContent("#c-titulo")).includes("Riego tecnificado"));
  check("WF-09: indicación explícita de no publicado",
    (await page.textContent('section[data-p="desafio"]')).includes("No publicado"));
  await page.screenshot({ path: "src/demo/capturas/desafio.png" });

  // WF-10: historial = auditoría real del servidor
  await page.click('section[data-p="desafio"] [data-ir="historial"]');
  await page.waitForSelector("#tl li");
  const tl = await page.textContent("#tl");
  check("WF-10: historial con creación de la necesidad", tl.includes("Necesidad creada"));
  check("WF-10: historial con asistencia IA", tl.includes("Asistencia IA utilizada"));
  check("WF-10: historial con 'aplicada con edición'", tl.includes("aplicada con edición"));
  check("WF-10: historial con creación del desafío", tl.includes("Desafío en borrador creado"));
  await page.screenshot({ path: "src/demo/capturas/historial.png" });

  // IA caída → 503 degradado (VT-NFR-RES-002). Volver al detalle como lo haría una persona:
  // pestaña "Necesidades y desafíos" → clic en la fila de la necesidad.
  await page.click("#ia-off");
  await page.click('nav.tabs button[data-ir="lista"]');
  await page.waitForSelector('section[data-p="lista"]:not(.oculto)');
  await page.click('#lista-filas tr[data-ir="detalle"]');
  await page.waitForSelector('section[data-p="detalle"]:not(.oculto)');
  await page.click("#btn-ia");
  await page.waitForSelector("#ia-caida:not(.oculto)", { timeout: 8000 });
  check("IA caída: 503 VT_AI_PROVIDER_UNAVAILABLE degrada sin bloquear", true);
  await page.click("#ia-off"); // restaurar

  // Aislamiento por tenant: cambiar de persona
  await page.selectOption("#persona", { label: "Rodrigo Pérez" });
  await page.waitForSelector('section[data-p="contexto"]:not(.oculto)');
  check("Cambio de persona: una sola membresía (Agrícola Las Vegas)",
    (await page.$$("#lista-ctx .opt")).length === 1);
  await page.click("#btn-continuar");
  await page.waitForSelector('section[data-p="home"]:not(.oculto)');
  await page.waitForSelector("#home-filas tr");
  const homeB = await page.textContent("#home-filas");
  check("Aislamiento: Rodrigo NO ve las needs de UnACh (RLS emulada)",
    !homeB.includes("Pérdidas post-cosecha") && !homeB.includes("Riego tecnificado"));
  check("Aislamiento: Rodrigo SÍ ve su propia need", homeB.includes("Trazabilidad de origen en miel"));
  await page.screenshot({ path: "src/demo/capturas/home-rodrigo.png" });

  // El 503 es INTENCIONAL (prueba de IA caida): el navegador loguea todo fetch no-2xx como error de consola.
  const inesperados = erroresConsola.filter((e) => !e.includes("503"));
  check("Sin errores de consola inesperados (el 503 de IA caida es deliberado)", inesperados.length === 0,
    inesperados.slice(0, 3).join(" - "));
} catch (e) {
  check("EXCEPCIÓN durante el recorrido", false, String(e).slice(0, 200));
} finally {
  await browser.close();
}

const fallas = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} verificaciones en verde`);
process.exit(fallas ? 1 : 0);
