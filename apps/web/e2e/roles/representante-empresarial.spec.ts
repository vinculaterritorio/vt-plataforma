/**
 * Matriz rol × flujo — REPRESENTANTE EMPRESARIAL (Rodrigo Pérez, Agrícola Las
 * Vegas Ltda.). Issue #234: «matriz rol × flujo publicada».
 *
 * ─── QUÉ HABÍA AQUÍ ANTES, Y POR QUÉ SE REESCRIBIÓ ENTERO ──────────────────
 * Llegó con origin/main el 07-09-2026 y no corrió nunca: no estaba en
 * `testMatch`, y la guardia de specs declarados sólo miraba la raíz de `e2e/`.
 * Si hubiera corrido, tampoco habría medido nada, por tres motivos medidos al
 * leerlo contra el producto de hoy:
 *
 *   · Entraba con `fixtures/mock-session.ts`, que hace `POST /test/session` SIN
 *     la cabecera `x-vt-test-secret`. Sin secreto la ruta no existe (404) y con
 *     secreto equivocado es 403; en los dos casos el fixture caía a una cookie
 *     `mock-test-<fecha>` que el almacén rechaza por forma. Todas las pruebas
 *     corrían sin sesión, y la mayoría lo aguantaba en verde.
 *   · Casi todo iba dentro de `if (…) console.log("⚠️ …")`: si el botón no
 *     estaba, se escribía un aviso y la prueba PASABA. Diez casos, dos
 *     aserciones de verdad.
 *   · Apuntaba a rutas que el API no tiene: `/auth/status` (es `/session`),
 *     `/audit?subject_id=` (es `/audit/:tipo/:id`), y comprobaba RLS con
 *     `need.organization_id`, un campo que el listado no devuelve: el
 *     `forEach` sobre `undefined` no afirmaba nada.
 *
 * Y una expectativa contraria al producto: pedía que Rodrigo viera el panel de
 * IA. La pantalla lo ofrece sólo a quien ESTRUCTURA (`canStructureNeed`,
 * gestor institucional; C1 Brief L36). Aquí se afirma lo que el producto
 * decide, por los dos lados.
 *
 * La sesión se acuña por fuera con `../sesion.ts`, como el resto de la suite:
 * real, escrita por `SessionService`, sin `AUTH_DEV_LOGIN`. Lo que crea lleva el
 * prefijo `VTQA-234-RE` y se borra al terminar.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "../sesion";
import { consultar, valor, lit } from "../oraculo";

const AGRICOLA = SEMILLA.rodrigo.organizationId;
const RODRIGO = SEMILLA.rodrigo.identityId;
const MIEL = "Trazabilidad de origen en miel";
const FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
/** La necesidad de la UnACh que trae la semilla: ajena para Rodrigo. */
const FRAMBUESA_ID = "00000000-0000-4000-8000-000000000051";
const PREFIJO = "VTQA-234-RE";

test.afterAll(() => {
  const mias = `select id from need where title like ${lit(`${PREFIJO} %`)}`;
  consultar(`delete from ai_interaction where subject_id in (${mias})`);
  consultar(`delete from ai_suggestion where need_id in (${mias})`);
  consultar(`delete from field_origin where subject_id in (${mias})`);
  consultar(`delete from audit_event where subject_id in (${mias})`);
  consultar(`delete from need where title like ${lit(`${PREFIJO} %`)}`);
});

/** La pantalla montada de verdad, no el esqueleto. */
async function montada(page: Page): Promise<string> {
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
  return (await page.locator("main").innerText()).trim();
}

test.describe("Rol · representante empresarial (Rodrigo, Agrícola Las Vegas)", () => {
  test("entra: el servidor lo reconoce en su contexto y la barra lo dice", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await montada(page);

    const r = await page.request.get("/api/v1/session");
    expect(r.status(), "la sesión acuñada no fue reconocida").toBe(200);
    const sesion = await r.json();
    expect(sesion.displayName).toBe("Rodrigo Pérez");
    expect(sesion.contextState).toBe("ACTIVE");
    expect(sesion.activeContext).toMatchObject({
      organizationId: AGRICOLA,
      role: "representante_empresarial",
    });
    expect(sesion.platformAdmin, "un representante no administra la plataforma").toBe(false);

    await expect(
      page.getByRole("button", { name: /^Contexto activo: Agrícola Las Vegas/ }),
    ).toBeVisible();
  });

  test("la lista es la de SU organización: la miel sí, la frambuesa no", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/needs", { waitUntil: "networkidle" });
    const lista = await montada(page);
    expect(lista, "no vio la necesidad de su organización").toContain(MIEL);
    expect(lista, "vio la necesidad de la UnACh").not.toContain(FRAMBUESA);

    // Y por el API, con la base como oráculo: cada id devuelto es de Agrícola.
    // El listado no expone la organización, así que no se le puede preguntar a
    // él mismo sin que el oráculo sea circular.
    const r = await page.request.get("/api/v1/needs?limit=100");
    expect(r.status()).toBe(200);
    const ids = ((await r.json()) as Array<{ id: string }>).map((n) => n.id);
    expect(ids.length, "la lista vino vacía: no hay nada que comprobar").toBeGreaterThan(0);
    const ajenas = valor(
      `select count(*) from need
        where id in (${ids.map(lit).join(",")}) and organization_id <> ${lit(AGRICOLA)}`,
    );
    expect(ajenas, "el listado le sirvió necesidades de otra organización").toBe("0");
  });

  test("una necesidad ajena no existe para él: 404 indistinguible y la ficha lo dice", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");

    const ajena = await page.request.get(`/api/v1/needs/${FRAMBUESA_ID}`);
    const inexistente = await page.request.get(
      "/api/v1/needs/ffffffff-ffff-4fff-bfff-ffffffffffff",
    );
    expect(ajena.status(), "la necesidad de la UnACh no respondió 404").toBe(404);
    expect(inexistente.status()).toBe(404);
    // Indistinguible: ajena e inexistente dicen lo mismo, salvo la correlación.
    const sinCorrelacion = async (res: typeof ajena) => {
      const cuerpo = await res.json();
      delete cuerpo?.error?.correlationId;
      return cuerpo;
    };
    expect(await sinCorrelacion(ajena)).toEqual(await sinCorrelacion(inexistente));

    await page.goto(`/needs/${FRAMBUESA_ID}`, { waitUntil: "networkidle" });
    await expect(page.getByText("La necesidad no existe o no está disponible.")).toBeVisible();
    await expect(page.getByRole("heading", { name: FRAMBUESA })).toHaveCount(0);
  });

  test("registra una necesidad: queda en borrador, privada, y su historial lo cuenta", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    const titulo = `${PREFIJO} ${Date.now().toString(36)} trazabilidad de miel en Quillón`;

    await page.goto("/needs/new", { waitUntil: "networkidle" });
    await expect(page.getByText(/Guardar no publica/).first()).toBeVisible();
    await page.getByRole("textbox", { name: "Título", exact: true }).fill(titulo);
    await page
      .getByRole("textbox", { name: "Descripción", exact: true })
      .fill("Necesitamos rastrear el origen de cada lote de miel antes de exportar.");
    // El territorio se elige del catálogo oficial (región → comuna), no se
    // escribe a mano: así lo pide el formulario desde VT-06 (09aed41).
    await page.getByRole("combobox", { name: "Región (opcional)" }).fill("Ñuble");
    await page.getByRole("option", { name: "Ñuble", exact: true }).click();
    await page.getByRole("combobox", { name: "Comuna (opcional)" }).fill("Quill");
    await page.getByRole("option", { name: "Quillón", exact: true }).click();
    await page.getByRole("button", { name: "Guardar borrador" }).click();

    await page.waitForURL(/\/needs\/[0-9a-f-]{36}$/i, { timeout: 20_000 });
    const id = page.url().split("/needs/")[1]!;
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    // Guardar ≠ publicar, en texto, en la ficha recién guardada.
    await expect(page.getByText(/Guardar no publica/).first()).toBeVisible();

    // La base es el oráculo: de quién es, quién la creó, y que no se publicó.
    expect(
      valor(
        `select organization_id || '|' || created_by || '|' || status || '|' || visibility
                || '|' || coalesce(territory, '')
           from need where id = ${lit(id)}`,
      ),
    ).toBe(`${AGRICOLA}|${RODRIGO}|draft|private|Quillón`);

    // El historial de la ficha, por el API y en la pantalla.
    const h = await page.request.get(`/api/v1/audit/need/${id}`);
    expect(h.status()).toBe(200);
    const eventos = (await h.json()) as Array<{ eventType: string }>;
    expect(eventos.map((e) => e.eventType)).toContain("NeedCreated");
    await expect(
      page.locator("section", { has: page.getByRole("heading", { name: "Historial" }) }),
    ).toContainText("Necesidad creada");
  });

  test("revisa con el asistente: quien escribe la necesidad lo tiene en la ficha", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    const miel = valor(
      `select id from need where title = ${lit(MIEL)} and organization_id = ${lit(AGRICOLA)}`,
    );
    await page.goto(`/needs/${miel}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: MIEL })).toBeVisible();

    // Lo que sí tiene: editar su borrador.
    await expect(page.getByRole("button", { name: "Guardar borrador" })).toBeVisible();
    // Y el asistente: `need.update` es suyo en el servidor (NEED_UPDATE_ROLES), y
    // desde el 01-10-2026 la ficha se lo ofrece, como paso 2 y antes de convertir.
    await expect(page.getByRole("heading", { name: /Revisa con el asistente/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pedir revisión al asistente" })).toBeVisible();
    // El servidor está de acuerdo: recuperar sus sugerencias no es un 403.
    const r = await page.request.get(`/api/v1/needs/${miel}/suggestions`);
    expect(r.status()).toBe(200);
  });

  test("no administra membresías: la pantalla lo explica y el API dice 403", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/admin/memberships", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "Acceso denegado" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Agregar membresía" })).toHaveCount(0);

    const r = await page.request.get("/api/v1/admin/memberships");
    expect(r.status()).toBe(403);
    expect((await r.json())?.error?.code).toBe("VT_AUTH_FORBIDDEN");
  });

  test("sin sesión, el API no le contesta nada", async ({ request }) => {
    const r = await request.get("/api/v1/needs");
    expect(r.status()).toBe(401);
    expect((await r.json())?.error?.code).toBe("VT_AUTH_REQUIRED");
  });
});
