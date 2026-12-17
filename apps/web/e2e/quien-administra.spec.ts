/**
 * Quién administra una organización, pantalla por pantalla y por los dos lados
 * — #342 (decisión del dueño L-196, y opción A del 08-10-2026) y #346.
 *
 * La regla: ningún rol de organización da, cambia, revoca ni reactiva
 * membresías, ni invita, ni edita la ficha de su organización. Sólo la
 * administración de la plataforma, y sólo en una organización donde tiene una
 * membresía que es su contexto. Las gestoras siguen VIENDO quiénes integran su
 * organización. Mantener el catálogo de financiamiento exige `gestor_regional`
 * en una organización `operador`. Y nadie puede darse la administración de la
 * plataforma: la ruta y el botón de reclamarla se retiraron (#346).
 *
 * Qué se recorre aquí, cada cosa con su contracara:
 *
 *   /memberships            otorgar · cambiar de rol · revocar · reactivar ·
 *                           invitar · retirar la invitación
 *   /organizations/:id      editar la ficha de la organización
 *   /funding                mantener el catálogo
 *   todas                   con `platform_admin` vacía, ninguna ofrece el puesto
 *
 * Sustituir está en `m01-sustitucion.spec.ts`, y agregar, revocar y reactivar
 * desde la otra pantalla, en `admin-memberships.spec.ts`.
 *
 * El lado que ejecuta va contra la base como oráculo: lo que la pantalla dice
 * que pasó tiene que ser lo que quedó guardado. El lado que no puede mide tres
 * cosas: que la lista o la ficha SIGUE a la vista, que el control no está, y
 * que el servidor responde 403 a quien lo intenta sin la pantalla —esconder un
 * botón no es el control—.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA, type Forastera } from "./sesion";
import { consultar, valor, lit } from "./oraculo";
import {
  sembrarAdministradora,
  sembrarConRolAnteriorALaRegla,
  sembrarPersona,
  retirarSembradas,
  type Administradora,
  type Sembrada,
} from "./administracion";

const UNACH = SEMILLA.maria.organizationId;
const NOMBRE_UNACH = "Universidad Adventista de Chile";
const UBB = SEMILLA.carla.organizationId;
const MARCA = `qa342-${Date.now().toString(36)}`;

const estado = (membresia: string) => valor(`select status from membership where id = '${membresia}'`);
const rolDe = (membresia: string) => valor(`select role from membership where id = '${membresia}'`);
const adminsDePlataforma = () => valor("select count(*)::text from platform_admin");
const avisos = (page: Page) => page.getByTestId("avisos-membresias");
const fila = (page: Page, nombre: string) => page.getByRole("row").filter({ hasText: nombre });

/* ══════════════════════════════════════════════════════════════════ #346 ══ */

test.describe("#346 · con `platform_admin` vacía, ninguna pantalla ofrece el puesto", () => {
  /** Las pantallas donde una persona busca «cómo administro esto». */
  const PANTALLAS = [
    "/mi-trabajo",
    "/cuenta",
    "/memberships",
    "/admin/memberships",
    "/admin",
    "/admin/seguridad",
    "/admin/users",
    "/admin/organizations",
    `/organizations/${UNACH}`,
  ];

  for (const persona of ["maria", "mariaRegional", "rodrigo"] as const) {
    test(`${persona}: ni un botón, ni un enlace, ni un texto que ofrezca administrar la plataforma`, async ({
      page,
      context,
    }) => {
      // La precondición ES el caso: si otro spec dejó a alguien sentado, esto
      // no mide «vacía» y tiene que decirlo, no pasar.
      expect(adminsDePlataforma(), "platform_admin no está vacía al empezar").toBe("0");

      await entrarComo(context, persona);
      // Ocho pantallas en una sola prueba: el reloj va con la lista.
      test.setTimeout(PANTALLAS.length * 15_000 + 30_000);
      for (const ruta of PANTALLAS) {
        await page.goto(ruta, { waitUntil: "networkidle" });
        // Que la pantalla se pintó: sin esto, las ausencias de abajo también se
        // cumplirían en una página en blanco.
        await expect(page.locator("main"), `${ruta} no pintó nada`).not.toBeEmpty();
        await expect(page.getByRole("button", { name: /reclam/i }), `${ruta} ofrece reclamar`).toHaveCount(0);
        await expect(page.getByRole("link", { name: /reclam/i }), `${ruta} enlaza a reclamar`).toHaveCount(0);
        await expect(
          page.getByText(/nadie administra la plataforma|reclamar la administraci[oó]n|qu[eé]date (con )?el puesto/i),
          `${ruta} dice que el puesto está libre`,
        ).toHaveCount(0);
      }

      // El menú no abre plataforma a quien no la tiene.
      const menu = page.getByRole("navigation", { name: "Principal", exact: true });
      await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
      await expect(menu.getByRole("link", { name: "Mi trabajo" })).toBeVisible();
      await expect(menu.getByRole("link", { name: "Plataforma" })).toHaveCount(0);
      await expect(menu.getByRole("link", { name: "Personas" })).toHaveCount(0);

      // Y el servidor: ni dice si está libre, ni lo entrega.
      expect((await page.request.get("/api/v1/admin/platform")).status()).toBe(404);
      expect((await page.request.post("/api/v1/admin/platform/actions/claim")).status()).toBe(404);
      expect((await (await page.request.get("/api/v1/session")).json())?.platformAdmin).toBe(false);
      expect(adminsDePlataforma(), "alguien se quedó el puesto").toBe("0");
    });
  }
});

/* ═══════════════════════════════════════════════════════ /memberships ══ */

test.describe("#342 · /memberships", () => {
  let administradora: Administradora;
  /** Sin membresía: a quien se le otorga. */
  let nueva: Sembrada;
  /** Con un rol anterior a la regla de #333: a quien se le cambia. */
  let fueraDeRegla: Sembrada;
  /** Activa: a quien se le revoca y luego se le reactiva. */
  let activa: Sembrada;
  /** Una invitación que ya estaba, para que la gestora tenga algo que ver. */
  let invitacionPrevia = "";
  const CORREO_PREVIO = `${MARCA}-previa@ejemplo.cl`;
  const CORREO_NUEVO = `${MARCA}-nueva@ejemplo.cl`;

  const invitacionesVivas = (correo: string) =>
    valor(
      `select count(*)::text from membership_pendiente
        where organization_id = '${UNACH}' and lower(email) = ${lit(correo)} and concedida_a is null`,
    );

  test.beforeAll(() => {
    administradora = sembrarAdministradora(`${MARCA} Administradora`, UNACH, "gestor_institucional");
    nueva = sembrarPersona(`${MARCA} Nueva`);
    fueraDeRegla = sembrarConRolAnteriorALaRegla(`${MARCA} Fuera de regla`, UNACH, "representante_empresarial");
    activa = sembrarPersona(`${MARCA} Activa`, { organizationId: UNACH, role: "gestor_institucional" });
    invitacionPrevia = valor(
      `with nueva as (
         insert into membership_pendiente (organization_id, email, role, invitada_por)
         values ('${UNACH}', ${lit(CORREO_PREVIO)}, 'gestor_institucional', '${administradora.identidad}')
         returning id
       ) select id from nueva`,
    );
  });

  test.afterAll(() => {
    consultar(`delete from membership_pendiente where email like ${lit(MARCA + "%")}`);
    retirarSembradas(administradora, nueva, fueraDeRegla, activa);
  });

  test.describe.serial("la administración de la plataforma, con membresía en la organización", () => {
    test("la pantalla dice en calidad de qué administra, y ofrece los controles", async ({ page, context }) => {
      await entrarComo(context, administradora.sesion);
      await page.goto("/memberships", { waitUntil: "networkidle" });

      await expect(page.locator("main")).toContainText(
        "Administras las membresías como administración de la plataforma",
      );
      await expect(page.getByRole("button", { name: "Abrir diálogo para otorgar membresía" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "Acciones" })).toBeVisible();
      // Su propia fila: ni revocarse ni cambiarse el rol.
      await expect(fila(page, administradora.nombre)).toContainText("Tu membresía en este contexto");
      await expect(
        page.getByRole("button", { name: `Revocar membresía de ${administradora.nombre}` }),
      ).toHaveCount(0);
    });

    test("otorga una membresía, y la base la tiene activa con el rol del tipo de la organización", async ({
      page,
      context,
    }) => {
      await entrarComo(context, administradora.sesion);
      await page.goto("/memberships", { waitUntil: "networkidle" });

      await page.getByRole("button", { name: "Abrir diálogo para otorgar membresía" }).click();
      const dialogo = page.locator('dialog[aria-labelledby="grant-membership-title"]');
      await expect(dialogo).toBeVisible();
      await dialogo.getByLabel("Buscar persona por nombre").fill(`${MARCA} Nue`);
      await dialogo.getByRole("button", { name: "Buscar", exact: true }).click();
      await dialogo.getByRole("option", { name: nueva.nombre }).click();
      await dialogo
        .getByRole("button", { name: `Otorgar rol de Gestor institucional a ${nueva.nombre}` })
        .click();

      await expect(avisos(page)).toContainText(`otorgada a ${nueva.nombre}`);
      // Guardar no es publicar, dicho en texto.
      await expect(avisos(page)).toContainText("no se publican datos");
      await expect(fila(page, nueva.nombre)).toContainText("Activa");
      expect(
        valor(
          `select role || '|' || status from membership
            where vt_identity_id = '${nueva.identidad}' and organization_id = '${UNACH}'`,
        ),
        "la pantalla dijo «otorgada» y la base no la tiene",
      ).toBe("gestor_institucional|active");
    });

    test("cambia el rol de una membresía anterior a la regla y la pone en regla", async ({ page, context }) => {
      expect(rolDe(fueraDeRegla.membresia)).toBe("representante_empresarial");
      await entrarComo(context, administradora.sesion);
      await page.goto("/memberships", { waitUntil: "networkidle" });

      const selector = page.getByLabel(`Cambiar rol de ${fueraDeRegla.nombre}`);
      // El rol que ya tiene se muestra, dicho con palabras, y no como si encajara.
      await expect(selector.locator("option:checked")).toContainText(
        "no corresponde a este tipo de organización",
      );
      await selector.selectOption("gestor_institucional");

      await expect(avisos(page)).toContainText("Rol actualizado");
      await expect(page.getByLabel(`Cambiar rol de ${fueraDeRegla.nombre}`)).toHaveValue("gestor_institucional");
      expect(rolDe(fueraDeRegla.membresia), "la pantalla dijo «actualizado» y la base no").toBe(
        "gestor_institucional",
      );
    });

    test("revoca tras confirmar, y la base la tiene revocada", async ({ page, context }) => {
      await entrarComo(context, administradora.sesion);
      await page.goto("/memberships", { waitUntil: "networkidle" });

      await page.getByRole("button", { name: `Revocar membresía de ${activa.nombre}` }).click();
      const dialogo = page.locator("dialog[open]");
      await expect(
        dialogo.getByRole("heading", { name: `¿Revocar la membresía de ${activa.nombre}?` }),
      ).toBeVisible();
      expect(estado(activa.membresia), "revocó sin confirmar").toBe("active");
      // Quién puede reactivar: la plataforma, no un rol de la organización.
      await expect(dialogo).toContainText(/administración de la plataforma/i);
      await expect(dialogo).not.toContainText(/gestor (institucional|regional)/i);

      await dialogo.getByRole("button", { name: "Revocar membresía" }).click();
      await expect(avisos(page)).toContainText(`Membresía de ${activa.nombre} revocada`);
      await expect(fila(page, activa.nombre)).toContainText("Revocada");
      expect(estado(activa.membresia), "la pantalla dijo «revocada» y la base no").toBe("revoked");
    });

    test("reactiva la revocada, y la base la tiene activa", async ({ page, context }) => {
      expect(estado(activa.membresia)).toBe("revoked");
      await entrarComo(context, administradora.sesion);
      await page.goto("/memberships", { waitUntil: "networkidle" });

      await page.getByRole("button", { name: `Reactivar membresía de ${activa.nombre}` }).click();
      await expect(avisos(page)).toContainText(`Membresía de ${activa.nombre} reactivada`);
      await expect(fila(page, activa.nombre)).toContainText("Activa");
      expect(estado(activa.membresia), "la pantalla dijo «reactivada» y la base no").toBe("active");
    });

    test("invita por correo: la pantalla dice que nadie avisa, y la invitación queda en la base a su nombre", async ({
      page,
      context,
    }) => {
      expect(invitacionesVivas(CORREO_NUEVO)).toBe("0");
      await entrarComo(context, administradora.sesion);
      await page.goto("/memberships", { waitUntil: "networkidle" });

      const main = page.locator("main");
      await expect(main).toContainText("El sistema no envía ningún correo");
      await page.getByLabel("Correo de la persona").fill(CORREO_NUEVO);
      await page.getByRole("button", { name: "Invitar", exact: true }).click();

      await expect(avisos(page)).toContainText("Invitación creada");
      await expect(main.getByRole("listitem").filter({ hasText: CORREO_NUEVO })).toBeVisible();
      expect(
        valor(
          `select role || '|' || invitada_por::text from membership_pendiente
            where organization_id = '${UNACH}' and lower(email) = ${lit(CORREO_NUEVO)} and concedida_a is null`,
        ),
        "la pantalla dijo «creada» y la base no la tiene",
      ).toBe(`gestor_institucional|${administradora.identidad}`);
    });

    test("retira la invitación, y ese correo ya no da acceso", async ({ page, context }) => {
      expect(invitacionesVivas(CORREO_NUEVO)).toBe("1");
      await entrarComo(context, administradora.sesion);
      await page.goto("/memberships", { waitUntil: "networkidle" });

      await page.getByRole("button", { name: `Retirar la invitación de ${CORREO_NUEVO}` }).click();
      await expect(avisos(page)).toContainText("Invitación retirada");
      await expect(page.locator("main").getByRole("listitem").filter({ hasText: CORREO_NUEVO })).toHaveCount(0);
      expect(invitacionesVivas(CORREO_NUEVO), "la pantalla dijo «retirada» y sigue viva").toBe("0");
      // La otra, que no se tocó, sigue.
      expect(invitacionesVivas(CORREO_PREVIO)).toBe("1");
    });
  });

  test.describe("la gestora de la misma organización: sólo lectura", () => {
    test("María ve la lista, sin un solo control, la pantalla dice quién administra, y no pide al API lo que no es suyo", async ({
      page,
      context,
    }) => {
      await entrarComo(context, "maria");
      // Todo lo que el API le niegue mientras la pantalla se pinta.
      const negadas: string[] = [];
      page.on("response", (r) => {
        const ruta = new URL(r.url()).pathname;
        if (ruta.startsWith("/api/v1/") && r.status() >= 400) negadas.push(`${r.status()} ${ruta}`);
      });
      await page.goto("/memberships", { waitUntil: "networkidle" });
      const main = page.locator("main");

      // Quién administra, y qué hacer.
      await expect(main).toContainText("Las membresías las administra la plataforma");
      await expect(main).toContainText("pídeselo a la administración de VinculaTerritorio");
      await expect(main).not.toContainText("Administras las membresías");

      // La lista está entera, con el rol escrito y no en un selector.
      const tabla = page.getByRole("table", { name: `Membresías de ${NOMBRE_UNACH}` });
      await expect(tabla.getByRole("columnheader")).toHaveText(["Persona", "Rol", "Estado"]);
      await expect(tabla.locator("tbody tr")).toHaveCount(
        Number(valor(`select count(*)::text from membership where organization_id = '${UNACH}'`)),
      );
      await expect(fila(page, administradora.nombre)).toContainText("Gestor institucional");
      await expect(tabla.getByRole("combobox")).toHaveCount(0);
      await expect(tabla.getByRole("button")).toHaveCount(0);

      // Ni otorgar, ni cambiar, ni revocar, ni reactivar, ni sustituir.
      await expect(page.getByRole("button", { name: "Abrir diálogo para otorgar membresía" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Otorgar/ })).toHaveCount(0);
      await expect(page.getByLabel(/^Cambiar rol de /)).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^(Revocar|Reactivar|Sustituir)/ })).toHaveCount(0);

      /*
       * Ni invitar ni retirar. Y las invitaciones pendientes y el historial de
       * sustituciones NO se le enseñan: el API los sirve sólo a quien administra
       * (`membership.manage`). Lo que no puede pasar es lo que pasaba: que la
       * pantalla los pidiera igual, recibiera 403 y lo pintara como un fallo
       * («No se pudieron consultar… que no se vean no significa que no haya»).
       */
      await expect(page.getByLabel("Correo de la persona")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Invitar", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Retirar la invitación/ })).toHaveCount(0);
      await expect(main).not.toContainText("Avísale tú");
      await expect(main).not.toContainText(CORREO_PREVIO);
      await expect(main).not.toContainText("No se pudieron consultar las invitaciones");
      await expect(main).not.toContainText("No se pudo consultar el historial de sustituciones");
      await expect(main.getByRole("heading", { name: "Invitaciones por correo" })).toHaveCount(0);
      await expect(main.getByRole("heading", { name: "Sustituciones" })).toHaveCount(0);
      expect(negadas, "la pantalla pidió al API algo que el API le niega").toEqual([]);

      // Lo que sí es suyo se sigue pudiendo leer: quién se llevó el catálogo.
      await expect(main.getByRole("heading", { name: "Descargas del catálogo" })).toBeVisible();

      // Y si lo pide sin la pantalla, el servidor se lo niega: no es que la
      // pantalla lo esconda.
      for (const ruta of ["/api/v1/admin/memberships/invitations", "/api/v1/admin/memberships/substitutions"]) {
        const r = await page.request.get(ruta);
        expect(r.status(), `${ruta} se sirvió a una gestora`).toBe(403);
      }
    });

    test("y el servidor está de acuerdo: otorgar, cambiar el rol, invitar y retirar le responden 403 y la base no cambia", async ({
      page,
      context,
    }) => {
      await entrarComo(context, "maria");
      await page.goto("/memberships", { waitUntil: "networkidle" });

      const nadie = sembrarPersona(`${MARCA} Nadie`);
      const correo = `${MARCA}-gestora@ejemplo.cl`;
      try {
        const rolAntes = rolDe(activa.membresia);

        const otorgar = await page.request.post("/api/v1/admin/memberships", {
          data: { vtIdentityId: nadie.identidad, role: "gestor_institucional" },
        });
        expect(otorgar.status(), `otorgar: ${await otorgar.text()}`).toBe(403);
        expect((await otorgar.json())?.error?.code).toBe("VT_AUTH_FORBIDDEN");

        const cambiar = await page.request.patch(`/api/v1/admin/memberships/${activa.membresia}/role`, {
          data: { role: "gestor_institucional" },
        });
        expect(cambiar.status(), `cambiar el rol: ${await cambiar.text()}`).toBe(403);

        const invitar = await page.request.post("/api/v1/admin/memberships/invitations", {
          data: { email: correo, role: "gestor_institucional" },
        });
        expect(invitar.status(), `invitar: ${await invitar.text()}`).toBe(403);

        const retirar = await page.request.delete(
          `/api/v1/admin/memberships/invitations/${invitacionPrevia}`,
        );
        expect(retirar.status(), `retirar: ${await retirar.text()}`).toBe(403);

        expect(
          valor(`select count(*)::text from membership where vt_identity_id = '${nadie.identidad}'`),
          "el API dijo 403 y la membresía quedó creada",
        ).toBe("0");
        expect(rolDe(activa.membresia)).toBe(rolAntes);
        expect(invitacionesVivas(correo), "el API dijo 403 y la invitación quedó creada").toBe("0");
        expect(invitacionesVivas(CORREO_PREVIO), "el API dijo 403 y la invitación se retiró").toBe("1");
      } finally {
        retirarSembradas(nadie);
      }
    });

    test("un fallo del API al administrar no manda a nadie a buscar un rol de gestor", async ({ page, context }) => {
      /*
       * El texto del 403 decía «elige uno donde tengas rol de gestor
       * institucional o gestor regional»: desde L-196 ningún rol de gestor
       * administra, así que era mandar a buscar un contexto que no existe. Se
       * provoca con la administradora y un 403 puesto en la red: es lo que ve
       * si pierde la capacidad con la pantalla abierta.
       */
      await entrarComo(context, administradora.sesion);
      await page.route("**/api/v1/admin/memberships/*/actions/reactivate", (route) =>
        route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "VT_AUTH_FORBIDDEN", message: "No autorizado." } }),
        }),
      );
      const dormida = sembrarPersona(`${MARCA} Dormida`, {
        organizationId: UNACH,
        role: "gestor_institucional",
        status: "revoked",
      });
      try {
        await page.goto("/memberships", { waitUntil: "networkidle" });
        await page.getByRole("button", { name: `Reactivar membresía de ${dormida.nombre}` }).click();
        const error = avisos(page).getByRole("alert");
        await expect(error).toContainText("administración de la plataforma");
        await expect(error).not.toContainText(/rol de gestor/i);
        await expect(error).not.toContainText("VT_AUTH_FORBIDDEN");
        expect(estado(dormida.membresia)).toBe("revoked");
      } finally {
        retirarSembradas(dormida);
      }
    });
  });
});

/* ═════════════════════════════════════════════ la ficha de la organización ══ */

test.describe("#342 · la ficha de la organización", () => {
  let administradora: Administradora;
  let descripcionOriginal: string;
  const DESCRIPCION = `${MARCA}: universidad privada con sede en Chillán.`;
  const descripcion = () =>
    valor(`select coalesce(description, '') from organization where id = '${UNACH}'`);

  test.beforeAll(() => {
    descripcionOriginal = descripcion();
    administradora = sembrarAdministradora(`${MARCA} Ficha`, UNACH, "gestor_institucional");
  });

  test.afterAll(() => {
    consultar(
      `update organization set description = ${descripcionOriginal === "" ? "null" : lit(descripcionOriginal)}
        where id = '${UNACH}'`,
    );
    retirarSembradas(administradora);
  });

  test("la gestora ve la ficha de su organización, NO el formulario, y la pantalla dice quién la mantiene", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto(`/organizations/${UNACH}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: NOMBRE_UNACH })).toBeVisible();

    await expect(page.getByRole("heading", { name: "Mantener esta ficha" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Guardar ficha" })).toHaveCount(0);
    await expect(page.getByLabel("Descripción")).toHaveCount(0);

    const main = page.locator("main");
    await expect(main).toContainText(/la mantiene la administración de (la plataforma|VinculaTerritorio)/i);
    await expect(main).toContainText(/pídeselo/i);

    // Y el servidor: guardar por su cuenta es 403 y la ficha no cambia.
    const antes = descripcion();
    const r = await page.request.patch("/api/v1/organizations/mine", {
      data: { abbreviation: null, email: null, website: null, description: `${MARCA} intento`, comunaCut: null },
    });
    expect(r.status(), await r.text()).toBe(403);
    expect(descripcion(), "el API dijo 403 y la ficha cambió").toBe(antes);
  });

  test("en la ficha de OTRA organización la gestora no ve ese aviso: no es la suya", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto(`/organizations/${UBB}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "Universidad del Biobío" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mantener esta ficha" })).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/la mantiene la administración de/i);
  });

  test("la administración de la plataforma, con membresía ahí, la edita: dice a quién queda visible y la base la guarda", async ({
    page,
    context,
  }) => {
    await entrarComo(context, administradora.sesion);
    await page.goto(`/organizations/${UNACH}`, { waitUntil: "networkidle" });

    const formulario = page.getByRole("form", { name: "Mantener esta ficha" });
    await expect(formulario).toBeVisible();
    // Guardar aquí SÍ publica, y se dice antes de guardar.
    await expect(formulario).toContainText("cualquier persona con acceso a VinculaTerritorio");
    // No le dice a la administradora que la organización «es suya y la mantiene ella».
    await expect(formulario).not.toContainText("Es tu organización y la mantienes tú");

    await formulario.getByLabel("Descripción").fill(DESCRIPCION);
    await formulario.getByRole("button", { name: "Guardar ficha" }).click();
    await expect(formulario.getByRole("status")).toContainText("Ficha guardada");
    expect(descripcion(), "la pantalla dijo «guardada» y la base no").toBe(DESCRIPCION);
  });

  test("y en una organización donde NO tiene membresía, la administración de la plataforma tampoco ve el formulario", async ({
    page,
    context,
  }) => {
    // Opción A (08-10): administra sólo donde tiene una membresía de contexto.
    await entrarComo(context, administradora.sesion);
    await page.goto(`/organizations/${UBB}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "Universidad del Biobío" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mantener esta ficha" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Guardar ficha" })).toHaveCount(0);
  });
});

/* ═════════════════════════════════════════ el catálogo de financiamiento ══ */

test.describe("#342 · mantener el catálogo de financiamiento", () => {
  let organismo = "";
  let regionalDelEstado: Sembrada;
  let sesionDelEstado: Forastera;
  const NOMBRE_ORGANISMO = `${MARCA} Organismo del Estado`;
  const fuentesDeLaPrueba = () =>
    valor(`select count(*)::text from funding_source where name like ${lit(MARCA + "%")}`);

  test.beforeAll(() => {
    // Un organismo del Estado lleva `gestor_regional` (0085) y NO es operador.
    organismo = valor(
      `with nueva as (
         insert into organization (legal_name, kind) values (${lit(NOMBRE_ORGANISMO)}, 'estado') returning id
       ) select id from nueva`,
    );
    regionalDelEstado = sembrarPersona(`${MARCA} Regional del Estado`, {
      organizationId: organismo,
      role: "gestor_regional",
    });
    sesionDelEstado = {
      identityId: regionalDelEstado.identidad,
      organizationId: organismo,
      role: "gestor_regional",
      nombre: regionalDelEstado.nombre,
    };
  });

  test.afterAll(() => {
    retirarSembradas(regionalDelEstado);
    // De mejor esfuerzo: si la organización ya tiene bitácora, se queda.
    consultar(`delete from organization where id = '${organismo}'`);
  });

  test("desde la Secretaría Técnica (operador) se ofrece «Mantener el catálogo»", async ({ page, context }) => {
    await entrarComo(context, "mariaRegional");
    await page.goto("/funding", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Financiamiento" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mantener el catálogo" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /Añadir fuente/i })).toBeVisible();
    // El alta de verdad, con su fila en la base, la recorre m13-financiamiento.
  });

  test("con gestor regional en una organización que NO es operador, no se ofrece, y el servidor responde 403", async ({
    page,
    context,
  }) => {
    await entrarComo(context, sesionDelEstado);
    await page.goto("/funding", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Financiamiento" })).toBeVisible();

    // Es gestora regional de verdad, y en ese contexto: la sesión lo dice.
    const sesion = (await (await page.request.get("/api/v1/session")).json()) as {
      activeContext?: { role?: string; organizationKind?: string };
    };
    expect(sesion.activeContext?.role).toBe("gestor_regional");
    expect(sesion.activeContext?.organizationKind).toBe("estado");

    await expect(page.getByRole("heading", { name: "Mantener el catálogo" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Añadir fuente/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Añadir convocatoria/i })).toHaveCount(0);
    // Quién sí, y qué hacer.
    await expect(page.getByText(/lo mantiene la Secretaría Técnica regional/i).first()).toBeVisible();
    await expect(page.locator("main")).toContainText(/pídesela/i);

    const r = await page.request.post("/api/v1/funding/sources", {
      data: {
        name: `${MARCA} Fuente que no debe existir`,
        kind: "regional",
        officialUrl: "https://www.goredenuble.cl/",
        verifiedOn: "2026-10-01",
      },
    });
    expect(r.status(), await r.text()).toBe(403);
    expect(fuentesDeLaPrueba(), "el API dijo 403 y la fuente quedó creada").toBe("0");
  });

  test("y una gestora institucional tampoco: el catálogo no es de las universidades", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/funding", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Financiamiento" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mantener el catálogo" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Añadir fuente/i })).toHaveCount(0);
  });
});
