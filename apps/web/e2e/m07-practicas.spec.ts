/**
 * VT-TST-E2E-004: el recorrido de prácticas o tesis de extremo a extremo.
 *
 * M07 — Prácticas y tesis. «Una postulación la ven exactamente DOS partes».
 *
 * Lo que este spec fija no es que la pantalla pinte: eso ya lo cubre
 * `pantallas.spec.ts`. Es la regla que define el módulo y una decisión de
 * interfaz que costó un ciclo entender.
 *
 * **No ofrecer lo que el API va a rechazar.** Publicar una oportunidad exige un
 * plazo. La pantalla no manda la petición y muestra el 400: al pulsar
 * «Publicar» aparece el campo de plazo y el botón definitivo nace deshabilitado.
 * La diferencia se ve en la red —cero peticiones fallidas— y es la que separa
 * una pantalla que acompaña de una que castiga.
 *
 * Y el lado que debe fallar, que es el que hace que esto valga: con el plazo
 * vacío, publicar tiene que seguir siendo imposible. Sin ese caso, un botón que
 * estuviera SIEMPRE habilitado pasaría igual.
 *
 * La sesión se acuña por fuera (`sesion.ts`); no se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo } from "./sesion";

/** Prefijo reconocible: los datos quedan en la base entre corridas. */
const marca = (que: string) => `VTQA-M07-${que}-${Date.now().toString(36)}`;

async function abrirPracticas(page: Page) {
  await page.goto("/internships", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: /pr[áa]cticas y tesis/i })).toBeVisible({
    timeout: 15_000,
  });
}

/** Crea una oportunidad y devuelve su fila en la lista. */
async function crearOportunidad(page: Page, titulo: string) {
  await page.getByRole("textbox", { name: "Nombre de la oportunidad" }).fill(titulo);
  await page.getByRole("button", { name: "Guardar oportunidad" }).click();
  const fila = page.locator('[data-testid^="op-"], [data-testid^="asig-"]').filter({ hasText: titulo });
  await expect(fila, "la oportunidad no apareció en la lista").toBeVisible();
  return fila;
}

test.describe("M07 · publicar exige un plazo, y la pantalla no lo esconde", () => {
  test("una oportunidad nace en borrador y sin plazo", async ({ page, context }) => {
    await entrarComo(context, "carla");
    await abrirPracticas(page);

    const titulo = marca("borrador");
    const fila = await crearOportunidad(page, titulo);

    await expect(fila).toContainText("Borrador");
    await expect(fila, "nació con un plazo que nadie puso").toContainText(/sin plazo definido/i);
  });

  test("pulsar «Publicar» pide el plazo en vez de mandar una petición que fallaría", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");

    const fallidas: string[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/v1") && r.status() >= 400) {
        fallidas.push(`${r.status()} ${r.url()}`);
      }
    });

    await abrirPracticas(page);
    const fila = await crearOportunidad(page, marca("plazo"));

    await fila.getByRole("button", { name: "Publicar" }).click();

    // El campo aparece y el botón definitivo NACE deshabilitado: ese es el lado
    // que debe fallar. Sin esta aserción, un botón siempre habilitado pasaría.
    await expect(fila.getByRole("textbox", { name: /hasta cu[áa]ndo/i })).toBeVisible();
    await expect(
      fila.getByRole("button", { name: /publicar con ese plazo/i }),
      "ofreció publicar sin plazo",
    ).toBeDisabled();

    expect(fallidas, "mandó al API una petición que sabía que iba a fallar").toEqual([]);
  });

  test("con el plazo puesto se publica, y la fecha se lee en chileno", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await abrirPracticas(page);
    const fila = await crearOportunidad(page, marca("publicada"));

    await fila.getByRole("button", { name: "Publicar" }).click();
    await fila.getByRole("textbox", { name: /hasta cu[áa]ndo/i }).fill("2026-12-31");
    await fila.getByRole("button", { name: /publicar con ese plazo/i }).click();

    await expect(fila).toContainText("Publicada");
    await expect(fila, "la fecha no está en el formato del país").toContainText("31-12-2026");
    // Publicada ya no se vuelve a publicar: el botón desaparece.
    await expect(fila.getByRole("button", { name: "Publicar" })).toHaveCount(0);
  });
});
