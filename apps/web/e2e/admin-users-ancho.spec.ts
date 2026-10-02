/**
 * #230 — /admin/users no desborda en horizontal, y a 390 px el nombre se lee.
 *
 * La prueba de componente corre en jsdom, que no calcula tablas: la primera
 * versión de #230 la pasaba mientras la tabla medía 1775 px a 1440 y «Estado» y
 * «Acciones» quedaban fuera de la vista en todas las filas (QA, 29-09-2026). Esto
 * mide con un navegador de verdad, a los tres anchos del DoD.
 *
 * Sólo mide MAQUETACIÓN, así que las respuestas del API se sirven desde aquí con
 * `page.route`: una sesión de administración de plataforma y un directorio con
 * nombres legales largos, los que rompían la tabla. La cookie `vt_sid` es de
 * relleno y NO es autoridad: el middleware sólo mira que exista (middleware.ts)
 * y aquí ninguna petición llega al API. Por eso no depende de la semilla ni del
 * asiento de plataforma, que ya mide `modulo-a-gd1a.spec.ts` contra el API real.
 */
import { test, expect, type Page } from "@playwright/test";
import { URL_WEB } from "./entorno";

const LARGO = "Corporación Regional de Desarrollo Productivo y Fomento Agroalimentario de Ñuble";

const persona = (i: number, membresias: number) => ({
  personId: `p-${i}`,
  vtIdentityId: `00000000-0000-4000-8000-0000000009${String(i).padStart(2, "0")}`,
  fullName: `Persona de prueba con nombre completo ${i}`,
  email: `persona.de.prueba.${i}@institucion-de-ejemplo.cl`,
  deactivated: false,
  memberships: Array.from({ length: membresias }, (_, j) => ({
    membershipId: `m-${i}-${j}`,
    organizationId: `org-${j}`,
    organizationName: `${LARGO} ${j + 1}`,
    organizationKind: "estado",
    role: j % 2 ? "representante_empresarial" : "gestor_regional",
  })),
});

/** Una, dos y cuatro membresías: con exactamente dos no había «+N más» y a 390 el nombre desaparecía. */
const DIRECTORIO = [persona(1, 1), persona(2, 2), persona(3, 4)];

async function servir(page: Page, baseURL = URL_WEB) {
  await page.context().addCookies([{ name: "vt_sid", value: "relleno-de-maquetacion", url: baseURL }]);
  await page.route("**/api/v1/**", async (route) => {
    const ruta = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "");
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (ruta === "/session") {
      return json({
        identityId: "00000000-0000-4000-8000-000000000999",
        displayName: "Administración de plataforma",
        activeContext: null,
        availableContexts: 0,
        contextState: "NO_MEMBERSHIPS",
        platformAdmin: true,
        actingOrganization: null,
      });
    }
    if (ruta === "/admin/persons/directory") return json(DIRECTORIO);
    if (ruta.startsWith("/organizations")) return json([]);
    if (ruta === "/contexts") return json([]);
    // Lo demás (bandeja, contadores del menú…) no cambia el ancho de la tabla.
    return json([]);
  });
}

for (const ancho of [1440, 1024]) {
  test(`#230 · a ${ancho} px la tabla cabe: nada desborda y «Acciones» está a la vista`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await servir(page, baseURL);
    await page.goto("/admin/users", { waitUntil: "networkidle" });
    const tabla = page.getByRole("table");
    await expect(tabla).toBeVisible();

    const medida = await page.evaluate(() => {
      const main = document.querySelector("main") ?? document.body;
      const t = document.querySelector("table")!;
      return {
        main: { scroll: main.scrollWidth, client: main.clientWidth },
        doc: { scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth },
        tabla: t.getBoundingClientRect().right,
        padre: t.parentElement!.getBoundingClientRect().right,
      };
    });
    expect(medida.main.scroll, `main desborda: ${JSON.stringify(medida)}`).toBeLessThanOrEqual(medida.main.client);
    expect(medida.doc.scroll, `la página desborda: ${JSON.stringify(medida)}`).toBeLessThanOrEqual(medida.doc.client);
    expect(medida.tabla).toBeLessThanOrEqual(medida.padre + 1);

    // La última columna, dentro de la vista en todas las filas.
    for (const boton of await page.getByRole("button", { name: /Añadir organización/ }).all()) {
      const caja = (await boton.boundingBox())!;
      expect(caja.x + caja.width).toBeLessThanOrEqual(ancho);
    }
  });
}

test("#230 · a 390 px el nombre de la organización se lee (ancho > 0) y no hay desborde", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await servir(page, baseURL);
  await page.goto("/admin/users", { waitUntil: "networkidle" });
  await expect(page.getByTestId("persona-p-2")).toBeVisible();

  const nombres = await page.evaluate(() =>
    [...document.querySelectorAll('[data-recortable]')]
      .filter((el) => (el.textContent ?? "").startsWith("Corporación"))
      .map((el) => el.getBoundingClientRect().width),
  );
  expect(nombres.length).toBeGreaterThan(0);
  for (const w of nombres) expect(w, `un nombre quedó en ${w}px`).toBeGreaterThan(100);

  const desborde = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(desborde).toBeLessThanOrEqual(0);
});
