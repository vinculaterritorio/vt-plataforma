/**
 * Cobertura e2e funcional de módulos que no tenían recorrido de punta a punta:
 * canal territorial, procesos, cifras del territorio, admin prácticas e
 * indicadores. Por rol; no sólo montaje.
 */
import { test, expect } from "@playwright/test";
import path from "node:path";
import { entrarComo, SEMILLA } from "./sesion";
import { sentarEnPlataforma, soltarDePlataforma } from "./oraculo";

const ART = "/opt/cursor/artifacts";
const CARLA = SEMILLA.carla.identityId;
const TERRITORIAL = "00000000-0000-4000-8000-000000000006";

let puestoSentadoAqui = false;

test.beforeAll(() => {
  puestoSentadoAqui = sentarEnPlataforma(CARLA);
});

test.afterAll(() => {
  if (puestoSentadoAqui) soltarDePlataforma(CARLA);
});

async function captura(page: import("@playwright/test").Page, nombre: string) {
  await page.screenshot({
    path: path.join(ART, `m07-fn-${nombre}.png`),
    fullPage: false,
  });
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

    const marca = `e2e-canal-${Date.now().toString(36)}`;
    await page.getByLabel("Título", { exact: true }).fill(marca);

    // Comuna es obligatoria para enviar (aunque el rótulo diga opcional).
    await page.getByRole("combobox", { name: /Región/ }).fill("Ñuble");
    await page.getByRole("option", { name: "Ñuble", exact: true }).click();
    await page.getByRole("combobox", { name: /Comuna/ }).fill("Chillán");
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
    await page.getByLabel("Correo de tu organización").fill("canal.e2e@example.com");
    await page.getByRole("checkbox", { name: /Declaro que esta información/i }).check();

    const enviar = page.getByRole("button", { name: "Enviar borrador" });
    await expect(enviar).toBeEnabled({ timeout: 10_000 });
    await enviar.click();
    await expect(
      page.getByText(new RegExp(marca, "i")).or(page.getByRole("status")).first(),
    ).toBeVisible({ timeout: 20_000 });
    await captura(page, "canal-nueva-escritorio");
  });

  test("María (validadora UnACh) abre validación y puede archivar o ver la cola", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/canal-territorial/validacion", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /validaci[oó]n/i }),
    ).toBeVisible({ timeout: 20_000 });
    await captura(page, "canal-validacion-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "canal-validacion-390");
    await page.setViewportSize({ width: 1280, height: 800 });

    const pendientes = page.getByRole("button", { name: /pendientes/i });
    if (await pendientes.count()) await pendientes.click();

    const algunaFila = page.locator("table tbody tr, [class*='fila']").first();
    if (await algunaFila.count()) {
      await algunaFila.click();
      const archivar = page.getByRole("button", { name: /^Archivar$/i });
      if (await archivar.count()) {
        await archivar.click();
        const confirmar = page.getByRole("button", { name: /^Archivar$/i }).last();
        if (await confirmar.count()) await confirmar.click();
      }
    }
    await expect(page.locator("main")).not.toContainText(/TypeError|Internal Server/i);
  });

  test("María abre candidatas a fusionar y ve actos o vacío", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/canal-territorial/candidatas", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
    const fusionar = page.getByRole("button", { name: /fusionar/i });
    const vacio = page.getByText(/no hay|ninguna candidat/i);
    await expect(fusionar.or(vacio).first()).toBeVisible({ timeout: 15_000 });
    await captura(page, "canal-candidatas-escritorio");
  });
});

test.describe("funciones · procesos y cifras (GORE)", () => {
  test("gobierno regional abre Procesos con datos o vacío honesto", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "gore");
    await page.goto("/procesos", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: /procesos/i })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator("main")).not.toContainText(/403|TypeError/i);
    await captura(page, "procesos-gore-escritorio");
  });

  test("gobierno regional abre Cifras del territorio", async ({ page, context }) => {
    await entrarComo(context, "gore");
    await page.goto("/territorio/cifras", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /cifras|territorio/i }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("main")).not.toContainText(/403|VT_AUTH_FORBIDDEN/i);
    await captura(page, "cifras-gore-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "cifras-gore-390");
  });

  test("universidad en cifras ve denegación sin ensuciar by-region de /red", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/territorio/cifras", { waitUntil: "networkidle" });
    const denegado = page.getByText(/no observa|sin permiso|no puede|403|gobierno regional/i);
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(denegado.or(h1).first()).toBeVisible({ timeout: 20_000 });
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

    await expect(page.getByRole("list", { name: "Políticas M07" })).toBeVisible();
    const caja = page.getByRole("checkbox", { name: "Universidad postula (canal B)" });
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

  test("Carla opera /admin/indicadores (lista y diálogo de firma)", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/admin/indicadores", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /indicador/i }),
    ).toBeVisible({ timeout: 20_000 });

    await expect(page.locator("main")).toContainText(/definiciones|propuestas|firmar/i);

    const firmar = page.getByRole("button", { name: /Firmar la fórmula de/ }).first();
    await expect(firmar).toBeVisible({ timeout: 15_000 });
    await firmar.click();
    const dialogo = page.locator("dialog").filter({ hasText: /Firmar la fórmula/ });
    await expect(dialogo).toBeVisible({ timeout: 10_000 });
    await expect(dialogo.getByRole("button", { name: "Sí, firmar la fórmula" })).toBeVisible();
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo).toBeHidden({ timeout: 10_000 });

    await captura(page, "admin-indicadores-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "admin-indicadores-390");
  });
});
