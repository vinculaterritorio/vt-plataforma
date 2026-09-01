/**
 * T-QA UI — mismo login OIDC que el harness HTTP. Cero cookie inventada.
 * Contrato: gobernanza/MATRIZ_ACEPTACION_VS01.md
 */
import { test, expect, type Page } from "@playwright/test";

const TITLE_FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const TITLE_MIEL = "Trazabilidad de origen en miel";

async function loginAs(page: Page, persona: "María Fuentes" | "Rodrigo Pérez" | "Carla Muñoz") {
  await page.goto("/login");
  await page.getByRole("button", { name: `Ingresar como ${persona}` }).click();
  await page.waitForURL((url) => url.port === "3000" && !url.pathname.startsWith("/login"), {
    timeout: 45_000,
  });
}

test.describe("T-QA UI matriz por rol", () => {
  test("María: Elegir contexto → UnACh frambuesa → CTA /needs/new → borrador visible", async ({
    page,
  }) => {
    await loginAs(page, "María Fuentes");
    await expect(page.getByRole("button", { name: /Elegir contexto/ })).toBeVisible();

    await page.getByRole("button", { name: /Elegir contexto/ }).click();
    await page
      .getByRole("button", { name: "Universidad Adventista de Chile, Gestor institucional" })
      .click();

    await expect(page.getByText("Gestor institucional")).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_FRAMBUESA }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_MIEL })).toHaveCount(0);
    await expect(page.getByText("Compartible con ST")).toHaveCount(0);

    await page.getByRole("link", { name: "Registrar necesidad" }).click();
    await expect(page).toHaveURL(/\/needs\/new/);
    await expect(page.getByRole("heading", { name: "Registrar necesidad" })).toBeVisible();

    const stamp = `T-QA UI ${Date.now()}`;
    await page.getByLabel("Título").fill(stamp);
    await page.getByLabel("Descripción").fill("Borrador privado de la matriz UI.");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}/i, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Ayúdame a estructurar" })).toBeVisible();
    await page.getByRole("button", { name: "Ayúdame a estructurar" }).click();
    await expect(page.getByText("Síntesis del problema")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Aplicar" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Sugerencia aplicada" })).toBeVisible();

    await page.goto("/");
    await expect(page.getByRole("link", { name: stamp }).first()).toBeVisible();
  });

  test("Rodrigo: Agrícola → solo miel; cero frambuesa", async ({ page }) => {
    await loginAs(page, "Rodrigo Pérez");
    await page.getByRole("button", { name: /Elegir contexto/ }).click();
    await page
      .getByRole("button", { name: "Agrícola Las Vegas Ltda., Representante empresarial" })
      .click();

    await expect(page.getByText("Representante empresarial")).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_MIEL }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_FRAMBUESA })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Registrar/ })).toBeVisible();
  });

  test("Carla: UBB → lista vacía; CTA /needs/new no 404", async ({ page }) => {
    await loginAs(page, "Carla Muñoz");
    await page.getByRole("button", { name: /Elegir contexto/ }).click();
    await page
      .getByRole("button", { name: "Universidad del Biobío, Gestor institucional" })
      .click();

    await expect(page.getByText("No hay necesidades aún")).toBeVisible();
    await page.getByRole("link", { name: "Registrar primera necesidad" }).click();
    await expect(page).toHaveURL(/\/needs\/new/);
    await expect(page.getByRole("heading", { name: "Registrar necesidad" })).toBeVisible();
    const res = await page.goto("/needs/new");
    expect(res?.status()).not.toBe(404);
  });
});
