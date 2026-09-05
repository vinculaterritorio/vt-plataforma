/**
 * M08 — Formación continua, atacada por los dos lados desde el navegador.
 *
 * Lo que este spec existe para fijar es UNA regla, la que define el módulo:
 * **agrupar una brecha es decisión de quien la registró**. Todo lo demás de la
 * pantalla ya lo mira `pantallas.spec.ts` (que monta, que no hay 4xx, que hay
 * `h1`); aquí se comprueba el comportamiento, y siempre con los dos casos
 * puestos uno al lado del otro en la misma corrida:
 *
 *  - la brecha COMPARTIDA ofrece «Agrupar» y agruparla suma un miembro;
 *  - la brecha SIN COMPARTIR no lo ofrece, y dice por qué.
 *
 * Los dos juntos y no sólo el negativo: `toHaveCount(0)` sobre una página en
 * blanco pasa igual de verde. El positivo es el que sostiene al negativo.
 *
 * El caso del API va aparte porque no se alcanza desde la pantalla —el botón no
 * está—, y es justo donde estaba el defecto que arregló la sesión anterior: una
 * brecha PROPIA sin compartir devolvía 404 sobre una fila que quien pregunta
 * tiene delante en su propia lista. Aquí se fija que son TRES respuestas
 * distintas y que no se confunden:
 *
 *    compartida (propia o ajena) -> 201
 *    propia sin compartir        -> 400 diciendo qué falta
 *    ajena sin compartir         -> 404, porque ni siquiera se ve
 *
 * Y RF-008: no hay «finalizar» a secas. El botón no se activa hasta que hay
 * resultado, y el resultado viaja en la misma acción.
 *
 * La sesión se acuña por fuera (`sesion.ts`). No se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { entrarComo } from "./sesion";

/** Prefijo reconocible: estos datos quedan en la base de desarrollo. */
const marca = () =>
  `M08X-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;

const API = "/api/v1/training";

async function abrirFormacion(page: Page, context: BrowserContext) {
  await entrarComo(context, "maria");
  await page.goto("/training");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /formaci[óo]n continua/i,
  );
  // Sin esto se mediría el esqueleto y no la pantalla.
  await expect(page.getByText("Cargando brechas")).toHaveCount(0);
  await expect(page.getByText("Cargando oferta formativa")).toHaveCount(0);
}

/** Una brecha, registrada por la pantalla: RF-001 + RF-002. */
async function registrarBrecha(
  page: Page,
  titulo: string,
  visibilidad: "institucional" | "ecosistema",
) {
  await page.locator("#gap-titulo").fill(titulo);
  await page.locator("#gap-ambito").selectOption("sector");
  await page.locator("#gap-etiqueta").fill("M08X Agroindustria");
  await page.locator("#gap-compartir").selectOption(visibilidad);
  await page.getByRole("button", { name: "Registrar brecha" }).click();
  const fila = page.locator('li[data-testid^="gap-"]').filter({ hasText: titulo });
  await expect(fila).toHaveCount(1);
  return fila;
}

test.describe("M08 · agrupar una brecha es decisión de quien la registró", () => {
  test("la compartida ofrece Agrupar y suma; la que no, ni lo ofrece", async ({
    page,
    context,
  }) => {
    const m = marca();
    await abrirFormacion(page, context);

    // Un grupo propio, para no depender de los que ya existan en la base.
    const grupo = `${m} grupo`;
    await page.locator("#grupo-titulo").fill(grupo);
    await page.getByRole("button", { name: "Crear grupo" }).click();
    const destino = page.locator("#grupo-destino");
    await expect(destino.locator("option", { hasText: grupo })).toHaveCount(1);
    await destino.selectOption({ label: `${grupo} (0)` });

    const compartida = await registrarBrecha(page, `${m} compartida`, "ecosistema");
    const interna = await registrarBrecha(page, `${m} interna`, "institucional");

    // --- el lado que debe poder ---------------------------------------------
    await expect(compartida.getByText("Del ecosistema", { exact: true })).toBeVisible();
    await expect(compartida.getByRole("button", { name: "Agrupar" })).toBeVisible();

    // --- el lado que no debe ------------------------------------------------
    // El positivo de arriba es el que prueba que la fila se pintó: si la página
    // estuviera vacía, esta comprobación pasaría sola y no diría nada.
    await expect(interna.getByText("Interna", { exact: true })).toBeVisible();
    await expect(interna.getByText(/Sin compartir/)).toBeVisible();
    await expect(interna.getByRole("button", { name: "Agrupar" })).toHaveCount(0);

    // --- y agrupar la compartida cuenta de verdad ---------------------------
    await compartida.getByRole("button", { name: "Agrupar" }).click();
    await expect(destino.locator("option", { hasText: `${grupo} (1)` })).toHaveCount(1);
  });

  test("el API distingue 201, 400 y 404 y no los confunde", async ({
    page,
    context,
    browser,
  }) => {
    const m = marca();
    await abrirFormacion(page, context);
    const api = context.request;

    const grupo = await api.post(`${API}/clusters`, { data: { title: `${m} grupo API` } });
    expect(grupo.status()).toBe(201);
    const clusterId = (await grupo.json()).id as string;

    const crearBrecha = async (
      peticion: typeof api,
      titulo: string,
      visibility: "institucional" | "ecosistema",
    ) => {
      const r = await peticion.post(`${API}/gaps`, {
        data: {
          title: titulo,
          scopeType: "sector",
          scopeLabel: "M08X Agroindustria",
          headcount: 4,
          visibility,
        },
      });
      expect(r.status()).toBe(201);
      return (await r.json()).id as string;
    };

    const propiaCompartida = await crearBrecha(api, `${m} propia ecosistema`, "ecosistema");
    const propiaInterna = await crearBrecha(api, `${m} propia institucional`, "institucional");

    // Rodrigo es de otra organización: su brecha sin compartir no se ve.
    const otro = await browser.newContext();
    await entrarComo(otro, "rodrigo");
    const ajenaInterna = await crearBrecha(
      otro.request,
      `${m} ajena institucional`,
      "institucional",
    );
    await otro.close();

    const agrupar = (gapId: string) =>
      api.post(`${API}/clusters/${clusterId}/members`, { data: { gapId } });

    // (1) Compartida: se agrupa.
    expect((await agrupar(propiaCompartida)).status()).toBe(201);

    // (2) Propia sin compartir: la ve en su lista, así que un 404 le mentiría.
    const suyas = await (await api.get(`${API}/gaps`)).json();
    expect(
      (suyas as Array<{ id: string }>).some((g) => g.id === propiaInterna),
      "la brecha propia sin compartir tiene que estar en su propia lista",
    ).toBe(true);

    const rechazo = await agrupar(propiaInterna);
    expect(rechazo.status()).toBe(400);
    expect(JSON.stringify(await rechazo.json())).toMatch(/no est[áa] compartida/i);

    // (3) Ajena sin compartir: ni se ve, y decir «prohibido» confirmaría que existe.
    expect(
      (suyas as Array<{ id: string }>).some((g) => g.id === ajenaInterna),
      "la brecha ajena sin compartir NO puede aparecer en la lista",
    ).toBe(false);
    expect((await agrupar(ajenaInterna)).status()).toBe(404);
  });

  test("RF-008: no hay finalizar a secas", async ({ page, context }) => {
    const m = marca();
    await abrirFormacion(page, context);

    const titulo = `${m} oferta`;
    await page.locator("#offer-titulo").fill(titulo);
    await page.locator("#offer-modalidad").selectOption("mixta");
    await page.getByRole("button", { name: "Crear", exact: true }).click();

    const fila = page.locator('li[data-testid^="offer-"]').filter({ hasText: titulo });
    await expect(fila).toHaveCount(1);
    await expect(fila.getByText("Borrador")).toBeVisible();

    await fila.getByRole("button", { name: "Publicar" }).click();
    await expect(fila.getByText("Vigente")).toBeVisible();

    const idOferta = (await fila.getAttribute("data-testid"))!.replace("offer-", "");
    await fila.getByRole("button", { name: "Inscribir", exact: true }).click();
    await page.locator(`#persona-${idOferta}`).fill(`${m} Ana Soto`);
    await page.getByRole("button", { name: "Inscribir en esta oferta" }).click();

    const inscripcion = fila.locator("span").filter({ hasText: `${m} Ana Soto` }).last();
    await expect(inscripcion.getByText("Inscrita")).toBeVisible();

    // --- el lado que no debe: sin resultado, no se finaliza ------------------
    const finalizar = inscripcion.getByRole("button", { name: "Finalizar" });
    await expect(finalizar).toBeDisabled();

    // --- el lado que debe: con resultado, sí -------------------------------
    const resultado = inscripcion.locator('select[id^="resultado-"]');
    await resultado.selectOption("aprobada");
    await expect(finalizar).toBeEnabled();
    await finalizar.click();

    const yaFinalizada = fila.locator("span").filter({ hasText: `${m} Ana Soto` }).last();
    await expect(yaFinalizada.getByText("Aprobada")).toBeVisible();
    await expect(
      yaFinalizada.getByRole("button", { name: "Finalizar" }),
    ).toHaveCount(0);
  });
});
