/**
 * El buscador global, abierto en un navegador — VT-CORE-RF-002.
 *
 * Las otras dos suites prueban las dos mitades por separado y ninguna prueba el
 * conjunto: la del API prueba que la consulta encuentra, y la del componente
 * prueba el teclado contra un servicio de mentira. Lo que sólo se puede medir
 * aquí es que **la cadena entera existe**: escribir en la barra, que la petición
 * salga con la sesión puesta, que RLS acote de verdad y que pulsar el resultado
 * lleve a la ficha.
 *
 * Es también la única prueba que ve el buscador **desde otra pantalla**, que es
 * lo que distingue «búsqueda global» de una pantalla de búsqueda: se abre
 * `/needs` y se busca un PROYECTO.
 */
import { test, expect } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, lit } from "./oraculo";

const MARCA = `busqe2e${Date.now().toString(36)}`;
const PROYECTO = `${MARCA} canal de regadio en Ñuble`;

test.beforeAll(() => {
  consultar(
    `INSERT INTO project (organization_id, created_by, title, summary, status)
     VALUES (${lit(SEMILLA.maria.organizationId)}::uuid,
             ${lit(SEMILLA.maria.identityId)}::uuid,
             ${lit(PROYECTO)},
             'sembrado por la prueba de busqueda',
             'ejecucion')`,
  );
});

test.afterAll(() => {
  consultar(`DELETE FROM project WHERE title = ${lit(PROYECTO)}`);
});

test("desde otra pantalla, encuentra un proyecto y lleva a su ficha", async ({
  page,
  context,
}) => {
  // La sesión va en el CONTEXTO, no en la página: la cookie vive en el contexto
  // del navegador y pasarle la página falla con «addCookies is not a function».
  await entrarComo(context, "maria");

  // A propósito NO se empieza en la pantalla de proyectos: si el buscador sólo
  // funcionara en su propia pantalla no sería global.
  await page.goto("/needs");

  const campo = page.getByRole("combobox", { name: "Buscar en todo" });
  await expect(campo).toBeVisible();

  await campo.fill(MARCA);

  const resultados = page.getByRole("listbox", { name: "Resultados" });
  const fila = resultados.getByRole("option").filter({ hasText: PROYECTO });
  await expect(fila).toHaveCount(1);
  // El tipo, escrito: sin él dos objetos que se llaman parecido son el mismo.
  await expect(fila).toContainText("Proyecto");

  await fila.click();
  /*
   * `waitForURL` Y NO `toHaveURL`, Y EL MOTIVO SE MIDIÓ.
   *
   * Esta línea puso la suite en rojo el 09-09-2026 con `toHaveURL`. La traza
   * de aquel fallo dice que el clic SÍ navegó: salió la petición RSC de
   * `/projects/<id>` y contestó 200. Tardó **5018 ms**, y el presupuesto por
   * defecto de una aserción de Playwright es 5000. La navegación no se perdió:
   * llegó 18 ms tarde.
   *
   * Lo que costaba esos cinco segundos no es el producto: es que `next dev`
   * compila la ruta la PRIMERA vez que alguien entra en ella. Medido sobre esta
   * misma máquina ociosa: 2,27 s en frío contra 0,131–0,156 s en caliente, la
   * misma URL. Con la máquina cargada por 163 pruebas, ese arranque cruza los
   * cinco segundos. Por eso repetir la prueba diez veces seguidas NO reproduce
   * nada —la primera pagó la compilación y las otras nueve reusaron el
   * servidor— y por eso parecía inestabilidad sin causa.
   *
   * `toHaveURL` gasta el presupuesto de una ASERCIÓN (5 s) en algo que es una
   * NAVEGACIÓN. `waitForURL` usa el presupuesto de navegación, que aquí no está
   * fijado y queda acotado por el tiempo de la prueba (30 s). Un clic que de
   * verdad no navegue sigue saliendo rojo; lo que deja de salir rojo es el
   * compilador.
   *
   * Y no se sube el número a 10 s: un umbral inventado vuelve a ser una puerta
   * de rendimiento sobre el servidor de desarrollo, que es lo que nunca quiso
   * medir esta prueba.
   */
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: PROYECTO })).toBeVisible();
});

test("el resultado dice el estado en castellano, no el valor de la base", async ({
  page,
  context,
}) => {
  // Medido conduciendo el producto el 09-09-2026: el desplegable decía `draft`
  // mientras la tabla de la misma pantalla decía `BORRADOR`. El servicio de
  // búsqueda proyecta la columna cruda y el `<li>` la pintaba tal cual, en las
  // NUEVE ramas. Aquí se mide sobre un proyecto en ejecución, que es lo que
  // siembra este archivo.
  await entrarComo(context, "maria");
  await page.goto("/mi-trabajo");

  await page.getByRole("combobox", { name: "Buscar en todo" }).fill(MARCA);
  const fila = page
    .getByRole("listbox", { name: "Resultados" })
    .getByRole("option")
    .filter({ hasText: PROYECTO });
  await expect(fila).toHaveCount(1);

  await expect(fila, "el desplegable enseñó el valor crudo de la base").not.toContainText(
    "ejecucion",
  );
  await expect(fila).toContainText("En ejecución");
});

test("«nuble» sin eñe encuentra «Ñuble», que es la región del producto", async ({
  page,
  context,
}) => {
  // El lematizador español quita las tildes de las vocales y NO la eñe. La
  // migración 0047 lo resuelve con `translate` en los dos lados; esto comprueba
  // que los dos lados llegan hasta el navegador, que es donde se escribe sin eñe.
  await entrarComo(context, "maria");
  // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
  await page.goto("/mi-trabajo");

  await page.getByRole("combobox", { name: "Buscar en todo" }).fill(`${MARCA} nuble`);
  await expect(
    page.getByRole("listbox", { name: "Resultados" }).getByRole("option").filter({
      hasText: PROYECTO,
    }),
  ).toHaveCount(1);
});

test("se llega y se elige sólo con el teclado", async ({ page, context }) => {
  await entrarComo(context, "maria");
  // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
  await page.goto("/mi-trabajo");

  const campo = page.getByRole("combobox", { name: "Buscar en todo" });
  await campo.focus();
  await campo.fill(MARCA);
  await expect(
    page.getByRole("listbox", { name: "Resultados" }).getByRole("option").first(),
  ).toBeVisible();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");

  // Sin ratón en ningún momento. Un buscador al que sólo se llega pulsando es un
  // buscador que la mitad de la gente no puede usar.
  //
  // `waitForURL` por lo mismo que arriba: la navegación no cabe en el
  // presupuesto de una aserción cuando `next dev` compila la ruta al entrar.
  await page.waitForURL(/\/projects\/[0-9a-f-]{36}$/);
});
