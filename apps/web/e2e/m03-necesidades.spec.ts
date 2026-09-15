/**
 * M03 — la cadena empieza aquí: registrar, estructurar, convertir, seguir.
 *
 * El resto del módulo ya está medido por HTTP (`apps/api/src/m03-necesidades-http.test.ts`)
 * y por unidad. Lo que sólo se puede medir con un navegador —y lo que la demo
 * recorre— son los DOS caminos que faltaban:
 *
 *  1. **Registrar la segunda necesidad.** `canRegister` se calculaba en la
 *     página y sólo se consumía en el estado vacío; con la lista llena, la
 *     pantalla «Necesidades» no tenía por dónde ir a `/needs/new`. Medido el
 *     05-09-2026 con la sesión de Rodrigo: siete filas, cero enlaces.
 *
 *  2. **Ir de la necesidad al desafío que acaba de nacer.** La conversión
 *     devolvía el desafío con su id y la pantalla lo tiraba; como la necesidad
 *     pasa a `converted`, el stepper desaparece y no quedaba ningún enlace.
 *     El desafío sí enlaza de vuelta; faltaba el camino de ida.
 *
 * Los dos lados de la puerta, en el mismo archivo: Rodrigo
 * (representante_empresarial) puede registrar y la ve; María
 * (gestor_institucional) no puede y no la ve. Sin el segundo, un enlace puesto
 * para todo el mundo pasaría por arreglo.
 *
 * La sesión se acuña por fuera (`sesion.ts`). No se enciende AUTH_DEV_LOGIN.
 */
import { test, expect } from "@playwright/test";
import { entrarComo } from "./sesion";

/** Prefijo reconocible: estos datos se quedan en la base compartida. */
const MARCA = `VTQA-M03-${Date.now().toString(36)}`;

test.describe("M03: necesidades y desafíos en el navegador", () => {
  test("con la lista llena, quien puede registrar tiene por dónde", async ({ context, page }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/needs");

    // Precondición: la lista NO está vacía. Si lo estuviera, el enlace saldría
    // por la rama del estado vacío y el test no estaría midiendo nada.
    await expect(page.getByRole("table")).toBeVisible();
    expect(await page.getByRole("row").count()).toBeGreaterThan(1);

    // El rail (SideNav) también enlaza /needs/new (dirección 40). Esta prueba
    // mide la puerta DENTRO del listado —la que faltaba con la lista llena—, no
    // el CTA global. Contar todos los `a[href="/needs/new"]` de la página
    // fallaría con 2 aunque el producto esté bien.
    const registrar = page.locator("main a[href='/needs/new']");
    await expect(registrar, "la lista llena se quedaba sin puerta a /needs/new").toHaveCount(1);
    await registrar.click();
    // `waitForURL`, no `toHaveURL`: en `next dev` la primera entrada a una ruta
    // incluye compilarla, y eso no cabe en el presupuesto de una aserción.
    // Medido y explicado en `busqueda.spec.ts`.
    await page.waitForURL(/\/needs\/new$/);
    await expect(page.getByRole("heading", { name: "Registrar necesidad" })).toBeVisible();
  });

  test("el otro lado: quien no puede registrar no ve la puerta", async ({ context, page }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs");

    await expect(page.locator("main")).toContainText("Necesidades");
    // Ni en el listado ni en el rail: quien no puede registrar no ve la puerta.
    await expect(page.locator('a[href="/needs/new"]')).toHaveCount(0);
  });

  test("de la necesidad al desafío recién creado, sin salir a buscarlo", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "rodrigo");

    // Una necesidad propia y nueva: convertir es irreversible y no se hace
    // sobre la del seed, que otras pruebas leen.
    await page.goto("/needs/new");
    const titulo = `${MARCA} pérdida de agua en el canal`;
    await page.getByRole("textbox", { name: "Título" }).fill(titulo);
    await page
      .getByRole("textbox", { name: "Descripción" })
      .fill("El canal pierde caudal entre la bocatoma y el predio.");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}$/);

    // Los siete pasos del stepper, hasta la confirmación de dos toques.
    for (let i = 0; i < 6; i++) {
      await page.getByRole("button", { name: "Continuar" }).click();
    }
    await page.getByRole("button", { name: "Revisar y confirmar" }).click();
    await page.getByRole("button", { name: "Crear desafío en borrador" }).click();

    await expect(page.getByText("Desafío creado en borrador")).toBeVisible();

    // Lo que faltaba: el camino de ida. Un enlace real, no un aviso.
    const alDesafio = page.locator('main a[href^="/challenges/"]');
    await expect(
      alDesafio,
      "tras convertir no quedaba ningún enlace al desafío recién creado",
    ).toHaveCount(1);
    await alDesafio.click();

    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(titulo);
    // Y el camino de vuelta, que sí existía: la cadena se recorre en los dos sentidos.
    await expect(page.getByRole("link", { name: "necesidad de origen" })).toBeVisible();
  });
});
