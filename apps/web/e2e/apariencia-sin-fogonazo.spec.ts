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
import { URL_WEB } from "./entorno";
import { entrarComo } from "./sesion";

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

/**
 * Que la página cargada sea DEL PRODUCTO, y no de un tercero.
 *
 * ──────────────────────────────────── EL FALLO MUDO QUE ESTO IMPIDE
 *
 * Este archivo cargaba `/` SIN SESIÓN. El middleware manda la raíz a `/login`, y
 * `/login` --cuando el IdP está configurado-- rebota SOLO al proveedor: el
 * navegador acababa en `accounts.google.com`. Entonces `localStorage.setItem`
 * escribía en el origen de Google, el `reload` recargaba Google, y `<html>` no
 * tenía ningún `data-vt-theme` que encontrar.
 *
 * Los tres casos que afirman el atributo salían ROJOS y se leían como un defecto
 * del producto. El cuarto --«visita nueva: no se inventa ningún atributo»-- no
 * afirma ningún atributo: sólo que la consola no tiene avisos de hidratación. En
 * la página de Google no los hay. **Pasaba en verde sin medir nada**, que es
 * peor que los tres rojos.
 *
 * Y el resultado del archivo dependía de si `AUTH0_CLIENT_ID` estaba puesto, que
 * es una condición del entorno y no del código.
 */
function enElProducto(page: Page, baseURL: string | undefined) {
  const url = page.url();
  // `baseURL` es la fijación que Playwright ya expone; no se lee de ningún
  // campo interno del contexto, que cambia entre versiones sin avisar.
  const esperado = new URL(baseURL ?? URL_WEB).origin;
  expect(
    new URL(url).origin,
    `la prueba salió del producto y está en ${url}. Con el IdP configurado, ` +
      "cualquier navegación sin sesión acaba en el proveedor: lo que se mida " +
      "después es de un tercero, no de esta aplicación.",
  ).toBe(esperado);
}

async function cargarCon(
  page: Page,
  baseURL: string | undefined,
  preferencias: Record<string, string>,
) {
  // CON sesión: la raíz de alguien que entró va a `/mi-trabajo` y pinta la
  // cáscara del producto. Sin sesión va al IdP, que es de otro. Y además es el
  // escenario que importa: el fogonazo se lo come quien ya usa la aplicación.
  await entrarComo(page.context(), "carla");
  await page.goto("/", { waitUntil: "domcontentloaded" });
  enElProducto(page, baseURL);

  await page.evaluate((kv) => {
    for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v);
  }, preferencias);
  const avisos = escucharHidratacion(page);
  await page.reload({ waitUntil: "networkidle" });
  enElProducto(page, baseURL);
  await page.waitForTimeout(1500);
  return avisos;
}

test.describe("apariencia guardada", () => {
  test("con tema oscuro guardado: el atributo llega y la consola queda limpia", async ({
    page,
    baseURL,
  }) => {
    const avisos = await cargarCon(page, baseURL, { [CLAVE_TEMA]: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-vt-theme", "dark");
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });

  test("con tema claro EXPLÍCITO también: lo que descuadra es el atributo, no su valor", async ({
    page,
    baseURL,
  }) => {
    // Este caso se reportó primero como «sólo en oscuro» y era falso: React
    // compara la PRESENCIA del atributo contra un servidor que no rindió
    // ninguno, así que `light` explícito descuadra igual que `dark`.
    const avisos = await cargarCon(page, baseURL, { [CLAVE_TEMA]: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-vt-theme", "light");
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });

  test("con densidad compacta guardada: el atributo llega y la consola queda limpia", async ({
    page,
    baseURL,
  }) => {
    const avisos = await cargarCon(page, baseURL, { [CLAVE_DENSIDAD]: "compact" });
    await expect(page.locator("html")).toHaveAttribute("data-vt-density", "compact");
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });

  test("visita nueva sin preferencia: no se inventa ningún atributo", async ({ page, baseURL }) => {
    /*
     * QUÉ MIDE ESTE CASO, DICHO CON PRECISIÓN — corregido el 22-09-2026.
     *
     * El comentario anterior decía que «el script sólo escribe si hay algo
     * guardado» y que si algún día escribiera siempre, «esta prueba lo diría».
     * No lo decía: el caso sólo escuchaba la consola, así que una página
     * cualquiera sin avisos lo ponía verde. Medido al añadir la aserción: en una
     * visita nueva el documento SÍ acaba con `data-vt-theme="light"` y
     * `data-vt-density="comfortable"`.
     *
     * Y NO es un defecto. El script de arranque (`APPEARANCE_BOOT_SCRIPT`) sigue
     * escribiendo sólo lo guardado; quien pone los atributos después es
     * `AppearanceProvider` al hidratar, con los valores por defecto. Que esos
     * valores sean `light`/`comfortable` en vez de mirar `prefers-color-scheme`
     * es la decisión abierta P-17, declarada en `packages/ui/src/foundation/
     * appearance.ts`: «este módulo NO cierra P-17. No lee prefers-color-scheme».
     *
     * Así que lo que se afirma aquí es lo cierto: quien llega sin preferencia se
     * queda en el DEFECTO, no hereda el de otro. Si alguien cierra P-17, este
     * caso se pondrá rojo y habrá que venir a decidir qué mide.
     */
    const avisos = escucharHidratacion(page);
    await entrarComo(page.context(), "carla");
    await page.goto("/", { waitUntil: "networkidle" });
    // Sin esto el caso pasaba en la página del IdP, donde tampoco hay avisos de
    // hidratación: verde sin medir. Y aquí SÍ se afirma la ausencia, así que la
    // guardia es lo único que separa «no se inventa el atributo» de «no había
    // documento que mirar».
    enElProducto(page, baseURL);
    await expect(page.locator("html")).toHaveAttribute("data-vt-theme", "light");
    await expect(page.locator("html")).toHaveAttribute("data-vt-density", "comfortable");
    await page.waitForTimeout(1500);
    expect(avisos, `avisos de hidratación: ${avisos.join(" | ")}`).toEqual([]);
  });
});
