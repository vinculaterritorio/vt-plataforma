/**
 * Abrir todas las pantallas, que es lo único que nunca se hizo.
 *
 * Las pantallas de M06, M07, M08, M11 y M13 se escribieron y se dieron por
 * buenas con `next build` y con pruebas de componente. Ninguna de las dos cosas
 * ve lo que este spec ve: `next build` compila una página a la que le falta la
 * hoja de estilos, y una prueba de componente monta el componente con datos
 * inventados, sin API, sin sesión y sin RLS. La página de capacidades estuvo
 * completamente rota —500 en el navegador— con `tsc --noEmit` en verde y sus
 * siete pruebas de componente en verde. Sólo abrirla lo dijo.
 *
 * Qué cuenta aquí como «rota», y por qué cada criterio:
 *
 *  - **Petición al API en 4xx/5xx.** Es como se cazó el 500 de capacidades. Las
 *    rutas de administración son la excepción declarada: Carla no es
 *    administradora de plataforma y un 403 ahí es la respuesta correcta.
 *  - **Error en consola.** Un `undefined` al pintar no rompe el build ni tumba
 *    la página; deja media pantalla en blanco y un error en la consola.
 *  - **Sin `h1`.** Toda pantalla del producto tiene título. Si no hay, o no
 *    montó o se quedó en el cargando.
 *  - **Sigue diciendo «Cargando»** pasado el tiempo de espera: la sesión no
 *    resolvió y lo que se mediría después sería el esqueleto, no la pantalla.
 *
 * La sesión se acuña por fuera (`sesion.ts`): no se enciende `AUTH_DEV_LOGIN`.
 */
import { test, expect, type ConsoleMessage, type Request } from "@playwright/test";
import { entrarComo } from "./sesion";

interface Pantalla {
  ruta: string;
  /** Lo que tiene que decir el `h1`. */
  titulo: RegExp;
  /**
   * Rutas donde un 403 del API es la respuesta correcta y no un defecto:
   * Carla no es administradora de plataforma.
   */
  admite403?: boolean;
}

const PANTALLAS: Pantalla[] = [
  { ruta: "/", titulo: /mi trabajo|trabajo/i },
  { ruta: "/needs", titulo: /necesidades/i },
  { ruta: "/needs/new", titulo: /necesidad/i },
  { ruta: "/challenges", titulo: /desaf/i },
  { ruta: "/capabilities", titulo: /capacidades/i },
  { ruta: "/capabilities/new", titulo: /capacidad/i },
  { ruta: "/projects", titulo: /proyectos/i },
  { ruta: "/projects/new", titulo: /proyecto/i },
  { ruta: "/agreements", titulo: /convenios/i },
  { ruta: "/internships", titulo: /pr[áa]cticas/i },
  { ruta: "/training", titulo: /formaci[óo]n/i },
  { ruta: "/knowledge", titulo: /conocimiento/i },
  { ruta: "/indicators", titulo: /cifras|indicadores/i },
  { ruta: "/organizations", titulo: /organizaciones/i },
  { ruta: "/admin/ai-usage", titulo: /.+/, admite403: true },
  { ruta: "/memberships", titulo: /membres/i },
  { ruta: "/admin", titulo: /.+/, admite403: true },
  { ruta: "/admin/users", titulo: /.+/, admite403: true },
];

/** Ruido conocido del entorno de desarrollo, ajeno a la pantalla que se mide. */
const RUIDO = [/favicon\.ico/i, /React DevTools/i, /\[HMR\]/i, /Fast Refresh/i];
const esRuido = (texto: string) => RUIDO.some((r) => r.test(texto));

test.describe("las pantallas se abren de verdad", () => {
  for (const pantalla of PANTALLAS) {
    test(`${pantalla.ruta} monta sin errores`, async ({ page, context, baseURL }) => {
      await entrarComo(context, "carla", { baseURL: baseURL ?? "http://localhost:3000" });

      const erroresConsola: string[] = [];
      const peticionesFallidas: string[] = [];

      page.on("console", (mensaje: ConsoleMessage) => {
        if (mensaje.type() !== "error") return;
        // El texto de «Failed to load resource» NO lleva la URL dentro: viene en
        // `location`. Filtrando sólo por texto, el 404 del favicon tumbaba las
        // diecisiete pantallas y tapaba lo que este spec existe para ver.
        const origen = mensaje.location()?.url ?? "";
        if (esRuido(mensaje.text()) || esRuido(origen)) return;
        erroresConsola.push(`${mensaje.text()} ${origen}`.trim());
      });

      page.on("response", (respuesta) => {
        const url = respuesta.url();
        if (!url.includes("/api/v1")) return;
        if (respuesta.status() < 400) return;
        if (pantalla.admite403 && respuesta.status() === 403) return;
        peticionesFallidas.push(`${respuesta.status()} ${url}`);
      });

      page.on("requestfailed", (peticion: Request) => {
        if (esRuido(peticion.url())) return;
        peticionesFallidas.push(`sin respuesta ${peticion.url()}`);
      });

      await page.goto(pantalla.ruta, { waitUntil: "networkidle" });

      const h1 = page.locator("h1").first();
      await expect(h1, `${pantalla.ruta}: no pintó ningún h1`).toBeVisible({ timeout: 15_000 });
      await expect(h1).toHaveText(pantalla.titulo);

      const cuerpo = (await page.locator("body").innerText()).trim();
      expect(cuerpo, `${pantalla.ruta}: se quedó cargando`).not.toMatch(/^Cargando/i);

      expect(peticionesFallidas, `${pantalla.ruta}: el API respondió con error`).toEqual([]);
      expect(erroresConsola, `${pantalla.ruta}: errores en consola`).toEqual([]);
    });
  }
});

/**
 * `/contexto` es el único que no se puede meter en la tabla de arriba, porque
 * su comportamiento correcto depende de cuántas membresías tenga quien mira.
 * La regla está escrita en la propia pantalla —«con una sola membresía no se
 * pregunta: se activa y se sigue»— y sin probarla por los dos lados no se
 * distingue de una pantalla rota que rebota al inicio.
 */
test.describe("elegir contexto pregunta sólo cuando hay algo que elegir", () => {
  test("con una sola membresía no pregunta y sigue al trabajo", async ({ page, context }) => {
    await entrarComo(context, "carla", { conContexto: false });

    await page.goto("/contexto", { waitUntil: "networkidle" });

    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("h1").first()).toHaveText(/mi trabajo/i);
  });

  test("con varias membresías las ofrece y no elige por su cuenta", async ({ page, context }) => {
    // María tiene tres membresías activas: UnACh (dos roles) y Secretaría Técnica.
    await entrarComo(context, "maria", { conContexto: false });

    await page.goto("/contexto", { waitUntil: "networkidle" });

    await expect(page).toHaveURL(/\/contexto/);
    const opciones = page.getByRole("button", { name: /universidad|secretar/i });
    expect(await opciones.count(), "no ofreció las membresías").toBeGreaterThan(1);
  });
});
