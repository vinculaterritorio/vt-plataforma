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

  test("quien gestiona puede LLEVARSE el catálogo, y el archivo es un CSV de verdad", async ({
    context,
    page,
  }) => {
    /*
     * VT-INT-EXP-001 (P0) exige «distinguir permiso de visualización de permiso de
     * exportación masiva», y esa distinción existía SÓLO en el servidor: medido el
     * 19-09-2026, CERO archivos del front mencionaban `exports`. O sea que un
     * requisito P0 con su política propia, su bitácora en la misma transacción, su
     * tope de filas y su defensa contra fórmulas en CSV era alcanzable únicamente
     * con `curl`.
     *
     * Va en navegador porque el endpoint respondía perfectamente desde siempre: lo
     * que faltaba era el único camino por el que una persona llega a él.
     */
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });

    const enlace = page.getByRole("link", { name: /Descargar CSV/ });
    await expect(enlace).toBeVisible();

    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      enlace.click(),
    ]);
    expect(descarga.suggestedFilename()).toMatch(/\.csv$/);

    const flujo = await descarga.createReadStream();
    const trozos: Buffer[] = [];
    for await (const t of flujo) trozos.push(Buffer.from(t));
    const texto = Buffer.concat(trozos).toString("utf8");

    // La cabecera que el controlador declara columna a columna, y al menos una fila.
    expect(texto).toContain("titulo");
    expect(texto).toContain("estado");
    expect(texto.trim().split(/\r?\n/).length).toBeGreaterThan(1);
  });

  test("y el archivo se lleva el filtro que se está mirando, no el catálogo entero", async ({
    context,
    page,
  }) => {
    /*
     * Sin pasar `?status=`, quien filtró por «Borrador» y descarga esperando eso se
     * lleva TODO sin enterarse. Exportar lo que se ve es lo que cualquiera supone, y
     * suponer mal aquí saca datos de más.
     */
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "Borrador", exact: true }).click();
    await expect(
      page.getByRole("link", { name: /Descargar CSV/ }),
    ).toHaveAttribute("href", /status=draft/);
  });

  test("el otro lado: quien registra necesidades NO puede llevarse el catálogo", async ({
    context,
    page,
  }) => {
    /*
     * Ver una ficha deja a la persona dentro del sistema; bajar el catálogo saca una
     * copia que ya vive fuera, sin RLS, sin sesión que caduque y sin membresía que
     * revocar. Por eso son dos permisos y no uno, y por eso a Rodrigo no se le
     * ofrece: un botón que el API va a rechazar es una promesa rota.
     */
    await entrarComo(context, "rodrigo");
    await page.goto("/needs", { waitUntil: "networkidle" });

    await expect(page.locator("main")).toContainText("Necesidades");
    await expect(page.getByRole("link", { name: /Descargar CSV/ })).toHaveCount(0);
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

    // El paso 3 arranca recogido. Luego, los cuatro pasos del stepper, hasta la
    // confirmación de dos toques.
    await page.getByRole("button", { name: "Empezar la conversión" }).click();
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "Continuar" }).click();
    }
    await page.getByRole("button", { name: "Revisar y confirmar" }).click();
    await page.getByRole("button", { name: "Crear desafío en borrador" }).click();

    await expect(page.getByText("Desafío creado en borrador")).toBeVisible();

    // Lo que faltaba: el camino de ida. Un enlace real, no un aviso.
    // Desde 9b947f2 son DOS —el del aviso y «Continuar en el desafío»—, así que
    // ya no se cuenta uno: se exige que haya alguno, que TODOS lleven al mismo
    // desafío (dos destinos distintos sería el defecto) y se pulsa uno por su
    // nombre, no «el primero que salga».
    const alDesafio = page.locator('main a[href^="/challenges/"]');
    await expect(
      alDesafio.first(),
      "tras convertir no quedaba ningún enlace al desafío recién creado",
    ).toBeVisible();
    const destinos = await alDesafio.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(
      new Set(destinos).size,
      `los enlaces al desafío no llevan al mismo sitio: ${destinos.join(", ")}`,
    ).toBe(1);
    expect(destinos[0]).toMatch(/^\/challenges\/[0-9a-f-]{36}$/);
    const continuar = page.locator("main").getByRole("link", { name: "Continuar en el desafío" });
    await expect(continuar).toHaveAttribute("href", destinos[0]!);
    await continuar.click();

    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(titulo);
    // Y el camino de vuelta, que sí existía: la cadena se recorre en los dos sentidos.
    await expect(page.getByRole("link", { name: "necesidad de origen" })).toBeVisible();
  });

  test("VT-06: la comuna elegida se guarda por su nombre y no por su código", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "rodrigo");

    await page.goto("/needs/new");
    await page.getByRole("textbox", { name: "Título" }).fill(`${MARCA} comuna por nombre`);
    await page
      .getByRole("textbox", { name: "Descripción" })
      .fill("El territorio de la necesidad tiene que leerse como una comuna.");
    await page.getByRole("combobox", { name: /Región/ }).fill("Ñuble");
    await page.getByRole("option", { name: /Ñuble/ }).click();
    await page.getByRole("combobox", { name: /Comuna/ }).fill("Chillán");
    // Exacto: «Chillán Viejo» también contiene «Chillán».
    await page.getByRole("option", { name: "Chillán", exact: true }).click();
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}$/);

    await expect(
      page.getByRole("combobox", { name: /Comuna/ }),
      "la necesidad guardaba el CUT de la comuna («16101») en vez de su nombre",
    ).toHaveValue("Chillán");
  });
});
