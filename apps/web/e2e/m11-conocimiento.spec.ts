/**
 * M11 — Repositorio de conocimiento. «Publicar es un acto, no un efecto».
 *
 * Es el P0 del módulo (VT-M11-RF-003) y protege algo concreto: los entregables
 * de un proyecto suelen llevar dentro información de la empresa, y publicarlos
 * por el hecho de que el proyecto terminó la filtra sin que nadie lo haya
 * decidido. Por eso publicar pide una razón escrita y queda con nombre y hora.
 *
 * Lo estructural —el CHECK de equivalencia y que no haya ningún disparador sobre
 * `project`— ya lo ataca `db/tests/m11-publicar-es-un-acto.sql`. Aquí se fija lo
 * que ese SQL no puede ver: que la PANTALLA no deje publicar sin razón, y que la
 * razón que se escribió quede a la vista de quien lea el activo después. Una
 * razón que se pide y luego no se enseña es un trámite, no una decisión.
 *
 * El lado que debe fallar: una razón demasiado corta deja el botón deshabilitado.
 * Sin ese caso, un botón siempre habilitado pasaría igual.
 *
 * La sesión se acuña por fuera (`sesion.ts`); no se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo } from "./sesion";

const marca = (que: string) => `VTQA-M11-${que}-${Date.now().toString(36)}`;

const RAZON_BUENA =
  "Revisado con la contraparte: no contiene datos personales ni información comercial reservada.";

/**
 * El `h1` de la pantalla, no «cualquier encabezado que diga conocimiento».
 *
 * Con `/conocimiento/i` encajaban TRES a la vez —el título «Conocimiento», el
 * estado vacío «No hay activos de conocimiento» y el bloque de alta «Nuevo
 * activo de conocimiento»— y Playwright en modo estricto falla cuando el
 * localizador resuelve a más de un elemento. Los dos últimos encabezados
 * nacieron DESPUÉS de esta espera, así que las tres pruebas del archivo
 * llevaban rojas desde entonces sin que nadie lo viera: la suite de navegador
 * no la corre ningún runner —Actions se retiró el 15-09-2026— y en local se
 * corre entera pocas veces.
 *
 * `level: 1` y `exact` son las dos mitades: el nivel descarta el `h2` y el `h3`
 * aunque algún día digan exactamente «Conocimiento», y `exact` descarta los que
 * sólo lo contienen aunque algún día sean `h1`. Con una sola de las dos, la
 * espera vuelve a poder encajar con más de un elemento.
 */
async function abrirConocimiento(page: Page) {
  await page.goto("/knowledge", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { level: 1, name: "Conocimiento", exact: true }),
  ).toBeVisible({ timeout: 15_000 });
}

async function crearActivo(page: Page, titulo: string) {
  // Alta plegada (estándar Necesidades/Prácticas): abrir antes de rellenar.
  const abrir = page.getByRole("button", {
    name: /\+?\s*Nuevo activo de conocimiento/i,
  });
  if (await abrir.isVisible().catch(() => false)) {
    await abrir.click();
  }
  await page.getByRole("textbox", { name: "Título", exact: true }).fill(titulo);
  await page.getByRole("button", { name: "Guardar activo" }).click();
  const fila = page.getByRole("listitem").filter({ hasText: titulo });
  await expect(fila, "el activo no apareció en la lista").toBeVisible();
  return fila;
}

test.describe("M11 · publicar es un acto y se pide la razón", () => {
  test("un activo nace en borrador", async ({ page, context }) => {
    await entrarComo(context, "carla");
    await abrirConocimiento(page);

    const fila = await crearActivo(page, marca("borrador"));

    await expect(fila).toContainText("Borrador");
  });

  test("una razón corta no publica", async ({ page, context }) => {
    await entrarComo(context, "carla");

    const fallidas: string[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/v1") && r.status() >= 400) {
        fallidas.push(`${r.status()} ${r.url()}`);
      }
    });

    await abrirConocimiento(page);
    const fila = await crearActivo(page, marca("razon-corta"));

    await fila.getByRole("button", { name: "Publicar" }).click();
    await fila.getByRole("textbox", { name: /por qu[ée] se publica/i }).fill("porque sí");

    await expect(
      fila.getByRole("button", { name: /publicar este activo/i }),
      "aceptó «porque sí» como razón para publicar",
    ).toBeDisabled();
    expect(fallidas, "mandó al API una petición que el CHECK iba a rechazar").toEqual([]);
  });

  test("con la razón escrita se publica, y la razón queda a la vista", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await abrirConocimiento(page);
    const fila = await crearActivo(page, marca("publicado"));

    await fila.getByRole("button", { name: "Publicar" }).click();
    await fila.getByRole("textbox", { name: /por qu[ée] se publica/i }).fill(RAZON_BUENA);
    await fila.getByRole("button", { name: /publicar este activo/i }).click();

    await expect(fila).toContainText(/publicado/i);
    // La razón que se exigió se enseña: si no, es un trámite y no una decisión.
    await expect(fila, "pidió la razón y luego no la muestra").toContainText(RAZON_BUENA);
    // Y publicar se puede deshacer, que es lo que hace que sea un acto reversible
    // y no una puerta de un solo sentido.
    await expect(fila.getByRole("button", { name: /retirar/i })).toBeVisible();
  });
});
