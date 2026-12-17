/**
 * Tableros analíticos con ECharts — cifras del territorio, indicadores por rol,
 * admin e internships. Captura escritorio (1440) y móvil (390).
 */
import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { entrarComo, SEMILLA } from "./sesion";
import { sentarEnPlataforma, soltarDePlataforma } from "./oraculo";

const ARTEFACTOS = process.env.VT_E2E_ARTEFACTOS || "/opt/cursor/artifacts";
const CARLA = SEMILLA.carla.identityId;

async function captura(page: Page, nombre: string, ancho: 1440 | 390) {
  await page.setViewportSize({ width: ancho, height: ancho === 1440 ? 900 : 844 });
  await page.waitForTimeout(400);
  const archivo = path.join(ARTEFACTOS, `${nombre}-${ancho}.png`);
  await page.screenshot({ path: archivo, fullPage: true });
}

test.describe("Analítica · dashboards ECharts", () => {
  let puesto = false;

  test.beforeAll(() => {
    puesto = sentarEnPlataforma(CARLA);
  });

  test.afterAll(() => {
    if (puesto) soltarDePlataforma(CARLA);
  });

  test("plataforma: /territorio/cifras con filtros, KPIs y gráficos", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "carla", { conContexto: false });
    await page.goto("/territorio/cifras", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: /cifras del territorio|Indicadores ejecutivos/i }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByLabel("Ventana")).toBeVisible();
    await expect(page.getByText(/PROPUESTA|warehouse M10|sin firma/i)).toHaveCount(0);

    const canvas = page.locator("canvas").first();
    await expect(canvas).toBeVisible({ timeout: 15_000 });

    await page.getByLabel("Ventana").selectOption("6m");
    await expect(page.getByRole("heading", { name: "Indicadores ejecutivos" })).toBeVisible();

    await captura(page, "territorio-cifras", 1440);
    await captura(page, "territorio-cifras", 390);
  });

  test("universidad: /indicators muestra tablero de rol con gráficos", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/indicators", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: "Cifras de operación" })).toBeVisible();
    await expect(page.getByText(/PROPUESTA \(P-03\)|warehouse M10/i)).toHaveCount(0);
    await expect(page.locator("canvas").first()).toBeVisible({ timeout: 15_000 });

    await captura(page, "indicators-universidad", 1440);
    await captura(page, "indicators-universidad", 390);
  });

  test("empresa: /indicators muestra tablero operativo", async ({ context, page }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/indicators", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: "Cifras de operación" })).toBeVisible();
    await expect(page.locator("canvas").first()).toBeVisible({ timeout: 15_000 });

    await captura(page, "indicators-empresa", 1440);
    await captura(page, "indicators-empresa", 390);
  });

  test("admin: /admin/dashboard con evolución y calidad", async ({ context, page }) => {
    await entrarComo(context, "carla", { conContexto: false });
    await page.goto("/admin/dashboard", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/PROPUESTA|warehouse/i)).toHaveCount(0);

    await captura(page, "admin-dashboard", 1440);
    await captura(page, "admin-dashboard", 390);
  });

  test("GORE: /territorio/cifras con datos reales (> 0)", async ({ context, page }) => {
    await entrarComo(context, "patriciaGore");
    await page.goto("/territorio/cifras", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: /Indicadores ejecutivos/i })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(/PROPUESTA|warehouse/i)).toHaveCount(0);

    const kpis = page.locator('[class*="kpiValor"]');
    await expect(kpis.first()).toBeVisible({ timeout: 15_000 });
    const textos = await kpis.allTextContents();
    const numeros = textos.map((t) => Number(String(t).replace(/[^\d.,-]/g, "").replace(",", ".")));
    expect(numeros.some((n) => Number.isFinite(n) && n > 0)).toBeTruthy();

    await expect(page.locator("canvas").first()).toBeVisible({ timeout: 15_000 });
    await captura(page, "territorio-cifras-gore", 1440);
    await captura(page, "territorio-cifras-gore", 390);
  });

  test("universidad: /internships con embudo de prácticas", async ({ context, page }) => {
    await entrarComo(context, "maria");
    await page.goto("/internships", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Resumen de prácticas" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("heading", { name: "Embudo de prácticas" })).toBeVisible();
    await expect(page.getByText(/PROPUESTA|FÓRMULA PROPUESTA/i)).toHaveCount(0);

    await captura(page, "internships", 1440);
    await captura(page, "internships", 390);
  });

  test("calidad en origen: alta de necesidad exige comuna y sector", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/needs/new", { waitUntil: "networkidle" });

    await page.getByLabel("Título").fill("Necesidad e2e calidad");
    await page.getByRole("button", { name: "Guardar borrador" }).click();

    await expect(page.getByText(/Elige la comuna del catálogo antes de guardar/i)).toBeVisible();
    await expect(page.getByLabel("Sector")).toBeVisible();
  });
});
