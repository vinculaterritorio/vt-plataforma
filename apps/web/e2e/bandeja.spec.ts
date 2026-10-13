/**
 * La bandeja de trabajo, abierta en un navegador — VT-CORE-RF-001,
 * VT-UX-WQ-001, VT-UX-NEXT-001, VT-UX-STATE-001.
 *
 * Los tres requisitos de UX son sobre la PANTALLA, así que aquí es donde se
 * cierran o no se cierran. La suite del API prueba que la bandeja se calcula;
 * ninguna prueba de API puede decir si «Mi trabajo» la enseña.
 *
 * Lo que se mide y en ningún otro sitio:
 *  · que la sección de pendientes aparece en la pantalla de inicio;
 *  · que un proyecto con el plazo pasado se ve, con la palabra «Atrasado» y no
 *    sólo con un color —quien no distinga rojo de ámbar tiene que poder leerlo—;
 *  · que cada pendiente trae la SIGUIENTE ACCIÓN escrita, que hasta hoy sólo
 *    existía como «qué botones quedan habilitados»;
 *  · y que el plazo se ve, que es la diferencia entre una lista y una bandeja.
 */
import { test, expect } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, lit } from "./oraculo";

const MARCA = `bandeja-e2e-${Date.now().toString(36)}`;
const ATRASADO = `${MARCA} obra con plazo vencido`;

test.beforeAll(() => {
  // Se siembra como `postgres`, igual que el resto de los frentes: el oráculo
  // mira y escribe la verdad entera, RLS incluida.
  consultar(
    `INSERT INTO project (organization_id, created_by, title, status, deadline)
     VALUES (${lit(SEMILLA.maria.organizationId)}::uuid,
             ${lit(SEMILLA.maria.identityId)}::uuid,
             ${lit(ATRASADO)},
             'ejecucion',
             (now() - interval '30 days')::date)`,
  );
});

test.afterAll(() => {
  consultar(`DELETE FROM project WHERE title = ${lit(ATRASADO)}`);
});

test("«Mi trabajo» enseña los pendientes, con su plazo y su siguiente acción", async ({
  page,
  context,
}) => {
  // La sesión se pone en el CONTEXTO, no en la página: la cookie vive en el
  // contexto del navegador. Pasarle la página falla con «addCookies is not a
  // function», medido al escribir esta suite.
  await entrarComo(context, "maria");
  // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
  await page.goto("/mi-trabajo");

  const bandeja = page.getByRole("list", { name: "Pendientes de la organización" });
  await expect(bandeja).toBeVisible();

  const fila = bandeja.getByRole("listitem").filter({ hasText: ATRASADO });
  await expect(fila).toHaveCount(1);

  // VT-UX-STATE-001: la urgencia, escrita. El color acompaña, no sustituye.
  await expect(fila.getByText("Atrasado")).toBeVisible();

  // VT-CORE-RF-001: el plazo se ve. Sin él es una lista, no una bandeja.
  await expect(fila.getByText(/^Plazo:/)).toBeVisible();

  // VT-UX-NEXT-001: qué falta hacer, dicho. Hasta hoy estaba implícito en qué
  // botones quedaban habilitados, que obliga a deducir de la interfaz lo que el
  // sistema ya sabe.
  await expect(fila.getByText(/^Siguiente acción:/)).toBeVisible();
  await expect(fila).toContainText(/cerrarlo con su nota/i);
});

test("el resumen dice cuántos hay y cuántos van atrasados", async ({ page, context }) => {
  await entrarComo(context, "maria");
  // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
  await page.goto("/mi-trabajo");

  // «No hay nada pendiente» y una lista en blanco NO son lo mismo: lo segundo se
  // lee como «esto no cargó». Con la siembra de arriba, aquí hay al menos uno.
  // El resumen concuerda en número desde #345 (68e17f0): «1 pendiente», «3 pendientes».
  await expect(page.getByText(/\d+ pendientes? · \d+ atrasados? · \d+ por vencer/i)).toBeVisible();
});

test("«Pendientes» y la lista de abajo se distinguen: no se leen como una contradicción", async ({
  page,
  context,
}) => {
  /*
   * Medido conduciendo el producto el 09-09-2026. Esta pantalla escribía
   * «Pendientes · No hay nada pendiente en esta organización» y justo debajo
   * pintaba una tabla con una necesidad dentro. Son dos listas distintas, pero
   * nada lo decía: la tabla era un `<table>` pelado, sin título y sin nombre
   * accesible. Leído seguido, la segunda línea desmiente a la primera.
   *
   * axe no lo marca —no es una infracción WCAG— así que las 163 pruebas de
   * navegador pasaban con esto en pantalla.
   */
  await entrarComo(context, "maria");
  await page.goto("/mi-trabajo");

  await expect(page.getByRole("heading", { name: "Pendientes" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Borradores" }),
    "la tabla de abajo sigue sin decir qué lista es",
  ).toBeVisible();

  // Y con nombre, para quien no ve la pantalla: dos tablas sin nombre en la
  // misma página son indistinguibles con un lector.
  await expect(page.getByRole("table", { name: "Borradores" })).toBeVisible();
});
