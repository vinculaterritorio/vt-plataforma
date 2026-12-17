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
import { test, expect, type ConsoleMessage, type Page, type Request } from "@playwright/test";
import { URL_WEB } from "./entorno";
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
  /**
   * Igual, pero con 401. Sólo la landing: pregunta por `/api/v1/session` a
   * propósito para decidir si enseña «Iniciar sesión» o el atajo al trabajo, y
   * para quien llega sin sesión —que es a quien la landing existe para recibir—
   * la respuesta correcta es 401.
   */
  admite401?: boolean;
  /**
   * No acuñar sesión antes de abrirla. Lo necesita la landing y sólo ella: con
   * cookie, `app/page.tsx` hace `router.replace('/mi-trabajo')` dentro de un
   * efecto (el `router.replace` de `src/app/page.tsx`, leído), así que entrar
   * con sesión mediría «Mi trabajo» DOS veces y la landing ninguna, en verde.
   */
  sinSesion?: boolean;
}

/*
 * La raíz y la home de trabajo son dos pantallas distintas desde el 07-09-2026.
 *
 * El remoto trajo una landing pública y la puso en "/", donde hasta entonces
 * estaba «Mi trabajo». Decisión del dueño (Opción 1): la raíz es del público y
 * el trabajo se muda a "/mi-trabajo". Sin este par de filas, "/" seguiría en la
 * tabla exigiendo el título de otra pantalla, y la landing no la mediría nadie:
 * hoy no la mide nadie. Entra sin sesión y tolerando el 401 de /session, que es
 * la respuesta correcta para quien llega sin cookie.
 */
const PANTALLAS: Pantalla[] = [
  /*
   * "/" salió de esta tabla el 21-09-2026. Exigía el `h1` de la portada, que
   * se mudó a `apps/landing` con `6549b24`: desde entonces la raíz de la
   * plataforma no tiene página, y lo que se pintaba ahí era el 404 de producto.
   * Ahora es una redirección (a /login o a /mi-trabajo), y una redirección no
   * tiene `h1` que medir. La mide `error-y-404.spec.ts`, por la respuesta y
   * sin salir hacia el proveedor de identidad.
   */
  { ruta: "/mi-trabajo", titulo: /mi trabajo|trabajo/i },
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
  { ruta: "/admin", titulo: /Plataforma|Consumo/, admite403: true },
  { ruta: "/memberships", titulo: /membres/i },
  { ruta: "/admin/users", titulo: /.+/, admite403: true },
];

/*
 * Dos entradas con la misma `ruta` generan dos `test()` con el MISMO titulo, y
 * Playwright no avisa: aborta la coleccion entera. Es decir, `pnpm e2e` deja de
 * correr las 34 especificaciones y falla con un mensaje que habla de titulos
 * duplicados, no de rutas.
 *
 * Paso de verdad el 15-09-2026: `82a2618` cambio `/admin/ai-usage` por `/admin`
 * al retirar esa ruta (#139) y choco con el `/admin` que ya estaba doce lineas
 * mas arriba. Desde ese commit `pnpm e2e` no corrio ni una prueba, y nada lo
 * dijo, porque una puerta que no arranca no informa de lo que no midio.
 *
 * Esta comprobacion no evita el choque: lo traduce. Un error que nombra la ruta
 * repetida se arregla en diez segundos; uno que habla de titulos duplicados,
 * no.
 */
const repetidas = PANTALLAS.map((p) => p.ruta).filter(
  (ruta, i, todas) => todas.indexOf(ruta) !== i,
);
if (repetidas.length > 0) {
  throw new Error(
    `PANTALLAS tiene rutas repetidas: ${[...new Set(repetidas)].join(", ")}. ` +
      "Cada ruta va una sola vez: dos entradas iguales generan dos pruebas con " +
      "el mismo titulo y Playwright aborta la coleccion entera.",
  );
}

/** Ruido conocido del entorno de desarrollo, ajeno a la pantalla que se mide. */
const RUIDO = [/favicon\.ico/i, /React DevTools/i, /\[HMR\]/i, /Fast Refresh/i];
const esRuido = (texto: string) => RUIDO.some((r) => r.test(texto));

/**
 * Abre una pantalla y comprueba los cuatro criterios de «rota» de la cabecera.
 *
 * Es el cuerpo que tenía la prueba de la tabla, sacado a una función el
 * 13-10-2026 sin cambiar una línea, para poder medir igual una pantalla cuya
 * dirección no se conoce al coleccionar (`/capabilities/[id]/editar`: el
 * identificador lo da el API dentro de la prueba). `abrir` es la dirección que
 * se visita; `pantalla.ruta` sigue siendo el nombre que sale en los mensajes.
 */
async function comprobarQueMonta(
  page: Page,
  pantalla: Pantalla,
  abrir: string = pantalla.ruta,
): Promise<void> {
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
    if (pantalla.admite401 && respuesta.status() === 401) return;
    peticionesFallidas.push(`${respuesta.status()} ${url}`);
  });

  page.on("requestfailed", (peticion: Request) => {
    if (esRuido(peticion.url())) return;
    peticionesFallidas.push(`sin respuesta ${peticion.url()}`);
  });

  await page.goto(abrir, { waitUntil: "networkidle" });

  const h1 = page.locator("h1").first();
  await expect(h1, `${pantalla.ruta}: no pintó ningún h1`).toBeVisible({ timeout: 15_000 });
  await expect(h1).toHaveText(pantalla.titulo);

  const cuerpo = (await page.locator("body").innerText()).trim();
  expect(cuerpo, `${pantalla.ruta}: se quedó cargando`).not.toMatch(/^Cargando/i);

  expect(peticionesFallidas, `${pantalla.ruta}: el API respondió con error`).toEqual([]);
  expect(erroresConsola, `${pantalla.ruta}: errores en consola`).toEqual([]);
}

test.describe("las pantallas se abren de verdad", () => {
  for (const pantalla of PANTALLAS) {
    test(`${pantalla.ruta} monta sin errores`, async ({ page, context, baseURL }) => {
      if (!pantalla.sinSesion) {
        await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });
      }
      await comprobarQueMonta(page, pantalla);
    });
  }

  /*
   * La página de edición de una capacidad (#344 punto 2). No cabe en la tabla:
   * su dirección lleva el identificador de una capacidad que tiene que existir
   * y ser de quien mira, y eso no se sabe al coleccionar. Se crea por el API,
   * como Carla —gestora institucional de la UBB, que es una universidad— y se
   * abre SU página de edición.
   *
   * Lo que mide que la tabla no medía de esta pantalla: que monta el FORMULARIO
   * con los datos de la capacidad, y no una de las tres salidas sin formulario
   * («no se puede editar», «no se pudo cargar», «la edición no está
   * disponible»), que tienen el mismo `h1` y pasarían igual.
   *
   * ESCRITA EL 13-10-2026 Y NO CORRIDA: las suites de navegador las corre el
   * supervisor. Comprobado sin correrla: tipos, lint y `playwright test --list`.
   */
  test("/capabilities/[id]/editar monta sin errores", async ({ page, context, baseURL }) => {
    await entrarComo(context, "carla", { baseURL: baseURL ?? URL_WEB });
    const titulo = `VTQA-PANT-${Date.now().toString(36)} Capacidad para abrir su edición`;
    const alta = await context.request.post("/api/v1/capabilities", {
      data: { subjectType: "organizacion", title: titulo },
    });
    expect(alta.status(), await alta.text()).toBe(201);
    const { id } = (await alta.json()) as { id: string };

    await comprobarQueMonta(
      page,
      { ruta: "/capabilities/[id]/editar", titulo: /editar capacidad/i },
      `/capabilities/${id}/editar`,
    );

    // El formulario, con lo que se acaba de registrar; no una salida sin él.
    await expect(page.locator("#cap-titulo")).toHaveValue(titulo);
    await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeVisible();
  });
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
    // Rodrigo tiene una sola membresía (Agrícola Las Vegas). Carla tiene dos
    // (UBB + Corporación Territorial) y se queda en /contexto: no mide este caso.
    await entrarComo(context, "rodrigo", { conContexto: false });

    await page.goto("/contexto", { waitUntil: "networkidle" });

    // "/mi-trabajo" y no "/": la raíz es la landing pública desde el 07-09-2026,
    // y /\/$/ ya no la distingue de ella. El destino lo decide
    // `app/(protected)/contexto/page.tsx`; si allí se cambia, esto se pone rojo,
    // que es exactamente lo que tiene que pasar.
    await expect(page).toHaveURL(/\/mi-trabajo$/);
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
