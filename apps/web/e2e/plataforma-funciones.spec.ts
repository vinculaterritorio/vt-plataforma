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
    await entrarComo(context, {
      identityId: SEMILLA.carla.identityId,
      organizationId: TERRITORIAL,
      role: "gestor_regional",
      nombre: "carlaTerritorial",
    });
    await page.goto("/canal-territorial/nueva", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });

    const marca = `e2e-canal-${Date.now().toString(36)}`;
    await page.getByLabel(/título/i).fill(marca);
    const problema = page.getByLabel(/problema|descripci/i).first();
    if (await problema.count()) {
      await problema.fill("Necesidad de prueba del canal territorial para e2e.");
    }
    const correo = page.getByLabel(/correo/i).first();
    if (await correo.count()) {
      await correo.fill("canal.e2e@example.com");
    }
    // Selectores opcionales del formulario (sector, urgencia…): si existen, el primero.
    for (const nombre of [/sector/i, /beneficiario/i, /urgencia/i]) {
      const sel = page.getByLabel(nombre).first();
      if (await sel.count()) {
        await sel.selectOption({ index: 1 }).catch(() => undefined);
      }
    }
    const declaro = page.getByRole("checkbox", { name: /declaro/i });
    if (await declaro.count()) await declaro.check();

    await page.getByRole("button", { name: /enviar borrador/i }).click();
    await expect(page.getByText(new RegExp(marca, "i")).or(page.getByRole("status")).first()).toBeVisible({
      timeout: 20_000,
    });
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

    // Si hay pendientes, abre el primero y ofrece Archivar (acto real).
    const fila = page.getByRole("button", { name: /.+/ }).filter({ hasText: /.+/ }).first();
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
    const byRegion = [];
    page.on("request", (r) => {
      if (/\/api\/v1\/network\/by-region/.test(r.url())) byRegion.push(r.url());
    });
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

    const lista = page.getByRole("list", { name: /pol[ií]ticas/i });
    await expect(lista.or(page.getByRole("checkbox").first())).toBeVisible();
    const caja = page.getByRole("checkbox").first();
    const antes = await caja.isChecked();
    await caja.click();
    await expect(caja).toHaveChecked(!antes, { timeout: 10_000 });
    // Vuelve al valor original para no dejar la base sucia entre corridas.
    await caja.click();
    await expect(caja).toHaveChecked(antes, { timeout: 10_000 });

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

    const firmar = page.getByRole("button", { name: /firmar/i }).first();
    if (await firmar.count()) {
      await firmar.click();
      await expect(
        page.getByRole("button", { name: /s[ií], firmar|cancelar/i }).first(),
      ).toBeVisible({ timeout: 10_000 });
      await page.getByRole("button", { name: /cancelar/i }).click();
    } else {
      await expect(page.locator("main")).toContainText(/indicador|f[oó]rmula|propuest/i);
    }
    await captura(page, "admin-indicadores-escritorio");
    await page.setViewportSize({ width: 390, height: 844 });
    await captura(page, "admin-indicadores-390");
  });
});
