/**
 * La estructura de la organización, abierta en un navegador — VT-M01-RF-002 (P0).
 *
 * El motor ya está atacado en `db/tests/m01-unidades-jerarquicas.sql` y el
 * servicio tiene sus catorce pruebas. Ninguna de las dos abre la página, y esa
 * combinación ya engañó a este proyecto: la pantalla de capacidades estuvo
 * devolviendo 500 con `tsc` en verde y sus pruebas de componente en verde.
 *
 * Lo que se mide aquí y en ningún otro sitio:
 *  · que crear una unidad desde la pantalla escriba de verdad en la base, con
 *    la profundidad que calcula el motor —contrastado con `oraculo.ts`, porque
 *    preguntarle al API si el API guardó es un oráculo circular—;
 *  · que el error de la regla 4 llegue hasta los ojos de quien pulsa, NOMBRANDO
 *    la unidad que estorba, y no como «error inesperado»;
 *  · que el rol que no gestiona no vea el formulario Y ADEMÁS reciba 403 si
 *    llama al API por su cuenta. Esconder un botón no es un control.
 */
import { test, expect, type Page } from "@playwright/test";
import { URL_API } from "./entorno";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, valor, lit } from "./oraculo";

const ORG_UNACH = SEMILLA.maria.organizationId;
const MARCA = `u-e2e-${Date.now().toString(36)}`;
const FACULTAD = `${MARCA} Facultad`;
const DEPTO = `${MARCA} Departamento`;

/**
 * El árbol, y no la página entera. Sin acotar, `getByText(FACULTAD)` encuentra
 * DOS cosas —el nodo y la `<option>` del selector «Cuelga de»— y Playwright
 * para en seco. Que el árbol tenga nombre accesible es además lo que permite
 * distinguirlo de las listas anidadas que lleva dentro.
 */
const arbol = (page: Page) =>
  page.getByRole("list", { name: "Unidades de la organización" });

/**
 * La FILA PROPIA de una unidad, que NO es su `<li>`.
 *
 * El árbol anida: dentro del `<li>` de la facultad va el `<li>` del
 * departamento (`units/page.tsx` pinta `<Rama nodos={n.children}/>` DENTRO del
 * `<li>`). Así que filtrar los `listitem` por el nombre de la facultad casa un
 * elemento que CONTIENE la insignia «desactivada» del hijo, y
 * `toContainText("desactivada")` sobre él pasa en cuanto el hijo está
 * desactivado — sin mirar al padre.
 *
 * No es teoría. Medido el 11-09-2026 abortando el POST que desactiva la
 * facultad: la aserción pasó IGUAL y el test sólo cayó al leer la base, ya con
 * la petición en vuelo. Eso era lo que lo volvía intermitente en Actions — la
 * compuerta que debía esperar a que la facultad se desactivara no podía ponerse
 * roja, así que la lectura de la base corría cuando le tocara.
 *
 * Esto apunta al `<div>` hijo DIRECTO del `<li>` que lleva el nombre EXACTO.
 * Exacto y no parcial porque los dos nombres comparten la marca de la corrida.
 */
const fila = (page: Page, nombre: string) =>
  arbol(page)
    .locator("li > div")
    .filter({ has: page.getByText(nombre, { exact: true }) });

/**
 * El aviso de la PANTALLA. `getByRole("alert")` a secas casa además
 * `#__next-route-announcer__`, la región viva que Next monta en el layout y que
 * está vacía. Mismo recorte que usan m03 y m06.
 */
const avisoDeError = (page: Page) => page.locator("main").getByRole("alert");

test.afterAll(() => {
  // De abajo arriba: la clave foránea del padre no deja borrar al revés.
  consultar(`DELETE FROM unit WHERE name LIKE ${lit(MARCA + "%")} AND parent_id IS NOT NULL`);
  consultar(`DELETE FROM unit WHERE name LIKE ${lit(MARCA + "%")}`);
});

test.describe.serial("M01 · la estructura de la organización", () => {
  test("una gestora crea la jerarquía y la base guarda la profundidad", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/units");

    await expect(page.getByRole("heading", { name: "Estructura" })).toBeVisible();

    await page.getByRole("button", { name: /\+?\s*Nueva unidad/i }).click();
    await page.getByLabel("Nombre de la unidad").fill(FACULTAD);
    await page.getByRole("button", { name: "Crear unidad" }).click();
    await expect(arbol(page).getByText(FACULTAD)).toBeVisible();

    await page.getByRole("button", { name: /\+?\s*Nueva unidad/i }).click();
    await page.getByLabel("Nombre de la unidad").fill(DEPTO);
    await page.getByLabel("Cuelga de").selectOption({ label: FACULTAD });
    await page.getByRole("button", { name: "Crear unidad" }).click();
    await expect(arbol(page).getByText(DEPTO)).toBeVisible();

    // El oráculo, no el API: la profundidad la calcula un trigger y esto
    // comprueba que el trigger corrió, no que el servicio la devolvió bonita.
    expect(valor(`SELECT depth FROM unit WHERE name = ${lit(FACULTAD)}`)).toBe("1");
    expect(valor(`SELECT depth FROM unit WHERE name = ${lit(DEPTO)}`)).toBe("2");
    expect(valor(`SELECT organization_id FROM unit WHERE name = ${lit(DEPTO)}`)).toBe(
      ORG_UNACH,
    );
    expect(valor(`SELECT parent_id FROM unit WHERE name = ${lit(DEPTO)}`)).toBe(
      valor(`SELECT id FROM unit WHERE name = ${lit(FACULTAD)}`),
    );
  });

  test("desactivar la facultad se niega Y DICE cuál es la unidad que lo impide", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/units");

    // Cada botón dice a QUÉ unidad pertenece; sin eso no habría forma de
    // pulsar el de la facultad y no el del departamento, ni con un ratón ni con
    // un lector de pantalla.
    await page.getByRole("button", { name: `Desactivar ${FACULTAD}` }).click();

    const aviso = avisoDeError(page);
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText(DEPTO);

    // Y no se desactivó a medias: la base sigue diciendo que está activa.
    expect(valor(`SELECT status FROM unit WHERE name = ${lit(FACULTAD)}`)).toBe("active");
  });

  test("EL LADO QUE DEBE PASAR: de abajo arriba sí se desactiva", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/units");

    await page.getByRole("button", { name: `Desactivar ${DEPTO}` }).click();
    await expect(fila(page, DEPTO)).toContainText("desactivada");

    await page.getByRole("button", { name: `Desactivar ${FACULTAD}` }).click();
    await expect(fila(page, FACULTAD)).toContainText("desactivada");

    expect(valor(`SELECT status FROM unit WHERE name = ${lit(DEPTO)}`)).toBe("inactive");
    expect(valor(`SELECT status FROM unit WHERE name = ${lit(FACULTAD)}`)).toBe("inactive");
  });

  test("quien no gestiona no ve el formulario, y el API le dice 403 igualmente", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/units");

    await expect(page.getByRole("heading", { name: "Estructura" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Nueva unidad|Crear unidad/i })).toHaveCount(0);

    // Esconder el botón es cortesía. El control es el guard, y se comprueba
    // saltándose la pantalla por completo.
    const respuesta = await context.request.post(`${URL_API}/api/v1/units`, {
      data: { name: `${MARCA} colada por la ventana` },
      failOnStatusCode: false,
    });
    expect(respuesta.status()).toBe(403);
    expect(valor(`SELECT count(*) FROM unit WHERE name LIKE ${lit(MARCA + "% colada%")}`)).toBe(
      "0",
    );
  });

  test("y no ve la estructura de otra organización", async ({ page, context }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/units");
    await expect(page.getByRole("heading", { name: "Estructura" })).toBeVisible();
    await expect(page.getByText(FACULTAD)).toHaveCount(0);
    await expect(page.getByText(DEPTO)).toHaveCount(0);
    // Y tampoco por debajo: lo que RLS oculta no está, no es que no se pinte.
    expect(
      valor(
        `SELECT count(*) FROM unit WHERE organization_id = ${lit(SEMILLA.rodrigo.organizationId)}`,
      ),
    ).toBe("0");
  });
});
