/**
 * Portada pública (/) — definición de terminado, punto 5: axe y teclado.
 *
 * Sin sesión y sin datos: la portada no llama al API, así que mide la pantalla
 * y nada más. Los dos temas, porque un contraste que cumple en claro puede no
 * cumplir en oscuro; y 390 px, porque bajo 768 los objetivos táctiles son de
 * 44 px (CLAUDE.md, «Accesibilidad — no negociable»).
 */
import { test, expect } from "@playwright/test";
import { analizar, comoTexto } from "./axe";

test.describe("Portada pública (/)", () => {
  for (const tema of ["light", "dark"] as const) {
    test(`axe WCAG 2.2 AA sin infracciones · tema ${tema}`, async ({ page }) => {
      await page.goto("/");
      await page.evaluate((t) => document.documentElement.setAttribute("data-vt-theme", t), tema);
      const infracciones = await analizar(page);
      expect(infracciones, comoTexto(`/ (${tema})`, infracciones)).toEqual([]);
    });
  }

  test("el Tab recorre la pantalla en el orden en que se ve", async ({ page }) => {
    await page.goto("/");
    const orden: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Tab");
      orden.push(
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.textContent?.trim() ?? ""),
      );
    }
    /*
     * «Cómo funciona» entra en la cabecera con la dirección 40, y por eso hay
     * seis paradas y no cinco. El orden importa y se afirma entero: el ancla
     * `#como-funciona` ya existía en la página y no había manera de llegar a
     * ella sin desplazarse, que para quien navega con teclado es no existir.
     *
     * Las dos «Iniciar sesión» seguidas son la de la cabecera y la del bloque
     * principal, en ese orden. No se deduplican: son dos puertas reales al mismo
     * sitio y quien tabula las encuentra las dos.
     */
    expect(orden).toEqual([
      "Saltar al contenido",
      "VinculaTerritorio",
      "Cómo funciona",
      "Iniciar sesión",
      "Iniciar sesión",
      "Ver cómo funciona",
    ]);
  });

  test("«Saltar al contenido» lleva al contenido principal", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#contenido$/);
  });

  test("no pinta cifras sin métrica ni ata la marca a una región", async ({ page }) => {
    await page.goto("/");
    const texto = await page.locator("body").innerText();
    for (const prohibido of ["100%", "0%", "∞", "público"]) {
      expect(texto, `la portada no debe decir «${prohibido}»`).not.toContain(prohibido);
    }
    expect(texto).toContain("Guardar no es publicar");
    expect(texto).toContain("Piloto en curso en la Región de Ñuble");
  });

  test("a 390 px el llamado a entrar mide al menos 44 px de alto", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const altos = await page
      .getByRole("link", { name: "Iniciar sesión" })
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(altos.length).toBeGreaterThan(0);
    for (const alto of altos) expect(alto).toBeGreaterThanOrEqual(44);
  });
});
