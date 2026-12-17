/**
 * Rellena comuna (catálogo) y sector obligatorios al alta de una necesidad.
 * Calidad en origen: sin ambos el API rechaza el borrador.
 */
import type { Page } from "@playwright/test";

export async function elegirTerritorioYSector(
  page: Page,
  opts: { region?: string; comuna?: string; sector?: string } = {},
) {
  const region = opts.region ?? "Ñuble";
  const comuna = opts.comuna ?? "Chillán";
  const sector = opts.sector ?? "medioambiente";

  const regionCombo = page.getByRole("combobox", { name: /Región/ });
  await regionCombo.fill(region);
  await page.getByRole("option", { name: region, exact: true }).click();

  const comunaCombo = page.getByRole("combobox", { name: /Comuna/ });
  await comunaCombo.fill(comuna);
  await page.getByRole("option", { name: comuna, exact: true }).click();

  await page.getByLabel("Sector").selectOption(sector);
}
