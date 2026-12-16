/**
 * M10 en el navegador — /indicators.
 *
 * Es el último eslabón de la demo: la pantalla donde la cadena
 * necesidad → desafío → … → proyecto se convierte en cifras. Lo que se comprueba
 * aquí y no en las pruebas de API:
 *
 *  1. Que la pantalla ABRE y pinta números, no un esqueleto vacío.
 *  2. Que lo que se ve coincide con lo que el API devuelve para ESA sesión. Un
 *     tablero que muestra otra cosa que su propia fuente es peor que uno vacío.
 *  3. Que el contexto manda: la misma persona en la Secretaría Técnica y en la
 *     UnACh no ve las mismas cifras.
 *  4. Que el catálogo de M10 distingue a simple vista una fórmula PROPUESTA de
 *     una acordada.
 *
 * Sesión acuñada por fuera (`e2e/sesion.ts`). AUTH_DEV_LOGIN sigue apagado.
 */
import { test, expect } from "@playwright/test";
import { entrarComo } from "./sesion";
import { consultar, valor, lit } from "./oraculo";
import { indicatorTitle } from "../src/services/indicators";

interface IndicadorApi {
  id: string;
  numerador: number;
  denominador: number | null;
  nCelda: number;
}

test.describe("M10 · /indicators", () => {
  test("María (UnACh) ve las cifras de operación y cuadran con su propio API", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/indicators");

    await expect(page.getByRole("heading", { name: "Cifras de operación" })).toBeVisible();
    // El aviso no es decoración: sin él, alguien cita una cifra propuesta.
    // (Texto de #344 punto 7, 4e65c9d: sin nombres internos.)
    await expect(page.getByText(/no permiten atribuir resultados a la plataforma/i).first()).toBeVisible();

    const respuesta = await page.request.get("/api/v1/indicators/snapshot");
    expect(respuesta.status(), await respuesta.text()).toBe(200);
    const { indicators } = (await respuesta.json()) as { indicators: IndicadorApi[] };
    const m03 = indicators.find((i) => i.id === "M-03")!;
    const m04 = indicators.find((i) => i.id === "M-04")!;

    // Sin códigos internos en UI (estándar): se busca la fila por el título
    // en castellano y se lee lo que hay dentro.
    for (const [codigo, ind] of [
      ["M-03", m03],
      ["M-04", m04],
    ] as const) {
      const titulo = indicatorTitle(codigo);
      // Sólo la celda «Indicador»: el texto también puede aparecer en «Qué se contó».
      const fila = page.locator("tr").filter({
        has: page.locator('td[data-label="Indicador"]', { hasText: titulo }),
      });
      await expect(fila).toHaveCount(1);
      await expect(
        fila.locator('td[data-label="Valor"]'),
        `${titulo}: la pantalla y el API tienen que decir lo mismo`,
      ).toHaveText(String(ind.numerador));
      // La columna se llama «Casos considerados» desde #344 punto 7 (4e65c9d).
      await expect(fila.locator('td[data-label="Casos considerados"]')).toHaveText(String(ind.nCelda));
    }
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
    // Ñuble, no UnACh. Si el ámbito viajara mal, aquí saldría el otro id.
    expect(
      cuerpo.indicators.every(
        (i) => i.ambito.organizationId === "00000000-0000-4000-8000-000000000002",
      ),
      JSON.stringify(cuerpo.indicators.map((i) => i.ambito)),
    ).toBe(true);
  });

  test("el tablero se puede ALIMENTAR: registrar una medición llega a la base", async ({
    context,
    page,
  }) => {
    /*
     * `POST /indicators/measurements` existía desde M10 (RF-002/RF-003) y NINGUNA
     * pantalla lo alcanzaba: el catálogo enseñaba los indicadores y no había manera
     * de alimentarlos, así que sus cifras eran «sin datos» POR CONSTRUCCIÓN.
     */
    await entrarComo(context, "maria");
    await page.goto("/indicators", { waitUntil: "networkidle" });

    const formulario = page.locator("form").filter({ hasText: "Registrar una medición" });
    await expect(formulario, "el formulario de medición no llegó a la pantalla").toBeVisible();

    /*
     * Y NO ofrece los de plataforma. Su cifra la calcula un proceso por lotes, y
     * publicarla desde una sesión con contexto dejaría que cualquier institución
     * pusiera un número a nombre de todas: el servidor lo rechaza con ese motivo,
     * así que ofrecerlo sería un desplegable lleno de opciones que van a fallar.
     */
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

    // El oráculo: la cifra está en la base, no sólo en el aviso de la pantalla.
    const despues = Number(
      valor(
        `select count(*)::text from indicator_measurement m
           join indicator_definition d on d.id = m.definition_id
          where d.code = ${lit(codigo)}`,
      ),
    );
    expect(despues, "la pantalla dijo que registró y la base no la tiene").toBe(antes + 1);

    // La limpieza va por la FUENTE, que es lo único que identifica a esta fila como
    // de la prueba: borrar por indicador se llevaría mediciones reales.
    consultar(
      `delete from indicator_measurement
        where source = ${lit('planilla de la prueba de navegador')}`,
    );
  });

  test("el catálogo de M10 no queda mudo: o hay definiciones o dice por qué no", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/indicators");

    await expect(page.getByRole("heading", { name: "Catálogo de indicadores" })).toBeVisible();

    const definiciones = await page.request.get("/api/v1/indicators/definitions");
    expect(definiciones.status(), await definiciones.text()).toBe(200);
    const lista = (await definiciones.json()) as { code: string; status: string }[];

    if (lista.length === 0) {
      // Estado de hoy en la base de desarrollo: el seed
      // `db/seeds/indicadores-propuestos.sql` nunca se aplicó. La pantalla lo
      // dice en vez de dejar un hueco, pero el catálogo está vacío y eso es lo
      // que se vería en la demo.
      await expect(page.getByText(/No hay indicadores en el catálogo/i)).toBeVisible();
      return;
    }

    // Con catálogo, cada tarjeta tiene que decir si su fórmula está acordada.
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
