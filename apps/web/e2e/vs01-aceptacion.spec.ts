/**
 * Matriz de aceptación de VS-01, por fin ejecutable.
 *
 * Y VT-TST-PRIV-001 (P0), «probar que guardar no publica ni amplía visibilidad»:
 * es el caso «Rodrigo registra un borrador, y guardar no lo publica», que
 * comprueba el estado Y la visibilidad después de guardar.
 *
 * Contrato: `gobernanza/MATRIZ_ACEPTACION_VS01.md`, secciones «Personas» y «Flujo UI».
 *
 * ─── Qué había aquí antes, y por qué importa ────────────────────────────────
 * Este archivo era el ÚNICO que la configuración de Playwright dejaba correr:
 * la puerta T-QA de interfaz entera. Y no comprobaba nada. Su `loginAs`
 * esperaba un botón «Ingresar con Google» —el de la pantalla dice «Entrar»—,
 * así que los tres tests fallaban en la primera aserción; y si hubiera pasado,
 * la línea siguiente era `test.skip(true, …)`. Un gate que no podía pasar y
 * que, de pasar, se saltaba a sí mismo.
 *
 * La razón que daba para saltarse era cierta entonces: «el login de producto es
 * Google, no un picker de personas», y sin poder entrar no había matriz que
 * recorrer. Eso es justo lo que resuelve `sesion.ts`: la sesión se acuña por
 * fuera, con la herramienta de `apps/api/src/tools`, sin encender
 * `AUTH_DEV_LOGIN` —que es una escalada anónima— y sin inventar una cookie que
 * el almacén rechazaría por forma antes de mirar la tabla.
 *
 * Las aserciones concretas —los rótulos exactos, que Carla no pueda registrar—
 * vienen de aquella versión: son conocimiento del producto y no se tiran.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Lo que se mide es lo que un cliente comprobaría: que la lista depende del
 * CONTEXTO y no de la persona. Por eso María aparece dos veces —en la UnACh ve
 * la frambuesa, en la Secretaría Técnica no ve nada—: con una sola de las dos,
 * un fallo de aislamiento y un «esta organización no tiene datos» se ven igual.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo } from "./sesion";

const FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const MIEL = "Trazabilidad de origen en miel";

/** El texto de la pantalla, una vez montada de verdad y no en el esqueleto. */
async function contenido(page: Page): Promise<string> {
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
  return (await page.locator("main").innerText()).trim();
}

test.describe("VS-01 · la lista depende del contexto, no de la persona", () => {
  test("María en la UnACh ve la frambuesa y no la miel", async ({ page, context }) => {
    await entrarComo(context, "maria");

    await page.goto("/needs", { waitUntil: "networkidle" });
    const lista = await contenido(page);

    expect(lista, "no vio la necesidad de su propia organización").toContain(FRAMBUESA);
    expect(lista, "vio la necesidad de Agrícola Las Vegas").not.toContain(MIEL);
    // P-05 del contrato: en VS-01 no se pinta «Compartible con ST».
    expect(lista, "pintó «Compartible con ST», que el contrato excluye").not.toContain(
      "Compartible con ST",
    );
  });

  test("la misma María en la Secretaría Técnica no ve ninguna", async ({ page, context }) => {
    await entrarComo(context, "mariaRegional");

    await page.goto("/needs", { waitUntil: "networkidle" });
    const lista = await contenido(page);

    expect(lista, "la frambuesa cruzó a su otro contexto").not.toContain(FRAMBUESA);
    expect(lista, "la miel cruzó a su otro contexto").not.toContain(MIEL);
  });

  test("Rodrigo ve la miel y cero frambuesa", async ({ page, context }) => {
    await entrarComo(context, "rodrigo");

    await page.goto("/needs", { waitUntil: "networkidle" });
    const lista = await contenido(page);

    expect(lista, "no vio la necesidad de su propia organización").toContain(MIEL);
    expect(lista, "vio la necesidad de la UnACh").not.toContain(FRAMBUESA);
  });

  test("Carla no ve ninguna de las dos", async ({ page, context }) => {
    await entrarComo(context, "carla");

    await page.goto("/needs", { waitUntil: "networkidle" });
    const lista = await contenido(page);

    expect(lista, "vio la necesidad de la UnACh").not.toContain(FRAMBUESA);
    expect(lista, "vio la necesidad de Agrícola").not.toContain(MIEL);
  });
});

test.describe("VS-01 · registrar es de quien tiene el problema", () => {
  test("Rodrigo registra un borrador, y guardar no lo publica", async ({ page, context }) => {
    await entrarComo(context, "rodrigo");
    const marca = `VTQA-VS01 arándano ${Date.now().toString(36)}`;

    // El CTA vive en «Mi trabajo», no en /needs: en la lista sólo aparece
    // «Registrar primera necesidad» y sólo cuando está vacía, así que quien ya
    // tiene una no encuentra por dónde registrar la siguiente desde ahí.
    // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Registrar necesidad" }).first().click();
    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/needs\/new/);
    await expect(page.getByText(/Guardar no publica/).first()).toBeVisible();

    await page.getByLabel("Título").fill(marca);
    await page.getByLabel("Descripción").fill("Falta cadena de frío en origen en Ñuble.");
    // El territorio ya no se teclea: se elige región y comuna del catálogo
    // oficial (VT-06, 09aed41). El campo «Territorio (opcional)» no existe desde
    // entonces y este paso esperaba 30 s a un rótulo que no iba a llegar (#234).
    await page.getByRole("combobox", { name: "Región (opcional)" }).fill("Ñuble");
    await page.getByRole("option", { name: "Ñuble", exact: true }).click();
    await page.getByRole("combobox", { name: "Comuna (opcional)" }).fill("Bulnes");
    await page.getByRole("option", { name: "Bulnes", exact: true }).click();
    await page.getByRole("button", { name: "Guardar borrador" }).click();

    await page.waitForURL(/\/needs\/[0-9a-f-]{36}/i, { timeout: 20_000 });
    // Guardar no publica: la ficha lo sigue diciendo después de guardar.
    await expect(page.getByText(/Guardar no publica/).first()).toBeVisible();

    await page.goto("/needs", { waitUntil: "networkidle" });
    expect(await contenido(page), "la necesidad recién creada no volvió a aparecer").toContain(
      marca,
    );
  });

  test("Carla no origina el ingreso: la pantalla existe y no tiene formulario", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");

    const respuesta = await page.goto("/needs/new");
    // «CTA /needs/new no 404» del contrato: la ruta existe para todos; lo que
    // cambia con el rol es lo que ofrece.
    expect(respuesta?.status(), "la ruta de registrar no existe").not.toBe(404);

    await expect(page.getByRole("heading", { name: "Registrar necesidad" })).toBeVisible();
    await expect(page.getByText(/Las necesidades territoriales las registra/)).toBeVisible();
    await expect(page.getByLabel("Título"), "le ofreció el formulario").toHaveCount(0);
  });
});

test.describe("VS-01 · sin sesión no se entra", () => {
  test("una pantalla del producto sin cookie manda a la puerta única", async ({ page }) => {
    /*
     * SE MIDE LA REDIRECCIÓN, SIN SEGUIRLA — corregido el 22-09-2026.
     *
     * Antes esto navegaba a `/needs` y afirmaba `toHaveURL(/\/login/)`. Con el
     * IdP configurado la cadena no para en `/login`: esa pantalla rebota SOLA al
     * proveedor --`if (disponible && !motivo) redirect(...)`, que es deliberado--
     * así que el navegador terminaba en `accounts.google.com` y el caso salía
     * rojo. Peor todavía: la prueba SALÍA A INTERNET, de modo que su resultado
     * dependía de si hay red y de si `AUTH0_CLIENT_ID` está puesto. Una suite
     * cuyo veredicto depende de la configuración de un tercero no es una suite.
     *
     * Con `maxRedirects: 0` se mide exactamente lo que este caso quiere decir:
     * que el guardia intercepta una pantalla del producto y manda a la puerta,
     * con la ruta original para volver. Es determinista y no sale del origen.
     */
    const sinSeguir = await page.request.get("/needs", { maxRedirects: 0 });
    expect(
      [302, 303, 307, 308],
      `sin cookie, /needs respondió ${sinSeguir.status()} en vez de redirigir`,
    ).toContain(sinSeguir.status());

    const destino = new URL(
      sinSeguir.headers()["location"] ?? "",
      "http://127.0.0.1",
    );
    expect(destino.pathname).toBe("/login");
    // Y con la ruta original, que es lo que permite volver donde se iba: sin
    // esto, la puerta cumple y te deja en otro sitio.
    expect(destino.searchParams.get("redirect_to")).toBe("/needs");

    /*
     * Y la consecuencia en el navegador: NO se pintó el producto. Se mira en
     * `/login` a propósito --no en `/needs`, que nunca llega a pintarse-- y con
     * un motivo puesto, que es el único estado en el que la puerta se RINDE en
     * vez de rebotar al proveedor. Lo que se comprueba es lo que dice el caso:
     * sin sesión no hay cáscara autenticada.
     */
    await page.goto("/login?reason=cerrada", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Cerrar sesión" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Principal" })).toHaveCount(0);
  });
});
