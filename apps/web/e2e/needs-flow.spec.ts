import { test, expect } from "@playwright/test";

test.describe("Needs Flow", () => {
  test.beforeEach(async ({ page }) => {
    // Mock authenticated session
    await page.goto("/needs");
  });

  test("should list needs", async ({ page }) => {
    await expect(page.getByRole("heading", { name: /Necesidades/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Todas/i })).toBeVisible();
  });

  test("should filter needs by status", async ({ page }) => {
    await page.getByRole("link", { name: /Borrador/i }).click();
    await expect(page).toHaveURL(/status=draft/);
  });

  test("should search needs", async ({ page }) => {
    await page.getByPlaceholder("Buscar...").fill("infraestructura");
    await page.waitForTimeout(500); // debounce
    // Verify search param
    await expect(page).toHaveURL(/q=infraestructura/);
  });

  test("should navigate to need detail", async ({ page }) => {
    await page.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/needs\/\w+$/);
  });

  test("should apply AI suggestion", async ({ page }) => {
    await page.goto("/needs/test-id");
    await page.getByRole("button", { name: /Aplicar/i }).click();
    await expect(page.getByText("Editado")).toBeVisible();
  });

  test("should create challenge from need", async ({ page }) => {
    await page.goto("/conversion");
    await page.getByPlaceholder("ID de necesidad").fill("need-123");
    await page.getByPlaceholder("Título del desafío").fill("Nuevo desafío");
    await page.getByRole("button", { name: /Crear desafío/i }).click();
    // Verify redirect
    await expect(page).toHaveURL(/\/challenges\/\w+/);
  });
});
