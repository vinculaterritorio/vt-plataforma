/**
 * `/admin/memberships`, por los dos lados — R-2, #342.
 *
 * ─── QUÉ HABÍA AQUÍ, Y POR QUÉ NO CORRÍA ───────────────────────────────────
 * Diecisiete pruebas llegadas con origin/main el 08-09-2026 que acuñaban la
 * sesión con cookies inventadas (`test-user-no-permissions`), rechazadas por
 * forma antes de mirar la tabla, y que respondían cada petición con
 * `page.route` contra el 3001. No medían la pantalla: medían su propio mock.
 * Estaban en NO_CORREN (`src/__tests__/specs-declarados.test.ts`).
 *
 * ─── QUÉ MIDE AHORA ────────────────────────────────────────────────────────
 * Lo mismo que nombraban —tabla, agregar, revocar, reactivar, teclado, móvil,
 * fallo de carga— sobre una sesión real (`sesion.ts`), el API real y la base
 * como oráculo (`oraculo.ts`), y con la regla que decidió el dueño el
 * 07-10-2026 (L-196): ningún rol de organización administra membresías; sólo
 * la administración de la plataforma, y sólo donde tiene una membresía que es
 * su contexto (opción A, 08-10).
 *
 * Cada flujo va por DOS lados:
 *   · la administradora de la plataforma con membresía en la UnACh lo ejecuta
 *     y la base confirma lo que la pantalla dijo;
 *   · María, gestora institucional de esa misma universidad, entra a la misma
 *     pantalla, ve la lista en sólo lectura, NO ve el control, la pantalla le
 *     dice quién administra, y si llama al API por su cuenta recibe 403 y la
 *     base no cambia.
 *
 * La administradora es una persona de esta prueba (`administracion.ts`), no
 * María sentada en `platform_admin`: María es la contracara.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { valor } from "./oraculo";
import {
  sembrarAdministradora,
  sembrarPersona,
  retirarSembradas,
  type Administradora,
  type Sembrada,
} from "./administracion";

const UNACH = SEMILLA.maria.organizationId;
const NOMBRE_UNACH = "Universidad Adventista de Chile";
const MARCA = `adm-${Date.now().toString(36)}`;

let administradora: Administradora;
/** Sin membresía: es a quien se le agrega. */
let candidata: Sembrada;
/** Con membresía activa: es a quien se le revoca. */
let activa: Sembrada;
/** Con membresía revocada: es a quien se le reactiva. */
let revocada: Sembrada;

const estado = (membresia: string) =>
  valor(`select status from membership where id = '${membresia}'`);
const membresiasDe = (identidad: string) =>
  valor(
    `select count(*)::text from membership
      where vt_identity_id = '${identidad}' and organization_id = '${UNACH}'`,
  );
const cuantasEnLaUnach = () =>
  Number(valor(`select count(*)::text from membership where organization_id = '${UNACH}'`));

const titulo = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Administración de membresías" });
// El nombre accesible lo lleva la región desplazable que envuelve la tabla.
const tabla = (page: Page) =>
  page.getByRole("region", { name: "Membresías", exact: true }).getByRole("table");
const fila = (page: Page, nombre: string) => tabla(page).getByRole("row").filter({ hasText: nombre });

test.beforeAll(() => {
  administradora = sembrarAdministradora(`${MARCA} Administradora`, UNACH, "gestor_institucional");
  candidata = sembrarPersona(`${MARCA} Candidata`);
  activa = sembrarPersona(`${MARCA} Activa`, { organizationId: UNACH, role: "gestor_institucional" });
  revocada = sembrarPersona(`${MARCA} Revocada`, {
    organizationId: UNACH,
    role: "gestor_institucional",
    status: "revoked",
  });
});

test.afterAll(() => {
  retirarSembradas(administradora, candidata, activa, revocada);
});

test.describe.serial("/admin/memberships · la administración de la plataforma, con membresía en la organización", () => {
  test("ve la tabla con sus columnas, los dos estados, la fecha y la columna de acciones", async ({
    page,
    context,
  }) => {
    await entrarComo(context, administradora.sesion);
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(titulo(page)).toBeVisible();

    await expect(tabla(page).getByRole("columnheader")).toHaveText([
      "Nombre",
      "Rol",
      "Estado",
      "Desde",
      "Acciones",
    ]);
    // Tantas filas como membresías tiene la UnACh en la base, ni una menos.
    await expect(tabla(page).locator("tbody tr")).toHaveCount(cuantasEnLaUnach());

    await expect(fila(page, activa.nombre)).toContainText("Activa");
    await expect(fila(page, revocada.nombre)).toContainText("Revocada");
    expect(await fila(page, activa.nombre).innerText()).toMatch(/\d{2}[-/]\d{2}[-/]\d{4}/);

    // La fila propia no ofrece revocarse: el API lo rechazaría con 409.
    await expect(fila(page, administradora.nombre)).toContainText("Tu membresía en este contexto");
    await expect(
      page.getByRole("button", { name: `Revocar membresía de ${administradora.nombre}` }),
    ).toHaveCount(0);

    // Y la pantalla dice en calidad de qué administra.
    await expect(page.locator("main")).toContainText(/revoca o reactiva membresías de/);
  });

  test("agrega una membresía: busca a la persona, confirma, y la base la tiene activa", async ({
    page,
    context,
  }) => {
    expect(membresiasDe(candidata.identidad), "la candidata ya tenía membresía").toBe("0");
    await entrarComo(context, administradora.sesion);
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "Agregar membresía" }).click();
    const dialogo = page.locator('dialog[aria-labelledby="add-membership-title"]');
    await expect(dialogo.getByRole("heading", { name: "Agregar membresía" })).toBeVisible();

    await dialogo.getByLabel("Buscar persona").fill(`${MARCA} Cand`);
    await dialogo.getByRole("option").filter({ hasText: candidata.nombre }).getByRole("button").click();
    await expect(dialogo.getByText(candidata.nombre).last()).toBeVisible();
    // #333: en una universidad el único rol que se da es el suyo.
    await expect(dialogo.getByLabel("Rol")).toHaveValue("gestor_institucional");
    await dialogo.getByRole("button", { name: "Crear membresía" }).click();

    await expect(page.getByTestId("avisos-membresias")).toContainText("Membresía creada correctamente");
    await expect(fila(page, candidata.nombre)).toContainText("Activa");

    expect(
      valor(
        `select role || '|' || status from membership
          where vt_identity_id = '${candidata.identidad}' and organization_id = '${UNACH}'`,
      ),
      "la pantalla dijo «creada» y la base no la tiene",
    ).toBe("gestor_institucional|active");
  });

  test("revoca tras confirmar, el diálogo dice quién puede reactivar, y la base la tiene revocada", async ({
    page,
    context,
  }) => {
    await entrarComo(context, administradora.sesion);
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });

    await page.getByRole("button", { name: `Revocar membresía de ${activa.nombre}` }).click();
    const dialogo = page.locator("dialog[open]");
    await expect(
      dialogo.getByRole("heading", { name: `¿Revocar la membresía de ${activa.nombre}?` }),
    ).toBeVisible();
    // Nada cambió por abrir la confirmación.
    expect(estado(activa.membresia)).toBe("active");

    // Quién puede reactivar: la administración de la plataforma, no un rol de
    // la organización. Y la frase tiene que estar entera: con la lista de roles
    // que administran vacía (L-196) decía «con rol de  en …».
    await expect(dialogo).toContainText(/administración de la plataforma/i);
    await expect(dialogo).not.toContainText(/con rol de\s+en /);
    await expect(dialogo).not.toContainText(/gestor (institucional|regional)/i);

    await dialogo.getByRole("button", { name: "Revocar membresía" }).click();
    await expect(page.getByTestId("avisos-membresias")).toContainText(
      `Membresía de ${activa.nombre} revocada correctamente`,
    );
    await expect(fila(page, activa.nombre)).toContainText("Revocada");
    expect(estado(activa.membresia), "la pantalla dijo «revocada» y la base no").toBe("revoked");
  });

  test("reactiva una revocada, y la base la tiene activa", async ({ page, context }) => {
    expect(estado(revocada.membresia)).toBe("revoked");
    await entrarComo(context, administradora.sesion);
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });

    await page.getByRole("button", { name: `Reactivar membresía de ${revocada.nombre}` }).click();
    await expect(page.getByTestId("avisos-membresias")).toContainText(
      `Membresía de ${revocada.nombre} reactivada correctamente`,
    );
    await expect(fila(page, revocada.nombre)).toContainText("Activa");
    expect(estado(revocada.membresia), "la pantalla dijo «reactivada» y la base no").toBe("active");
  });

  test("por teclado: se llega a «Agregar membresía», Enter abre y Escape devuelve el foco", async ({
    page,
    context,
  }) => {
    await entrarComo(context, administradora.sesion);
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(titulo(page)).toBeVisible();

    const agregar = page.getByRole("button", { name: "Agregar membresía" });
    // Tabulando desde el principio del documento, sin ratón.
    let llego = false;
    for (let i = 0; i < 80 && !llego; i++) {
      await page.keyboard.press("Tab");
      llego = await agregar.evaluate((el) => el === document.activeElement);
    }
    expect(llego, "tabulando no se llega al botón «Agregar membresía»").toBe(true);

    await page.keyboard.press("Enter");
    const dialogo = page.locator('dialog[aria-labelledby="add-membership-title"]');
    await expect(dialogo).toBeVisible();
    expect(
      await page.evaluate(() => Boolean(document.activeElement?.closest("dialog"))),
      "al abrir, el foco no entró al diálogo",
    ).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    await expect(agregar).toBeFocused();
  });

  test("a 390 px la tabla y el botón siguen a la vista, y nada desborda", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await entrarComo(context, administradora.sesion);
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });

    await expect(tabla(page)).toBeVisible();
    const agregar = page.getByRole("button", { name: "Agregar membresía" });
    await expect(agregar).toBeVisible();
    // Objetivo táctil de 44 px bajo 768 (CLAUDE.md, «Accesibilidad»).
    expect((await agregar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      "la página desborda en horizontal a 390 px",
    ).toBeLessThanOrEqual(0);
  });

  test("si la lista no se puede leer, lo dice y ofrece reintentar; no pinta «no hay membresías»", async ({
    page,
    context,
  }) => {
    await entrarComo(context, administradora.sesion);
    // Sólo la lectura de la lista falla; la sesión y lo demás son los de verdad.
    await page.route("**/api/v1/admin/memberships", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ error: { code: "VT_INTERNAL_ERROR", message: "Error interno del servidor." } }),
          })
        : route.continue(),
    );
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });

    await expect(page.locator("main")).toContainText("No se pudieron cargar las membresías de");
    await expect(page.getByRole("button", { name: /Reintentar/ })).toBeVisible();
    await expect(page.getByText("No hay membresías en esta organización")).toHaveCount(0);
    // Qué pasó y qué hacer, nunca el texto crudo del servidor.
    await expect(page.locator("main")).not.toContainText("VT_INTERNAL_ERROR");
  });

  test("sin contexto no administra nada: la pantalla pide elegir uno y el API responde 403", async ({
    page,
    context,
  }) => {
    // Opción A del dueño (08-10): la plataforma administra sólo donde tiene una
    // membresía que es su contexto. La misma administradora, sin contexto.
    await entrarComo(context, administradora.sesion, { conContexto: false });
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });

    await expect(page.locator("main")).toContainText(/Elige un contexto/);
    await expect(page.getByRole("button", { name: "Agregar membresía" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Revocar membresía de/ })).toHaveCount(0);

    const antes = cuantasEnLaUnach();
    const alta = await page.request.post("/api/v1/admin/memberships", {
      data: { vtIdentityId: candidata.identidad, role: "gestor_institucional" },
    });
    expect(alta.status(), await alta.text()).toBe(403);
    expect((await alta.json())?.error?.code).toBe("VT_CONTEXT_INVALID");
    expect(cuantasEnLaUnach()).toBe(antes);
  });
});

test.describe("/admin/memberships · la gestora de la misma organización: sólo lectura", () => {
  test("María ve la misma lista, sin columna de acciones ni un solo control, y la pantalla dice quién administra", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(titulo(page)).toBeVisible();

    // La lista está, entera: sólo lectura no es «vacío».
    await expect(tabla(page).getByRole("columnheader")).toHaveText(["Nombre", "Rol", "Estado", "Desde"]);
    await expect(tabla(page).locator("tbody tr")).toHaveCount(cuantasEnLaUnach());
    await expect(fila(page, administradora.nombre)).toBeVisible();

    // Ningún control de administración, ni visible ni escondido.
    await expect(page.getByRole("button", { name: "Agregar membresía" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Revocar/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Reactivar/ })).toHaveCount(0);
    await expect(tabla(page).getByRole("button")).toHaveCount(0);

    // Quién administra, y qué hacer.
    const main = page.locator("main");
    await expect(main).toContainText(`Las membresías de ${NOMBRE_UNACH}`);
    await expect(main).toContainText("las administra la plataforma");
    await expect(main).toContainText("pídeselo a la administración de VinculaTerritorio");
    await expect(main).toContainText("sólo lectura");
  });

  test("y el servidor está de acuerdo: agregar, revocar y reactivar le responden 403 y la base no cambia", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(titulo(page)).toBeVisible();

    // Una fila propia de este caso, para no depender del orden de los otros.
    const victima = sembrarPersona(`${MARCA} Intocable`, {
      organizationId: UNACH,
      role: "gestor_institucional",
    });
    const dormida = sembrarPersona(`${MARCA} Dormida`, {
      organizationId: UNACH,
      role: "gestor_institucional",
      status: "revoked",
    });
    const nadie = sembrarPersona(`${MARCA} Nadie`);
    try {
      const antes = cuantasEnLaUnach();

      const alta = await page.request.post("/api/v1/admin/memberships", {
        data: { vtIdentityId: nadie.identidad, role: "gestor_institucional" },
      });
      expect(alta.status(), `agregar: ${await alta.text()}`).toBe(403);
      expect((await alta.json())?.error?.code).toBe("VT_AUTH_FORBIDDEN");

      const revocar = await page.request.post(
        `/api/v1/admin/memberships/${victima.membresia}/actions/revoke`,
      );
      expect(revocar.status(), `revocar: ${await revocar.text()}`).toBe(403);

      const reactivar = await page.request.post(
        `/api/v1/admin/memberships/${dormida.membresia}/actions/reactivate`,
      );
      expect(reactivar.status(), `reactivar: ${await reactivar.text()}`).toBe(403);

      expect(cuantasEnLaUnach(), "el API dijo 403 y aun así hay una membresía más").toBe(antes);
      expect(estado(victima.membresia)).toBe("active");
      expect(estado(dormida.membresia)).toBe("revoked");

      // Leer sí puede: la lista en sólo lectura no es un 403 disfrazado.
      const lista = await page.request.get("/api/v1/admin/memberships");
      expect(lista.status()).toBe(200);
    } finally {
      retirarSembradas(victima, dormida, nadie);
    }
  });

  test("la gestora regional de la Secretaría Técnica tampoco administra las de la suya", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "mariaRegional");
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(titulo(page)).toBeVisible();

    await expect(tabla(page).getByRole("columnheader")).toHaveText(["Nombre", "Rol", "Estado", "Desde"]);
    await expect(page.getByRole("button", { name: "Agregar membresía" })).toHaveCount(0);
    await expect(tabla(page).getByRole("button")).toHaveCount(0);
    await expect(page.locator("main")).toContainText("las administra la plataforma");
  });
});

test.describe("/admin/memberships · quien no puede ni verlas", () => {
  test("sin sesión, la pantalla manda a entrar", async ({ page }) => {
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    expect(new URL(page.url()).pathname).toBe("/login");
  });

  test("Rodrigo, representante empresarial: «Acceso denegado», con quién las ve y quién las administra", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { level: 1, name: "Acceso denegado" })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Agregar membresía" })).toHaveCount(0);

    const main = page.locator("main");
    // Ver es de las gestoras; administrar, sólo de la plataforma. Las dos cosas
    // dichas por separado: juntas («ver o administrar es de gestor…») decían que
    // un gestor administra.
    await expect(main).toContainText(/Ver las membresías es de Gestor institucional o Gestor regional/i);
    await expect(main).toContainText(/administrarlas, sólo de la administración de la plataforma/i);
    await expect(main).not.toContainText(/ver o administrar membresías es de/i);
    // El identificador del catálogo no se enseña a una persona.
    await expect(main).not.toContainText(/representante_empresarial|gestor_institucional/);
  });
});
