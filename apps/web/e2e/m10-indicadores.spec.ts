/**
 * Cifras de operación (/indicators) y catálogo M10 (/admin/indicadores).
 *
 * El tablero operativo vive en /indicators (ECharts, sin jerga M-0x).
 * El catálogo con fórmulas PROPUESTA/firmadas y el registro de mediciones
 * viven en /admin/indicadores.
 *
 * Sesión acuñada por fuera (`e2e/sesion.ts`). AUTH_DEV_LOGIN sigue apagado.
 */
import { test, expect } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, valor, lit, sentarEnPlataforma, soltarDePlataforma } from "./oraculo";

test.describe("Cifras de operación · /indicators", () => {
  test("María (UnACh) ve el tablero operativo sin jerga PROPUESTA", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/indicators");

    await expect(page.getByRole("heading", { name: "Cifras de operación" })).toBeVisible();
    await expect(
      page.getByText(/PROPUESTA \(P-03\)|warehouse M10|FÓRMULA PROPUESTA|sin firma/i),
    ).toHaveCount(0);
    await expect(page.getByText(/M-03 · Propuesta/i)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Catálogo de indicadores" })).toHaveCount(0);

    const respuesta = await page.request.get("/api/v1/analytics/rol");
    expect(respuesta.status(), await respuesta.text()).toBe(200);
    const cuerpo = (await respuesta.json()) as { kind: string };
    expect(cuerpo.kind).toBe("analitica_rol");

    await expect(page.locator("canvas").first()).toBeVisible({ timeout: 15_000 });
  });

  test("la misma persona en la Secretaría Técnica no ve las cifras de la UnACh", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "mariaRegional");
    await page.goto("/indicators");
    await expect(page.getByRole("heading", { name: "Cifras de operación" })).toBeVisible();

    const respuesta = await page.request.get("/api/v1/indicators/snapshot");
    const cuerpo = (await respuesta.json()) as {
      indicators: { ambito: { organizationId: string } }[];
    };
    expect(
      cuerpo.indicators.every(
        (i) => i.ambito.organizationId === "00000000-0000-4000-8000-000000000002",
      ),
      JSON.stringify(cuerpo.indicators.map((i) => i.ambito)),
    ).toBe(true);
  });
});

test.describe("Catálogo M10 · /admin/indicadores", () => {
  let puesto = false;
  const CARLA = SEMILLA.carla.identityId;

  test.beforeAll(() => {
    puesto = sentarEnPlataforma(CARLA);
  });

  test.afterAll(() => {
    if (puesto) soltarDePlataforma(CARLA);
  });

  test("el tablero se puede ALIMENTAR: registrar una medición llega a la base", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/admin/indicadores", { waitUntil: "networkidle" });

    const formulario = page.locator("form").filter({ hasText: "Registrar una medición" });
    await expect(formulario, "el formulario de medición no llegó a la pantalla").toBeVisible({
      timeout: 20_000,
    });

    const opciones = await formulario.getByLabel("Indicador").locator("option").allTextContents();
    expect(opciones.join(" "), "ofrece un indicador de plataforma").not.toMatch(/^M-01|·\s*M-01/);

    const codigo = "M-03";
    const antes = Number(
      valor(
        `select count(*)::text from indicator_measurement m
           join indicator_definition d on d.id = m.definition_id
          where d.code = ${lit(codigo)}`,
      ),
    );

    await formulario.getByLabel("Indicador").selectOption(codigo);
    await formulario.getByLabel("Desde").fill("2026-01-01");
    await formulario.getByLabel("Hasta").fill("2026-01-31");
    await formulario.getByLabel("Valor").fill("7");
    await formulario.getByLabel("De dónde sale").fill("planilla de la prueba de navegador");
    await formulario.getByRole("button", { name: "Registrar medición" }).click();

    await expect(formulario).toContainText(/registrada/i);

    const despues = Number(
      valor(
        `select count(*)::text from indicator_measurement m
           join indicator_definition d on d.id = m.definition_id
          where d.code = ${lit(codigo)}`,
      ),
    );
    expect(despues, "la pantalla dijo que registró y la base no la tiene").toBe(antes + 1);

    consultar(
      `delete from indicator_measurement
        where source = ${lit("planilla de la prueba de navegador")}`,
    );
  });

  test("el catálogo de M10 no queda mudo: o hay definiciones o dice por qué no", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/admin/indicadores");

    await expect(page.getByRole("heading", { name: "Catálogo y mediciones" })).toBeVisible({
      timeout: 20_000,
    });

    const definiciones = await page.request.get("/api/v1/indicators/definitions");
    expect(definiciones.status(), await definiciones.text()).toBe(200);
    const lista = (await definiciones.json()) as { code: string; status: string }[];

    if (lista.length === 0) {
      await expect(page.getByText(/No hay indicadores en el catálogo/i)).toBeVisible();
      return;
    }

    for (const d of lista.slice(0, 3)) {
      const tarjeta = page.getByTestId(`ind-${d.code}`);
      await expect(tarjeta).toBeVisible();
      await expect(
        tarjeta.getByText(d.status === "firmada" ? /acordada|firmada/i : /sin firmar|propuesta/i),
        `${d.code} está «${d.status}» y la tarjeta tiene que decirlo`,
      ).toBeVisible();
    }
  });
});
