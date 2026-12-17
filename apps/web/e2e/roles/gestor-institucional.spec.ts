/**
 * Matriz rol × flujo — GESTOR INSTITUCIONAL (María Fuentes, Universidad
 * Adventista de Chile). Issue #234: «matriz rol × flujo publicada».
 *
 * María es la persona del corpus con más forma: gestora institucional en la
 * UnACh, representante empresarial en la MISMA UnACh, gestora regional en la
 * Secretaría Técnica Ñuble y una membresía REVOCADA en Consultora Andes SpA
 * (`db/seed-dev.sql`). Eso la hace la única con la que se puede medir que
 * cambiar de contexto recalcula permisos y no los otorga.
 *
 * ─── QUÉ HABÍA AQUÍ ANTES, Y POR QUÉ SE REESCRIBIÓ ENTERO ──────────────────
 * Llegó con origin/main el 07-09-2026 y no corrió nunca (fuera de `testMatch`,
 * e invisible para una guardia que sólo miraba la raíz de `e2e/`). Si hubiera
 * corrido, no habría medido:
 *
 *   · entraba con `fixtures/mock-session.ts`, que sin la cabecera del secreto
 *     recibe 404/403 y cae a una cookie que el almacén rechaza por forma;
 *   · activaba contexto en `POST /contexts/:id/activate` —la ruta es
 *     `POST /contexts/actions/activate` con `membershipId` en el cuerpo— y leía
 *     `/auth/status`, que no existe; los dos fallos acababan en
 *     `console.log("⚠️ …")` y la prueba pasaba;
 *   · «Membresía revocada: 403 esperado» imprimía el estado y no afirmaba nada;
 *   · «Convertir a desafío» buscaba un botón «Convertir»; la conversión es un
 *     asistente de cuatro pasos (`ConvertStepper`, S-007) y el botón no existe:
 *     rama `else`, aviso, verde.
 *
 * Aquí cada flujo se afirma por la pantalla y se contrasta con PostgreSQL como
 * oráculo externo. Lo que crea lleva el prefijo `VTQA-234-GI` y se borra.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "../sesion";
import { consultar, valor, lit, plantarNecesidadAnteriorALaRegla } from "../oraculo";

const UNACH = SEMILLA.maria.organizationId;
const STN = SEMILLA.mariaRegional.organizationId;
const MARIA = SEMILLA.maria.identityId;
const FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const MIEL = "Trazabilidad de origen en miel";

/** Membresías del corpus (`db/seed-dev.sql`). */
const M_UNACH_GESTORA = "00000000-0000-4000-8000-000000000011";
const M_STN_REGIONAL = "00000000-0000-4000-8000-000000000012";
const M_ANDES_REVOCADA = "00000000-0000-4000-8000-000000000013";
const M_UNACH_INDUSTRIA = "00000000-0000-4000-8000-000000000016";

const PREFIJO = "VTQA-234-GI";

test.afterAll(() => {
  const mias = `select id from need where title like ${lit(`${PREFIJO} %`)}`;
  const susDesafios = `select id from challenge where need_id in (${mias})`;
  consultar(`delete from ai_interaction where subject_id in (${mias})`);
  consultar(`delete from ai_suggestion where need_id in (${mias})`);
  consultar(`delete from field_origin where subject_id in (${mias})`);
  consultar(`delete from field_origin where subject_id in (${susDesafios})`);
  consultar(`delete from audit_event where subject_id in (${susDesafios})`);
  consultar(`delete from audit_event where subject_id in (${mias})`);
  consultar(`delete from challenge where need_id in (${mias})`);
  consultar(`delete from need where title like ${lit(`${PREFIJO} %`)}`);
});

/**
 * Una necesidad propia de la UnACh para un caso. Se siembra por SQL y no por la
 * pantalla porque `need.create` es de la industria: una gestora institucional
 * estructura lo ingresado, no lo origina (el caso «no origina» lo afirma).
 */
function necesidadDeLaUnach(sufijo: string): { id: string; titulo: string; original: string } {
  const titulo = `${PREFIJO} ${sufijo} ${Date.now().toString(36)}`;
  const original = `Texto original de ${titulo}. Los productores pierden fruta en la cosecha.`;
  // #333 (0085): una necesidad NUEVA ya no entra en una universidad; se planta
  // como una anterior a la regla (ver `oraculo.ts`). Es justo el caso de este
  // rol: la gestora estructura las que su universidad ya tenía.
  const id = plantarNecesidadAnteriorALaRegla(
    `insert into need (organization_id, created_by, title, description, original_text, territory)
       values (${lit(UNACH)}, ${lit(MARIA)}, ${lit(titulo)}, ${lit(original)}, ${lit(original)}, 'San Carlos')`,
    UNACH,
  );
  expect(id, "la necesidad de prueba no se creó").toMatch(/^[0-9a-f-]{36}$/);
  return { id, titulo, original };
}

async function montada(page: Page): Promise<string> {
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
  return (await page.locator("main").innerText()).trim();
}

/** El contexto activo según el SERVIDOR, no según lo que pinta la barra. */
async function contextoDelServidor(page: Page) {
  const r = await page.request.get("/api/v1/session");
  expect(r.status()).toBe(200);
  return (await r.json()).activeContext as {
    membershipId: string;
    organizationId: string;
    role: string;
  } | null;
}

test.describe("Rol · gestor institucional (María, UnACh)", () => {
  test("entra y sus contextos son los vigentes: la revocada no se ofrece", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await montada(page);

    const activo = await contextoDelServidor(page);
    expect(activo).toMatchObject({
      membershipId: M_UNACH_GESTORA,
      organizationId: UNACH,
      role: "gestor_institucional",
    });

    const r = await page.request.get("/api/v1/contexts");
    expect(r.status()).toBe(200);
    const ids = ((await r.json()) as Array<{ membershipId: string }>).map((c) => c.membershipId);
    expect(ids).toEqual(
      expect.arrayContaining([M_UNACH_GESTORA, M_UNACH_INDUSTRIA, M_STN_REGIONAL]),
    );
    expect(ids, "le ofreció la membresía revocada de Consultora Andes").not.toContain(
      M_ANDES_REVOCADA,
    );

    // Y la pantalla de elegir contexto tampoco la pinta.
    await page.getByRole("button", { name: /^Contexto activo:/ }).click();
    const dialogo = page.getByRole("dialog", { name: "Cambiar contexto" });
    await expect(dialogo).toBeVisible();
    // Mientras llega la lista, el diálogo NO puede decirle que no tiene ninguna
    // (defecto medido aquí el 29-09-2026: lo decía durante más de cinco segundos).
    await expect(dialogo.getByText(/No tienes organizaciones asignadas/)).toHaveCount(0);
    await expect(
      dialogo.getByRole("button", {
        name: "Secretaría Técnica Ñuble, Gestor regional · Operador",
        exact: true,
      }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(dialogo.getByText(/No tienes organizaciones asignadas/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Consultora Andes/ })).toHaveCount(0);
  });

  test("una membresía revocada no se activa ni pidiéndola a mano, y la sesión no cambia", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    const r = await page.request.post("/api/v1/contexts/actions/activate", {
      data: { membershipId: M_ANDES_REVOCADA },
    });
    expect(r.status(), "activó una membresía revocada").toBe(403);
    expect((await r.json())?.error?.code).toBe("VT_CONTEXT_INVALID");

    const activo = await contextoDelServidor(page);
    expect(activo?.membershipId, "el intento fallido le movió el contexto").toBe(M_UNACH_GESTORA);
  });

  test("la lista es la de la UnACh: la frambuesa sí, la miel no", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });
    const lista = await montada(page);
    expect(lista).toContain(FRAMBUESA);
    expect(lista, "vio la necesidad de Agrícola Las Vegas").not.toContain(MIEL);

    const r = await page.request.get("/api/v1/needs?limit=100");
    expect(r.status()).toBe(200);
    const ids = ((await r.json()) as Array<{ id: string }>).map((n) => n.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(
      valor(
        `select count(*) from need
          where id in (${ids.map(lit).join(",")}) and organization_id <> ${lit(UNACH)}`,
      ),
      "el listado le sirvió necesidades de otra organización",
    ).toBe("0");
  });

  test("cambiar de contexto por la barra recalcula lo que ve y con qué rol", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });
    expect(await montada(page)).toContain(FRAMBUESA);

    const cambiosAntes = Number(
      valor(
        `select count(*) from audit_event
          where event_type = 'ContextSwitched' and actor_identity = ${lit(MARIA)}`,
      ),
    );

    // #321: la pantalla tiene que VOLVER A PREGUNTAR. Se escucha desde antes
    // de pulsar: la activación y, DESPUÉS de su respuesta, un listado nuevo.
    const activacion = page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/contexts/actions/activate") && r.request().method() === "POST",
    );
    let activado = false;
    void activacion.then(() => {
      activado = true;
    });
    const listadoNuevo = page
      .waitForRequest(
        (r) => activado && r.method() === "GET" && new URL(r.url()).pathname === "/api/v1/needs",
        { timeout: 15_000 },
      )
      .catch(() => null);
    const recargas: string[] = [];
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame()) recargas.push(f.url());
    });

    await page.getByRole("button", { name: /^Contexto activo:/ }).click();
    await page
      .getByRole("button", {
        name: "Secretaría Técnica Ñuble, Gestor regional · Operador",
        exact: true,
      })
      .click();
    expect((await activacion).status(), "activar el contexto no respondió bien").toBeLessThan(300);
    expect(
      await listadoNuevo,
      "tras activar el contexto no salió ningún GET /api/v1/needs: la lista no se revalidó",
    ).not.toBeNull();
    expect(recargas, "la página se recargó entera: la revalidación es sin recargar").toEqual([]);
    await expect(
      page.getByRole("button", { name: /^Contexto activo: Secretaría Técnica Ñuble/ }),
    ).toBeVisible();

    // La lista se revalida contra el servidor: la frambuesa se va sin recargar.
    await expect(page.getByText(FRAMBUESA)).toHaveCount(0);

    // #321 · el foco. Elegido el contexto CON RATÓN, vuelve al chip de la
    // barra, que es quien abrió el selector y no se remonta. En Chrome caía a
    // <body> (medido el 05-10-2026): jsdom no lo veía porque no hace inerte lo
    // que queda detrás de un modal.
    const chipDeContexto = page.getByRole("button", { name: /^Contexto activo:/ });
    await expect(page.locator("dialog")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.activeElement?.tagName),
      "tras elegir contexto el foco cayó a <body>",
    ).not.toBe("BODY");
    await expect(chipDeContexto).toBeFocused();

    const activo = await contextoDelServidor(page);
    expect(activo).toMatchObject({
      membershipId: M_STN_REGIONAL,
      organizationId: STN,
      role: "gestor_regional",
    });
    // Y el servidor dejó constancia del cambio.
    expect(
      Number(
        valor(
          `select count(*) from audit_event
            where event_type = 'ContextSwitched' and actor_identity = ${lit(MARIA)}`,
        ),
      ),
      "cambiar de contexto no dejó evento de auditoría",
    ).toBeGreaterThan(cambiosAntes);

    // #321 · y CON TECLADO, que es donde perder el foco deja a alguien sin
    // sitio: Intro sobre el chip abre el selector, se llega a la opción
    // tabulando y se elige con Intro. Sin `click()` ni `focus()` de por medio.
    await expect(chipDeContexto).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("dialog")).toBeVisible();
    const deVuelta = page.getByRole("button", {
      name: "Universidad Adventista de Chile, Gestor institucional · Universidad",
      exact: true,
    });
    await expect(deVuelta).toBeVisible();
    for (let i = 0; i < 12; i++) {
      if (await deVuelta.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await expect(deVuelta, "no se llega a la opción tabulando dentro del selector").toBeFocused();
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("button", { name: /^Contexto activo: Universidad Adventista de Chile/ }),
    ).toBeVisible();
    await expect(page.locator("dialog")).toHaveCount(0);
    // De vuelta en la universidad la lista se pide otra vez: la frambuesa vuelve.
    await expect(page.getByText(FRAMBUESA).first()).toBeVisible();
    expect(
      await page.evaluate(() => document.activeElement?.tagName),
      "tras elegir contexto con teclado el foco cayó a <body>",
    ).not.toBe("BODY");
    await expect(chipDeContexto).toBeFocused();
  });

  test("no origina necesidades: la pantalla no ofrece formulario y el API dice 403", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs/new", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Registrar necesidad" })).toBeVisible();
    await expect(page.getByText(/Las necesidades territoriales las registra/)).toBeVisible();
    await expect(page.getByLabel("Título"), "le ofreció el formulario").toHaveCount(0);

    const titulo = `${PREFIJO} no-debe-existir ${Date.now().toString(36)}`;
    const r = await page.request.post("/api/v1/needs", {
      data: { title: titulo, description: "Intento de ingreso por una gestora." },
    });
    expect(r.status()).toBe(403);
    expect((await r.json())?.error?.code).toBe("VT_AUTH_FORBIDDEN");
    expect(valor(`select count(*) from need where title = ${lit(titulo)}`)).toBe("0");
  });

  test("estructura con IA y aplica SU versión: se guarda lo editado y queda dicho", async ({
    page,
    context,
  }) => {
    const necesidad = necesidadDeLaUnach("ia");
    await entrarComo(context, "maria");
    await page.goto(`/needs/${necesidad.id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: necesidad.titulo })).toBeVisible();

    await page.getByRole("button", { name: "Pedir revisión al asistente" }).click();
    const aplicar = page.getByRole("button", { name: "Aplicar", exact: true });
    await expect(aplicar).toBeVisible({ timeout: 20_000 });

    // Nada entra sin acción de la persona: con la sugerencia en pantalla, la
    // necesidad sigue igual en la base.
    expect(valor(`select description from need where id = ${lit(necesidad.id)}`)).toBe(
      necesidad.original,
    );

    // El cuadro de edición sólo aparece cuando ella lo pide.
    await expect(page.locator('textarea[id^="edit-"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Editar antes de aplicar" }).click();
    const editor = page.getByRole("textbox", { name: "Tu edición de la propuesta" });
    const propuesto = await editor.inputValue();
    expect(propuesto.length, "no llegó ninguna sugerencia").toBeGreaterThan(0);
    const editado = `${propuesto} Ajuste de la gestora: acopio en frío en San Carlos.`;
    await editor.fill(editado);
    await page.getByRole("button", { name: "Aplicar con mi edición" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /sugerencia aplicada/i }),
    ).toBeVisible();

    // «Aplicar» toma el texto TAL COMO QUEDÓ, no el que propuso el modelo.
    expect(valor(`select description from need where id = ${lit(necesidad.id)}`)).toBe(editado);
    expect(
      valor(`select original_text from need where id = ${lit(necesidad.id)}`),
      "aplicar tocó el texto original",
    ).toBe(necesidad.original);
    expect(
      valor(
        `select event_type || '|' || performed_by_ai::text from audit_event
          where subject_id = ${lit(necesidad.id)} and event_type like 'Suggestion%'
          order by occurred_at desc limit 1`,
      ),
      // #299: aplicar es decisión de la persona; no se marca como hecho por la IA.
    ).toBe("SuggestionAppliedWithEdits|false");
    // Lo que hizo la IA —producir la propuesta— sí queda marcado como suyo.
    expect(
      valor(
        `select event_type || '|' || performed_by_ai::text from audit_event
          where subject_id = ${lit(necesidad.id)} and event_type = 'AiAssistanceRequested'
          order by occurred_at desc limit 1`,
      ),
      "la petición de ayuda al asistente no quedó marcada como hecha por la IA",
    ).toBe("AiAssistanceRequested|true");
    expect(
      valor(
        `select origin from field_origin
          where subject_id = ${lit(necesidad.id)} and field = 'description'
          order by decided_at desc limit 1`,
      ),
    ).toBe("ia_editado");
  });

  test("convierte una necesidad en desafío por los cuatro pasos: nace en borrador y privado", async ({
    page,
    context,
  }) => {
    const necesidad = necesidadDeLaUnach("convertir");
    await entrarComo(context, "maria");
    await page.goto(`/needs/${necesidad.id}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Convierte en desafío/ })).toBeVisible();
    // El paso 3 arranca recogido: el stepper se abre cuando ella lo pide.
    await page.getByRole("button", { name: "Empezar la conversión" }).click();

    const objetivo = "Reducir la pérdida de fruta en el acopio a la mitad en dos temporadas.";
    // Paso 1 → 2: el problema viene del título; el objetivo lo escribe ella.
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("textbox", { name: "Objetivo" }).fill(objetivo);
    for (let paso = 2; paso < 4; paso += 1) {
      await page.getByRole("button", { name: "Continuar" }).click();
    }
    await page.getByRole("button", { name: "Revisar y confirmar" }).click();
    await page.getByRole("button", { name: "Crear desafío en borrador" }).click();

    await expect(
      page.getByText("Desafío creado en borrador. No está publicado. La necesidad quedó convertida."),
    ).toBeVisible({ timeout: 20_000 });

    expect(valor(`select status from need where id = ${lit(necesidad.id)}`)).toBe("converted");
    expect(
      valor(
        `select organization_id || '|' || status || '|' || visibility || '|' || coalesce(objective,'')
           from challenge where need_id = ${lit(necesidad.id)}`,
      ),
    ).toBe(`${UNACH}|draft|private|${objetivo}`);

    // Y la ficha convertida ya no ofrece editar ni volver a convertir.
    await expect(page.getByRole("button", { name: "Guardar borrador" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Convierte en desafío/ })).toHaveCount(0);
  });

  /*
   * Este caso se llamaba «administra las membresías de SU organización, y sólo
   * esas», y afirmaba que el botón «Agregar membresía» estaba. Desde #342
   * (decisión del dueño L-196) ningún rol de organización administra
   * membresías: la gestora las VE, y el aislamiento —que son las de su
   * organización y ninguna otra— se sigue midiendo igual. El lado que sí
   * administra está en `admin-memberships.spec.ts` y `quien-administra.spec.ts`.
   */
  test("ve las membresías de SU organización, y sólo esas, sin poder administrarlas", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { level: 1, name: "Administración de membresías" }),
    ).toBeVisible();
    // La lista está: sólo lectura no es «acceso denegado».
    const tabla = page.getByRole("region", { name: "Membresías", exact: true }).getByRole("table");
    await expect(tabla.getByRole("row").filter({ hasText: "María Fuentes" }).first()).toBeVisible();
    // Ni un control, y la pantalla dice quién administra.
    await expect(page.getByRole("button", { name: "Agregar membresía" })).toHaveCount(0);
    await expect(tabla.getByRole("button")).toHaveCount(0);
    await expect(page.locator("main")).toContainText("las administra la plataforma");
    await expect(page.locator("main")).toContainText("pídeselo a la administración de VinculaTerritorio");
    // El menú tampoco le ofrece administrar; sí ver.
    const menu = page.getByRole("navigation", { name: "Principal", exact: true });
    await expect(menu.getByRole("link", { name: "Membresías", exact: true })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Administrar membresías" })).toHaveCount(0);

    // Y el servidor: revocar su otra membresía en la UnACh es 403, no un 200.
    const intento = await page.request.post(
      `/api/v1/admin/memberships/${M_UNACH_INDUSTRIA}/actions/revoke`,
    );
    expect(intento.status(), await intento.text()).toBe(403);
    expect(valor(`select status from membership where id = ${lit(M_UNACH_INDUSTRIA)}`)).toBe("active");

    const r = await page.request.get("/api/v1/admin/memberships");
    expect(r.status()).toBe(200);
    const servidas = ((await r.json()) as Array<{ membershipId: string }>)
      .map((m) => m.membershipId)
      .sort();
    const deLaUnach = valor(
      `select coalesce(string_agg(id::text, ',' order by id::text), '')
         from membership where organization_id = ${lit(UNACH)}`,
    )
      .split(",")
      .filter(Boolean)
      .sort();
    expect(servidas, "no son exactamente las membresías de la UnACh").toEqual(deLaUnach);
    expect(servidas).not.toContain(M_STN_REGIONAL);
  });
});
