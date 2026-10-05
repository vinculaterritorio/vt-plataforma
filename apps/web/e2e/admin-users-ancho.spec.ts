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

/*
 * #289 (reparo 3) — el rol plegado se lee. Es el dato que se decide en esta
 * pantalla y quedaba en «Gestor i…» a 1024 y «Gestor insti…» a 1440, porque
 * nombre y rol encogían a la par. Ahora cede primero el nombre, hasta un suelo.
 *
 * ESCRITO SIN CORRER (02-10-2026): quien lo añadió no podía levantar la suite.
 * Los umbrales salen de medir la hoja en Chromium con celdas sueltas de 300 y
 * 450 px, no de esta pantalla; si la primera corrida da otro ancho de columna,
 * se ajusta el umbral con la medida real, no se borra la prueba.
 */
for (const [ancho, minimoVisible] of [
  [1440, 1],
  [1024, 0.8],
] as const) {
  test(`#289 · a ${ancho} px el rol plegado se lee y el nombre conserva su suelo`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    await servir(page, baseURL);
    await page.goto("/admin/users", { waitUntil: "networkidle" });
    await expect(page.getByRole("table")).toBeVisible();

    const pastillas = await page.evaluate(() =>
      [...document.querySelectorAll("table [data-recortable]")].map((el) => ({
        texto: el.textContent ?? "",
        visible: el.clientWidth,
        entero: el.scrollWidth,
      })),
    );
    const roles = pastillas.filter((p) => !p.texto.startsWith("Corporación"));
    const nombres = pastillas.filter((p) => p.texto.startsWith("Corporación"));
    expect(roles.length).toBeGreaterThan(0);
    expect(nombres.length).toBe(roles.length);
    for (const r of roles) {
      expect(
        r.visible / r.entero,
        `«${r.texto}» se ve ${r.visible} de ${r.entero} px a ${ancho}`,
      ).toBeGreaterThanOrEqual(minimoVisible);
    }
    // El suelo del nombre es --vt-space-4xl (64 px): no vuelve a quedar en cero.
    for (const n of nombres) expect(n.visible, `un nombre quedó en ${n.visible}px`).toBeGreaterThanOrEqual(60);
  });
}

/*
 * #289 (reparo 2) — con «Ver completa» abierto, estrechar de 1024 a 390 quitaba
 * el recorte (bajo 768 el texto parte línea) y el botón y el panel se
 * desmontaban con el foco dentro.
 *
 * Corrido por primera vez el 05-10-2026 (#322), y fallaba por la prueba: el
 * botón se buscaba por `/Ver completa/`, y al abrirlo pasa a llamarse «Ver
 * menos …», así que el localizador dejaba de casar justo después de pulsar. Se
 * localiza por lo que NO cambia: es el disclosure de la celda de membresías
 * (`aria-controls`), se llame como se llame.
 *
 * Y mide el caso de verdad, no uno parecido: comprueba que a 390 el recorte
 * desapareció —sin eso el botón seguiría justificado por `recortada` y la
 * prueba pasaría sin tocar el defecto— y que el foco está en ESE botón, con su
 * panel a la vista.
 */
test("#289 · con «Ver completa» abierto, pasar de 1024 a 390 px no manda el foco a body", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await servir(page, baseURL);
  await page.goto("/admin/users", { waitUntil: "networkidle" });

  // La persona 1 tiene UNA membresía de nombre largo: recortada, sin «+N más».
  const fila = page.getByTestId("persona-p-1");
  const boton = fila.locator('td[data-label="Organizaciones y rol"] button[aria-controls]');
  await expect(boton, "a 1024 el nombre va recortado: tiene que ofrecerse verlo entero").toHaveCount(1);
  // Plegado se llama «Ver completa…»: es el botón que se quería, no otro.
  await expect(boton).toHaveAccessibleName(/^Ver completa/);
  const recortes = () =>
    fila.locator("[data-recortable]").evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).length);
  expect(await recortes(), "a 1024 nada va recortado: la prueba no ejercita el caso").toBeGreaterThan(0);

  await boton.focus();
  await page.keyboard.press("Enter");
  await expect(boton).toHaveAttribute("aria-expanded", "true");
  await expect(boton).toHaveAccessibleName(/^Ver menos/);
  await expect(boton).toBeFocused();
  const panel = page.locator(`[id="${await boton.getAttribute("aria-controls")}"]`);
  await expect(panel).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  // Dos cuadros: el ResizeObserver mide y React repinta.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  // El caso: a 390 el texto parte línea y YA NO hay recorte que justifique el
  // botón. Lo único que lo mantiene es que está abierto y tiene el foco.
  await expect.poll(recortes, { message: "a 390 sigue habiendo recorte: no se mide el desmontaje" }).toBe(0);

  const foco = await page.evaluate(() => ({
    etiqueta: document.activeElement?.tagName,
    expandido: document.activeElement?.getAttribute("aria-expanded"),
  }));
  expect(foco.etiqueta, "el foco cayó en <body>").not.toBe("BODY");
  expect(foco.expandido).toBe("true");
  // El mismo botón, todavía en el documento, con su panel abierto.
  await expect(boton).toBeFocused();
  await expect(panel).toBeVisible();
});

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
