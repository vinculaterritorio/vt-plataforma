/**
 * Las dos pantallas de fallo, abiertas de verdad — #126, ADR-070.
 *
 * ───────────────────────────────────────────────── POR QUE HACIA FALTA
 *
 * `not-found.tsx` y `error.tsx` no tenian NINGUNA prueba de extremo a extremo.
 * Existian, tenian prueba de unidad del componente que pintan, y nadie habia
 * comprobado nunca que se rendericen al visitar una direccion que no existe.
 * Eso importa mas de lo que parece: son componentes de servidor dentro de
 * convenciones del enrutador de Next, y ahi lo que se rompe no es el render
 * —que la prueba de unidad ya cubre— sino el cableado.
 *
 * El hueco se vuelve riesgo en el momento en que el panel se muda a
 * `packages/ui`, que es lo que hace #126. Una migracion sin red es como se
 * pierde una pantalla sin que nadie se entere hasta que un usuario la encuentra.
 *
 * ──────────────────────────────────────────────────── QUE SE MIDE AQUI
 *
 * Lo que CLAUDE.md exige de un error, no como se ve: que diga que paso y que
 * hacer, y que no enseñe ni traza, ni identificador interno, ni codigo sin
 * traducir. La forma la fija `ErrorPanel` y la vigilan sus 30 pruebas; esto
 * comprueba que la pantalla llega a pintarse y que lo que llega cumple la regla.
 */
import { test, expect } from "@playwright/test";
import { entrarComo } from "./sesion";

const RUTA_INEXISTENTE = "/esta-ruta-no-existe-nunca-existio";

test.describe("la pantalla de «aqui no hay nada» (404)", () => {
  /*
   * CON SESION, y no es un detalle del arnes: es la primera cosa que esta
   * prueba enseño al escribirla.
   *
   * Anonimo, una ruta desconocida NO llega al 404. El middleware la trata como
   * protegida y manda a `/login?redirect_to=...` con un 307 — que es lo
   * correcto: decirle a quien no ha entrado que una direccion no existe ya es
   * decirle algo sobre lo que hay dentro. El 404 vive detras de la puerta.
   */
  test.beforeEach(async ({ context }) => {
    await entrarComo(context, "carla");
  });
  test("una direccion que no existe pinta el panel, con sus dos filas", async ({ page }) => {
    const respuesta = await page.goto(RUTA_INEXISTENTE, {
      waitUntil: "networkidle",
    });

    // 404 de verdad, no un 200 con cara de error: lo que responde el servidor
    // es lo que leen los buscadores y los clientes automaticos.
    expect(respuesta?.status(), "el 404 tiene que ser un 404").toBe(404);

    await expect(page.getByRole("heading", { name: /aqu[ií] no hay nada/i })).toBeVisible();
    await expect(page.getByText("Qué pasó", { exact: true })).toBeVisible();
    await expect(page.getByText("Qué hacer", { exact: true })).toBeVisible();
  });

  test("ofrece una salida, y es un enlace de verdad", async ({ page }) => {
    // Un error sin salida es un callejon. Y navegar es un ENLACE: se abre en
    // otra pestaña, se copia, y el lector de pantalla lo anuncia como tal.
    await page.goto(RUTA_INEXISTENTE, { waitUntil: "networkidle" });

    const salida = page.getByRole("link", { name: /mi trabajo/i });
    await expect(salida).toBeVisible();
    await expect(salida).toHaveAttribute("href", "/mi-trabajo");
  });

  test("no enseña ni codigo interno, ni correlationId, ni traza", async ({ page }) => {
    // La regla dura de CLAUDE.md, medida sobre lo que la persona ve de verdad
    // —no sobre la API del componente, que ya no admite ninguno de los tres—.
    await page.goto(RUTA_INEXISTENTE, { waitUntil: "networkidle" });

    const visible = (await page.locator("body").innerText()).toLowerCase();
    for (const prohibido of ["correlationid", "vt_", "stack", "digest", "at async"]) {
      expect(visible, `la pantalla enseña «${prohibido}»`).not.toContain(prohibido);
    }
  });

  test("y no confirma si la cosa existe en otra organizacion", async ({ page }) => {
    // B3 §33: la API responde 404 a la necesidad de otra organizacion justamente
    // para no confirmar que existe. Si esta pantalla dijera «no tienes permiso»,
    // desharia esa decision en la ultima linea del recorrido.
    await page.goto(RUTA_INEXISTENTE, { waitUntil: "networkidle" });

    const visible = (await page.locator("body").innerText()).toLowerCase();
    expect(visible).not.toMatch(/no tienes permiso|sin permiso|no autorizado/);
  });

  test("la hora que se ofrece a soporte es legible y de 24 horas", async ({ page }) => {
    // Es lo que sustituye al correlationId: sirve para situar el suceso en los
    // registros sin enseñar nada de dentro. En «a. m.» no sirve para dictarla.
    await page.goto(RUTA_INEXISTENTE, { waitUntil: "networkidle" });

    const reloj = page.locator("time");
    await expect(reloj).toBeVisible();
    await expect(reloj).toHaveText(/^\d{1,2}:\d{2}$/);
  });
});

/*
 * La raíz de la plataforma NO es el 404 — 21-09-2026.
 *
 * Desde `6549b24` la portada vive en `apps/landing` y `/` no tiene página
 * aquí. Seguía en la lista de rutas públicas, así que quien escribía la
 * dirección a secas veía «Aquí no hay nada», en local y en producción. Se mide
 * la RESPUESTA y no la pantalla final: sin sesión, el destino de /login es el
 * proveedor de identidad, que no es de este repositorio.
 */
test.describe("la raiz de la plataforma", () => {
  test("sin sesion es un 307 a /login, no el panel de «aqui no hay nada»", async ({ request }) => {
    const respuesta = await request.get("/", { maxRedirects: 0 });
    expect(respuesta.status()).toBe(307);
    const destino = new URL(respuesta.headers()["location"] ?? "", "http://raiz.invalid");
    expect(destino.pathname).toBe("/login");
  });

  test("con sesion lleva a Mi trabajo", async ({ context, page }) => {
    await entrarComo(context, "carla");
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/mi-trabajo$/);
    await expect(page.getByRole("heading", { name: /aqu[ií] no hay nada/i })).toHaveCount(0);
  });
});
