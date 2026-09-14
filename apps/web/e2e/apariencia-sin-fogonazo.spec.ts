/**
 * El tema y la densidad se aplican antes de pintar, y sin ensuciar la consola.
 *
 * ─────────────────────────────────────────────────────────── QUÉ SE ROMPÍA
 *
 * El interruptor de apariencia escribe `data-vt-theme` y `data-vt-density` en
 * `<html>` desde un script de arranque, ANTES de que React hidrate. Tiene que
 * ser antes: si la clase se aplicara al hidratar, la primera pintura saldría en
 * claro y quien tiene el tema oscuro vería un fogonazo blanco en cada carga.
 *
 * El precio es que el servidor no puede rendir esos atributos —no sabe qué
 * guardó esta persona— así que React encuentra dos que él no puso y avisa. Sin
 * `suppressHydrationWarning` en `<html>`, medido el 14-09-2026:
 *
 *   visita nueva, sin preferencia .......... 0 avisos
 *   tema oscuro guardado ................... 1 aviso por carga
 *   tema CLARO guardado explícitamente ..... 1 aviso por carga
 *   densidad compacta guardada ............. 1 aviso por carga
 *
 * No le pasa a quien llega por primera vez; le pasa en cada carga a quien alguna
 * vez tocó el interruptor, que son justo las personas para las que se construyó.
 *
 * ────────────────────────────────────────────── POR QUÉ ASÍ Y NO CON UN GREP
 *
 * Comprobar que `layout.tsx` contiene la cadena `suppressHydrationWarning` sería
 * una prueba de la implementación: pasa aunque el aviso siga saliendo por otro
 * motivo, y falla en cuanto alguien resuelva lo mismo de otra manera. Aquí se
 * carga la página de verdad, con la preferencia puesta, y se escucha la consola.
 *
 * Los dos casos van juntos a propósito: que no haya avisos es la mitad, y la
 * otra es que el atributo SÍ llegue al documento. Una página que no avisa porque
 * el script dejó de funcionar cumpliría la primera y sería peor que el defecto.
 */
import { test, expect, type Page } from "@playwright/test";

const CLAVE_TEMA = "vt-appearance-theme";
const CLAVE_DENSIDAD = "vt-appearance-density";

/** Los avisos de hidratación de React, y nada más: el resto de la consola no es asunto de este spec. */
function escucharHidratacion(page: Page): string[] {
  const avisos: string[] = [];
  page.on("console", (m) => {
    const texto = m.text();
    if (/hydrat|didn't match|did not match|server rendered/i.test(texto)) {
      avisos.push(texto.replace(/\s+/g, " ").slice(0, 160));
    }
  });
  return avisos;
}

async function cargarCon(page: Page, preferencias: Record<string, string>) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.evaluate((kv) => {
    for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v);
  }, preferencias);
  const avisos = escucharHidratacion(page);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  return avisos;
}

test.describe("apariencia guardada", () => {
  test("con tema oscuro guardado: el atributo llega y la consola queda limpia", async ({ page }) => {
    const avisos = await cargarCon(page, { [CLAVE_TEMA]: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-vt-theme", "dark");
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });

  test("con tema claro EXPLÍCITO también: lo que descuadra es el atributo, no su valor", async ({
    page,
  }) => {
    // Este caso se reportó primero como «sólo en oscuro» y era falso: React
    // compara la PRESENCIA del atributo contra un servidor que no rindió
    // ninguno, así que `light` explícito descuadra igual que `dark`.
    const avisos = await cargarCon(page, { [CLAVE_TEMA]: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-vt-theme", "light");
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });

  test("con densidad compacta guardada: el atributo llega y la consola queda limpia", async ({
    page,
  }) => {
    const avisos = await cargarCon(page, { [CLAVE_DENSIDAD]: "compact" });
    await expect(page.locator("html")).toHaveAttribute("data-vt-density", "compact");
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });

  test("visita nueva sin preferencia: no se inventa ningún atributo", async ({ page }) => {
    // El script sólo escribe si hay algo guardado. Si algún día escribiera
    // siempre, quien llega por primera vez heredaría una preferencia que nadie
    // eligió, y esta prueba lo diría.
    const avisos = escucharHidratacion(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });
});
