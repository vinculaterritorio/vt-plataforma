/**
 * M07 Oleada B · B1 — oferta universitaria en navegador.
 *
 * Universidad crea carrera y cupo; empresa dirige una oportunidad a esa carrera
 * con un área. Sin siembra SQL. Sesiones acuñadas (`sesion.ts`).
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo } from "./sesion";

const marca = (que: string) => `VTQA-M07B1-${que}-${Date.now().toString(36)}`;

async function abrirPracticas(page: Page) {
  await page.goto("/internships", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: /pr[áa]cticas y tesis/i })).toBeVisible({
    timeout: 20_000,
  });
}

async function pestana(page: Page, nombre: RegExp | string) {
  await page
    .getByRole("tablist", { name: /secciones de pr[áa]cticas/i })
    .getByRole("button", { name: nombre })
    .click();
}

test.describe("M07 Oleada B · B1 oferta universitaria", () => {
  test("universidad crea carrera y cupo; empresa dirige oportunidad con área a esa carrera", async ({
    page,
    context,
  }) => {
    const nombreCarrera = marca("carrera");
    const tituloOpp = marca("opp");

    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await pestana(page, /oferta universitaria/i);

    await page.getByLabel(/nombre de la carrera/i).fill(nombreCarrera);
    await page.getByRole("button", { name: /guardar carrera/i }).click();
    await expect(page.getByRole("list", { name: /carreras/i }).getByText(nombreCarrera)).toBeVisible({
      timeout: 15_000,
    });

    await page.locator("#cupo-carrera").selectOption({ label: nombreCarrera });
    await page.getByLabel(/per[ií]odo \(a[nñ]o o semestre\)/i).fill("2027-1");
    await page.getByLabel(/cupos m[ií]nimos/i).fill("2");
    await page.getByLabel(/cupos m[aá]ximos/i).fill("5");
    await page.getByRole("button", { name: /guardar y publicar cupo/i }).click();
    await expect(page.getByRole("list", { name: /cupos/i })).toContainText(/2027-1/);
    await expect(page.getByRole("list", { name: /cupos/i })).toContainText(/2–5|2-5/);

    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);

    await page.getByLabel(/nombre de la oportunidad/i).fill(tituloOpp);
    await page.getByLabel(/área de la empresa/i).fill("Packing frío");
    {
      const valor = await page.locator("#op-carrera-dirigida option").evaluateAll(
        (opts, nombre) => {
          const hit = opts.find((o) => (o.textContent ?? "").includes(nombre));
          return hit ? (hit as HTMLOptionElement).value : "";
        },
        nombreCarrera,
      );
      expect(valor, "la carrera no apareció en Dirigir a una carrera").toBeTruthy();
      await page.locator("#op-carrera-dirigida").selectOption(valor);
    }
    await page.getByRole("button", { name: /guardar oportunidad/i }).click();
    const fila = page.getByRole("listitem").filter({ hasText: tituloOpp });
    await expect(fila).toBeVisible({ timeout: 15_000 });

    await fila.getByRole("button", { name: "Publicar" }).click();
    await fila.getByLabel(/hasta cu[áa]ndo/i).fill("2030-12-31");
    await fila.getByRole("button", { name: /publicar con ese plazo/i }).click();
    await expect(fila).toContainText(/publicada/i);

    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await page.locator("#filtro-dirigidas").selectOption({ label: nombreCarrera });
    await expect(page.getByRole("listitem").filter({ hasText: tituloOpp })).toBeVisible({
      timeout: 15_000,
    });
  });
});
