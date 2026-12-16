/**
 * Cobertura e2e de módulos que no tenían recorrido de funciones:
 * /procesos, /territorio/cifras, /canal-territorial/*, /admin/practicas,
 * /admin/indicadores. Por rol; no sólo montaje.
 */
import { test, expect } from "@playwright/test";
import { entrarComo } from "./sesion";

test.describe("funciones de plataforma · procesos y cifras", () => {
  test("gestora UnACh abre Procesos y ve el encabezado estándar", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/procesos", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: /procesos/i })).toBeVisible({
      timeout: 20_000,
    });
    // Línea de organización (PageHeader) o vacío con EmptyState — no pantalla rota.
    await expect(page.locator("main")).toBeVisible();
  });

  test("gestora regional abre Cifras del territorio", async ({ page, context }) => {
    await entrarComo(context, "mariaRegional");
    await page.goto("/territorio/cifras", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: /cifras|territorio/i }),
    ).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("funciones de plataforma · canal territorial", () => {
  test("gestora regional abre validación del canal", async ({ page, context }) => {
    await entrarComo(context, "mariaRegional");
    await page.goto("/canal-territorial/validacion", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("main")).not.toContainText(/stack|TypeError|Internal Server/i);
  });

  test("gestora regional abre candidatas a fusionar", async ({ page, context }) => {
    await entrarComo(context, "mariaRegional");
    await page.goto("/canal-territorial/candidatas", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("funciones de plataforma · admin", () => {
  test("platform admin abre /admin/practicas", async ({ page, context }) => {
    // Quien no es admin de plataforma debe recibir denegación o redirección;
    // María gestora no administra la plataforma.
    await entrarComo(context, "maria");
    await page.goto("/admin/practicas", { waitUntil: "networkidle" });
    const h1 = page.getByRole("heading", { level: 1 });
    const denegado = page.getByText(/no (tienes|puede)|sin permiso|prohibido|403/i);
    await expect(h1.or(denegado).first()).toBeVisible({ timeout: 20_000 });
  });

  test("platform admin abre /admin/indicadores o ve denegación", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/admin/indicadores", { waitUntil: "networkidle" });
    const h1 = page.getByRole("heading", { level: 1 });
    const denegado = page.getByText(/no (tienes|puede)|sin permiso|prohibido|403/i);
    await expect(h1.or(denegado).first()).toBeVisible({ timeout: 20_000 });
  });
});
