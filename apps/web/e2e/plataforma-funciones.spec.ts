/**
 * Cobertura e2e funcional de módulos que no tenían recorrido de punta a punta:
 * canal territorial, procesos, cifras del territorio, admin prácticas e
 * indicadores. Por rol; no sólo montaje.
 */
import { test, expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { entrarComo, SEMILLA } from "./sesion";
import { sentarEnPlataforma, soltarDePlataforma, consultar, valor, lit } from "./oraculo";
import { URL_WEB } from "./entorno";

const ART = "/opt/cursor/artifacts";
const CARLA = SEMILLA.carla.identityId;
const TERRITORIAL = "00000000-0000-4000-8000-000000000006";
const CUT_CHILLAN = "16101";
const SECTOR = "salud";
const CORREO = "canal.e2e@example.com";
const CABECERA_CSV =
  "communeCut;sectorCode;title;description;contactEmail;consent;beneficiaryKind;urgency";
const MARCA = `e2e-fn-${Date.now().toString(36)}`;

let puestoSentadoAqui = false;
const indicadoresSembrados: string[] = [];

test.beforeAll(() => {
  puestoSentadoAqui = sentarEnPlataforma(CARLA);
});

test.afterAll(() => {
  if (indicadoresSembrados.length) {
    for (const code of indicadoresSembrados) {
      consultar(`DELETE FROM indicator_definition WHERE code = ${lit(code)}`);
    }
  }
  if (puestoSentadoAqui) soltarDePlataforma(CARLA);
});

async function captura(page: Page, nombre: string) {
  await page.screenshot({
    path: path.join(ART, `m07-fn-${nombre}.png`),
    fullPage: false,
  });
}

function sidDe(context: BrowserContext): Promise<string> {
  return context.cookies().then((cs) => {
    const sid = cs.find((c) => c.name === "vt_sid")?.value;
    if (!sid) throw new Error("sin cookie vt_sid");
    return sid;
  });
}

async function apiPost(
  request: APIRequestContext,
  sid: string,
  ruta: string,
  cuerpo: unknown,
  extras: Record<string, string> = {},
) {
  return request.post(`${URL_WEB}/api/v1${ruta}`, {
    headers: {
      cookie: `vt_sid=${sid}`,
      "content-type": "application/json",
      ...extras,
    },
    data: cuerpo,
  });
}

/** Carla territorial deja un borrador del canal por el API. */
async function sembrarBorrador(
  context: BrowserContext,
  titulo: string,
): Promise<string> {
  const sid = await sidDe(context);
  const res = await apiPost(context.request, sid, "/needs", {
    title: titulo,
    description: `Texto del borrador «${titulo}».`,
    communeCut: CUT_CHILLAN,
    sectorCode: SECTOR,
    contactEmail: CORREO,
    beneficiaryKind: "personas",
    urgency: "media",
    consent: true,
  }, { "Idempotency-Key": randomUUID() });
  expect(res.status(), await res.text()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  return id;
}

function estadoEnBase(id: string): string {
  return valor(`SELECT status FROM need WHERE id = ${lit(id)}`);
}

/** Escucha 4xx/5xx de /api/v1 durante la navegación. */
function escucharFallosDeRed(page: Page): string[] {
  const fallos: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/api/v1") && r.status() >= 400) {
      fallos.push(`${r.status()} ${r.url()}`);
    }
  });
  return fallos;
}

test.describe("funciones · canal territorial", () => {
  test("Carla territorial envía un borrador por el canal", async ({ page, context }) => {
    test.setTimeout(60_000);
    await entrarComo(context, {
      identityId: SEMILLA.carla.identityId,
      organizationId: TERRITORIAL,
      role: "gestor_regional",
      nombre: "carlaTerritorial",
    });
    await page.goto("/canal-territorial/nueva", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });

    const marca = `${MARCA}-nueva`;
    await page.getByLabel("Título", { exact: true }).fill(marca);

    // Comuna es obligatoria: el rótulo ya no dice «(opcional)».
    await expect(page.getByRole("combobox", { name: /^Comuna$/ })).toBeVisible();
    await expect(page.getByRole("combobox", { name: /Comuna \(opcional\)/ })).toHaveCount(0);

    await page.getByRole("combobox", { name: /^Región$/ }).fill("Ñuble");
    await page.getByRole("option", { name: "Ñuble", exact: true }).click();
    await page.getByRole("combobox", { name: /^Comuna$/ }).fill("Chillán");
    await page.getByRole("option", { name: "Chillán", exact: true }).click();

    await page.getByRole("combobox", { name: "Sector" }).click();
    await page.getByRole("option").first().click();
    await page.getByRole("combobox", { name: "Tipo de beneficiario" }).click();
    await page.getByRole("option", { name: "Personas", exact: true }).click();
    await page.getByRole("combobox", { name: "Urgencia" }).click();
    await page.getByRole("option", { name: "Media", exact: true }).click();

    await page.getByLabel("El problema, con tus palabras").fill(
      "Necesidad de prueba del canal territorial para e2e.",
    );
    await page.getByLabel("Correo de tu organización").fill(CORREO);
    await page.getByRole("checkbox", { name: /Declaro que esta información/i }).check();

    const enviar = page.getByRole("button", { name: "Enviar borrador" });
    await expect(enviar).toBeEnabled({ timeout: 10_000 });
    await enviar.click();
    // Tras el envío real se navega a la ficha de la necesidad creada.
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(marca, {
      timeout: 15_000,
    });
    await captura(page, "canal-nueva-escritorio");
  });

  test("María admite y archiva borradores sembrados y queda el estado guardado", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);

    // Siembra con Carla territorial.
    await entrarComo(context, {
      identityId: SEMILLA.carla.identityId,
      organizationId: TERRITORIAL,
      role: "gestor_regional",
      nombre: "carlaTerritorial",
    });
    const tituloAdmitir = `${MARCA}-admitir`;
    const tituloArchivar = `${MARCA}-archivar`;
    const idAdmitir = await sembrarBorrador(context, tituloAdmitir);
    const idArchivar = await sembrarBorrador(context, tituloArchivar);
    expect(estadoEnBase(idAdmitir)).toBe("draft");
    expect(estadoEnBase(idArchivar)).toBe("draft");

    // Valida como María (mandato UnACh).
    await entrarComo(context, "maria");
    await page.goto("/canal-territorial/validacion", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /validaci[oó]n/i }),
    ).toBeVisible({ timeout: 20_000 });
    await captura(page, "canal-validacion-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "canal-validacion-390");
    await page.setViewportSize({ width: 1280, height: 800 });

    // —— Admitir ——
    // hasText con string = subcadena (sin new RegExp dinámico; tipado Playwright).
    const filaAdmitir = page.getByRole("row").filter({ hasText: tituloAdmitir });
    await expect(filaAdmitir).toBeVisible({ timeout: 15_000 });
    // La fila no es clicable: abre el título o el botón de la última celda.
    await filaAdmitir.getByRole("button").first().click();
    await expect(page.getByRole("button", { name: /^Admitir$/ })).toBeVisible({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: /^Admitir$/ }).click();
    await expect(page.getByText(/Borrador admitido/i)).toBeVisible({ timeout: 15_000 });
    expect(estadoEnBase(idAdmitir)).toBe("structured");

    // —— Archivar ——
    const filaArchivar = page.getByRole("row").filter({ hasText: tituloArchivar });
    await expect(filaArchivar).toBeVisible({ timeout: 15_000 });
    await filaArchivar.getByRole("button").first().click();
    await page.getByRole("button", { name: /^Archivar$/ }).click();
    const dialogo = page.locator("dialog").filter({ hasText: /Archivar este borrador/i });
    await expect(dialogo).toBeVisible({ timeout: 10_000 });
    await dialogo.getByRole("button", { name: /^Archivar$/ }).click();
    await expect(page.getByText(/Borrador archivado/i)).toBeVisible({ timeout: 15_000 });
    expect(estadoEnBase(idArchivar)).toBe("archived");
  });

  test("María fusiona una candidata sembrada", async ({ page, context }) => {
    test.setTimeout(90_000);

    await entrarComo(context, {
      identityId: SEMILLA.carla.identityId,
      organizationId: TERRITORIAL,
      role: "gestor_regional",
      nombre: "carlaTerritorial",
    });
    const tituloBase = `${MARCA}-fusion-base`;
    await sembrarBorrador(context, tituloBase);

    await entrarComo(context, "maria");
    const sid = await sidDe(context);
    const tituloRepetida = `${MARCA}-fusion-rep`;
    const csv = [
      CABECERA_CSV,
      `${CUT_CHILLAN};${SECTOR};${tituloRepetida};Misma comuna y sector que el borrador;${CORREO};true;personas;media`,
    ].join("\n");
    const carga = await apiPost(context.request, sid, "/canal-territorial/imports?aplicar=1", {
      csv,
    });
    expect(carga.status(), await carga.text()).toBe(200);

    await page.goto("/canal-territorial/candidatas", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });

    const fila = page.locator("li, article, [class*='fila']").filter({
      hasText: tituloRepetida,
    });
    await expect(fila.first()).toBeVisible({ timeout: 15_000 });
    await fila.first().getByRole("button", { name: /Es la misma: fusionar/i }).click();
    await expect(page.getByText(/vinculada al borrador/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(tituloRepetida)).toHaveCount(0);
    // Persistencia en base (igual que admitir/archivar e indicadores).
    const resolucion = valor(
      `SELECT resolucion FROM canal_carga_fila WHERE columnas->>'title' = ${lit(tituloRepetida)} ORDER BY resuelta_en DESC NULLS LAST LIMIT 1`,
    );
    expect(resolucion, "la fusión no quedó persistida en canal_carga_fila").toBe("fusionada");
    await captura(page, "canal-candidatas-escritorio");
  });
});

test.describe("funciones · procesos y cifras (GORE)", () => {
  test("gobierno regional abre Procesos sin 4xx/5xx de API", async ({ page, context }) => {
    await entrarComo(context, "gore");
    const fallos = escucharFallosDeRed(page);
    await page.goto("/procesos", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: /procesos/i })).toBeVisible({
      timeout: 20_000,
    });
    expect(fallos, fallos.join(" | ")).toEqual([]);
    await captura(page, "procesos-gore-escritorio");
  });

  test("gobierno regional abre Cifras del territorio sin 4xx/5xx de API", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "gore");
    const fallos = escucharFallosDeRed(page);
    await page.goto("/territorio/cifras", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /cifras|territorio/i }),
    ).toBeVisible({ timeout: 20_000 });
    expect(fallos, fallos.join(" | ")).toEqual([]);
    await captura(page, "cifras-gore-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "cifras-gore-390");
  });

  test("universidad en cifras/procesos no pide regional-observation (consola limpia de 403)", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    const fallos: string[] = [];
    page.on("response", (r) => {
      if (
        r.url().includes("/regional-observation/") &&
        r.status() >= 400
      ) {
        fallos.push(`${r.status()} ${r.url()}`);
      }
    });
    await page.goto("/territorio/cifras", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
    await page.goto("/procesos", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
    expect(fallos, fallos.join(" | ")).toEqual([]);
  });
});

test.describe("funciones · financiamiento (captura)", () => {
  test("lista con fecha comprobada sin partir", async ({ page, context }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/funding", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Financiamiento" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/comprobadas el \d{2}-\d{2}-\d{4}/).first()).toBeVisible({
      timeout: 10_000,
    });
    await captura(page, "funding-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "funding-390");
  });
});

test.describe("funciones · admin con platform_admin", () => {
  test("Carla administra políticas de /admin/practicas y las guarda", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/admin/practicas", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /pr[aá]cticas|pol[ií]ticas/i }),
    ).toBeVisible({ timeout: 20_000 });

    await expect(page.getByRole("list", { name: "Políticas de prácticas" })).toBeVisible();
    // Sin jerga de canales A/B/C ni «assignment».
    await expect(page.locator("main")).not.toContainText(/canal [ABC]|assignment|El API/i);

    const caja = page.getByRole("checkbox", {
      name: "La universidad postula en nombre del estudiante",
    });
    await expect(caja).toBeVisible();
    const antes = await caja.isChecked();
    const patch = page.waitForResponse(
      (r) =>
        /\/api\/v1\/admin\/practicas\/politicas/.test(r.url()) && r.request().method() === "PATCH",
    );
    await caja.click();
    expect((await patch).ok()).toBeTruthy();
    await expect.poll(async () => caja.isChecked()).toBe(!antes);

    const patch2 = page.waitForResponse(
      (r) =>
        /\/api\/v1\/admin\/practicas\/politicas/.test(r.url()) && r.request().method() === "PATCH",
    );
    await caja.click();
    expect((await patch2).ok()).toBeTruthy();
    await expect.poll(async () => caja.isChecked()).toBe(antes);

    await captura(page, "admin-practicas-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "admin-practicas-390");
  });

  test("Carla firma un indicador sembrado y queda firmado", async ({ page, context }) => {
    test.setTimeout(60_000);
    const code = `ZQ-E2E-${Date.now().toString(36).toUpperCase()}`;
    const nombre = `Fórmula e2e ${code}`;
    indicadoresSembrados.push(code);
    consultar(
      `INSERT INTO indicator_definition
         (code, name, formula_numerator, formula_denominator, exclusions, window_label,
          freshness_hours, unit, scope_level, source_ref)
       VALUES (${lit(code)}, ${lit(nombre)}, 'nº de cosas', 'nº de casos',
               'exclusiones de prueba', 'Mes', 24, 'tasa', 'organizacion',
               'fuente e2e plataforma-funciones')`,
    );

    await entrarComo(context, "carla");
    await page.goto("/admin/indicadores", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /indicador/i }),
    ).toBeVisible({ timeout: 20_000 });

    // Sin códigos M-0x a la vista en la lista.
    await expect(page.locator("main")).not.toContainText(/\bM-0\d\b/);

    const tarjeta = page.getByTestId(`firma-${code}`);
    await expect(tarjeta).toBeVisible({ timeout: 15_000 });
    await tarjeta.getByRole("button", { name: /Firmar la fórmula/ }).click();
    const dialogo = page.locator("dialog").filter({ hasText: /Firmar la fórmula/ });
    await expect(dialogo).toBeVisible({ timeout: 10_000 });
    await expect(dialogo).not.toContainText(/\bM-0\d\b/);
    await dialogo.getByRole("button", { name: "Sí, firmar la fórmula" }).click();
    await expect(page.getByRole("status")).toContainText("Firmada:", { timeout: 15_000 });
    await expect(page.getByRole("status")).toContainText(nombre, { timeout: 15_000 });
    await expect(tarjeta).toContainText(/Firmada/i);
    expect(valor(`SELECT status FROM indicator_definition WHERE code = ${lit(code)}`)).toBe(
      "firmada",
    );

    await captura(page, "admin-indicadores-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "admin-indicadores-390");
  });
});
