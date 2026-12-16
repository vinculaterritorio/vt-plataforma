/**
 * VT-TST-E2E-003: el recorrido de formación de extremo a extremo.
 *
 * M08 — Formación continua, atacada por los dos lados desde el navegador.
 *
 * Lo que este spec existe para fijar es UNA regla, la que define el módulo:
 * **agrupar una brecha es decisión de quien la registró**. Todo lo demás de la
 * pantalla ya lo mira `pantallas.spec.ts` (que monta, que no hay 4xx, que hay
 * `h1`); aquí se comprueba el comportamiento, y siempre con los dos casos
 * puestos uno al lado del otro en la misma corrida:
 *
 *  - la brecha COMPARTIDA ofrece «Agrupar» y agruparla suma un miembro;
 *  - la brecha SIN COMPARTIR no lo ofrece, y dice por qué.
 *
 * Los dos juntos y no sólo el negativo: `toHaveCount(0)` sobre una página en
 * blanco pasa igual de verde. El positivo es el que sostiene al negativo.
 *
 * El caso del API va aparte porque no se alcanza desde la pantalla —el botón no
 * está—, y es justo donde estaba el defecto que arregló la sesión anterior: una
 * brecha PROPIA sin compartir devolvía 404 sobre una fila que quien pregunta
 * tiene delante en su propia lista. Aquí se fija que son TRES respuestas
 * distintas y que no se confunden:
 *
 *    compartida (propia o ajena) -> 201
 *    propia sin compartir        -> 400 diciendo qué falta
 *    ajena sin compartir         -> 404, porque ni siquiera se ve
 *
 * Y RF-008: no hay «finalizar» a secas. El botón no se activa hasta que hay
 * resultado, y el resultado viaja en la misma acción.
 *
 * La sesión se acuña por fuera (`sesion.ts`). No se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { entrarComo } from "./sesion";

/** Prefijo reconocible: estos datos quedan en la base de desarrollo. */
const marca = () =>
  `M08X-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;

const API = "/api/v1/training";

async function abrirFormacion(page: Page, context: BrowserContext) {
  await entrarComo(context, "maria");
  await page.goto("/training");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /formaci[óo]n continua/i,
  );
  // Sin esto se mediría el esqueleto y no la pantalla.
  await expect(page.getByText("Cargando brechas")).toHaveCount(0);
  await expect(page.getByText("Cargando oferta formativa")).toHaveCount(0);
}

/** Abre el alta plegada si el campo aún no está a la vista. */
async function abrirAltaBrecha(page: Page) {
  if ((await page.locator("#gap-titulo").count()) === 0) {
    await page.getByRole("button", { name: /\+?\s*Nueva brecha/i }).click();
  }
  await expect(page.locator("#gap-titulo")).toBeVisible();
}

async function abrirAltaGrupo(page: Page) {
  if ((await page.locator("#grupo-titulo").count()) === 0) {
    await page.getByRole("button", { name: /\+?\s*Nuevo grupo/i }).click();
  }
  await expect(page.locator("#grupo-titulo")).toBeVisible();
}

async function abrirAltaOferta(page: Page) {
  if ((await page.locator("#offer-titulo").count()) === 0) {
    await page.getByRole("button", { name: /\+?\s*Nueva oferta/i }).click();
  }
  await expect(page.locator("#offer-titulo")).toBeVisible();
}

/** Una brecha, registrada por la pantalla: RF-001 + RF-002. */
async function registrarBrecha(
  page: Page,
  titulo: string,
  visibilidad: "institucional" | "ecosistema",
) {
  await abrirAltaBrecha(page);
  await page.locator("#gap-titulo").fill(titulo);
  await page.locator("#gap-ambito").selectOption("sector");
  await page.locator("#gap-etiqueta").fill("M08X Agroindustria");
  await page.locator("#gap-compartir").selectOption(visibilidad);
  await page.getByRole("button", { name: "Registrar brecha" }).click();
  const fila = page.locator('li[data-testid^="gap-"]').filter({ hasText: titulo });
  await expect(fila).toHaveCount(1);
  return fila;
}

test.describe("M08 · agrupar una brecha es decisión de quien la registró", () => {
  test("la compartida ofrece Agrupar y suma; la que no, ni lo ofrece", async ({
    page,
    context,
  }) => {
    const m = marca();
    await abrirFormacion(page, context);

    // Un grupo propio, para no depender de los que ya existan en la base.
    const grupo = `${m} grupo`;
    await abrirAltaGrupo(page);
    await page.locator("#grupo-titulo").fill(grupo);
    await page.getByRole("button", { name: "Crear grupo" }).click();
    const destino = page.locator("#grupo-destino");
    await expect(destino.locator("option", { hasText: grupo })).toHaveCount(1);
    await destino.selectOption({ label: `${grupo} (0)` });

    const compartida = await registrarBrecha(page, `${m} compartida`, "ecosistema");
    const interna = await registrarBrecha(page, `${m} interna`, "institucional");

    // --- el lado que debe poder ---------------------------------------------
    await expect(compartida.getByText("Del ecosistema", { exact: true })).toBeVisible();
    await expect(compartida.getByRole("button", { name: "Agrupar" })).toBeVisible();

    // --- el lado que no debe ------------------------------------------------
    // El positivo de arriba es el que prueba que la fila se pintó: si la página
    // estuviera vacía, esta comprobación pasaría sola y no diría nada.
    await expect(interna.getByText("Interna", { exact: true })).toBeVisible();
    await expect(interna.getByText(/Sin compartir/)).toBeVisible();
    await expect(interna.getByRole("button", { name: "Agrupar" })).toHaveCount(0);

    // --- y agrupar la compartida cuenta de verdad ---------------------------
    await compartida.getByRole("button", { name: "Agrupar" }).click();
    await expect(destino.locator("option", { hasText: `${grupo} (1)` })).toHaveCount(1);
  });

  test("el API distingue 201, 400 y 404 y no los confunde", async ({
    page,
    context,
    browser,
  }) => {
    const m = marca();
    await abrirFormacion(page, context);
    const api = context.request;

    const grupo = await api.post(`${API}/clusters`, { data: { title: `${m} grupo API` } });
    expect(grupo.status()).toBe(201);
    const clusterId = (await grupo.json()).id as string;

    const crearBrecha = async (
      peticion: typeof api,
      titulo: string,
      visibility: "institucional" | "ecosistema",
    ) => {
      const r = await peticion.post(`${API}/gaps`, {
        data: {
          title: titulo,
          scopeType: "sector",
          scopeLabel: "M08X Agroindustria",
          headcount: 4,
          visibility,
        },
      });
      expect(r.status()).toBe(201);
      return (await r.json()).id as string;
    };

    const propiaCompartida = await crearBrecha(api, `${m} propia ecosistema`, "ecosistema");
    const propiaInterna = await crearBrecha(api, `${m} propia institucional`, "institucional");

    // Rodrigo es de otra organización: su brecha sin compartir no se ve.
    const otro = await browser.newContext();
    await entrarComo(otro, "rodrigo");
    const ajenaInterna = await crearBrecha(
      otro.request,
      `${m} ajena institucional`,
      "institucional",
    );
    await otro.close();

    const agrupar = (gapId: string) =>
      api.post(`${API}/clusters/${clusterId}/members`, { data: { gapId } });

    // (1) Compartida: se agrupa.
    expect((await agrupar(propiaCompartida)).status()).toBe(201);

    // (2) Propia sin compartir: la ve en su lista, así que un 404 le mentiría.
    const suyas = await (await api.get(`${API}/gaps`)).json();
    expect(
      (suyas as Array<{ id: string }>).some((g) => g.id === propiaInterna),
      "la brecha propia sin compartir tiene que estar en su propia lista",
    ).toBe(true);

    const rechazo = await agrupar(propiaInterna);
    expect(rechazo.status()).toBe(400);
    expect(JSON.stringify(await rechazo.json())).toMatch(/no est[áa] compartida/i);

    // (3) Ajena sin compartir: ni se ve, y decir «prohibido» confirmaría que existe.
    expect(
      (suyas as Array<{ id: string }>).some((g) => g.id === ajenaInterna),
      "la brecha ajena sin compartir NO puede aparecer en la lista",
    ).toBe(false);
    expect((await agrupar(ajenaInterna)).status()).toBe(404);
  });

  test("RF-008: no hay finalizar a secas", async ({ page, context }) => {
    const m = marca();
    await abrirFormacion(page, context);

    const titulo = `${m} oferta`;
    await abrirAltaOferta(page);
    await page.locator("#offer-titulo").fill(titulo);
    await page.locator("#offer-modalidad").selectOption("mixta");
    await page.getByRole("button", { name: "Guardar oferta" }).click();

    const fila = page.locator('li[data-testid^="offer-"]').filter({ hasText: titulo });
    await expect(fila).toHaveCount(1);
    await expect(fila.getByText("Borrador")).toBeVisible();

    await fila.getByRole("button", { name: "Publicar" }).click();
    await expect(fila.getByText("Vigente")).toBeVisible();

    const idOferta = (await fila.getAttribute("data-testid"))!.replace("offer-", "");
    await fila.getByRole("button", { name: "Inscribir", exact: true }).click();
    await page.locator(`#persona-${idOferta}`).fill(`${m} Ana Soto`);
    await page.getByRole("button", { name: "Inscribir en esta oferta" }).click();

    const inscripcion = fila.locator("span").filter({ hasText: `${m} Ana Soto` }).last();
    await expect(inscripcion.getByText("Inscrita")).toBeVisible();

    // --- el lado que no debe: sin resultado, no se finaliza ------------------
    const finalizar = inscripcion.getByRole("button", { name: "Finalizar" });
    await expect(finalizar).toBeDisabled();

    // --- el lado que debe: con resultado, sí -------------------------------
    const resultado = inscripcion.locator('select[id^="resultado-"]');
    await resultado.selectOption("aprobada");
    await expect(finalizar).toBeEnabled();
    await finalizar.click();

    const yaFinalizada = fila.locator("span").filter({ hasText: `${m} Ana Soto` }).last();
    await expect(yaFinalizada.getByText("Aprobada")).toBeVisible();
    await expect(
      yaFinalizada.getByRole("button", { name: "Finalizar" }),
    ).toHaveCount(0);
  });
  test("marcar como del ecosistema, mirar el grupo y sacar de él", async ({
    page,
    context,
  }) => {
    // Los tres agujeros que hacían de esta pantalla un callejón: la instrucción
    // «márcala como del ecosistema» sin botón, el grupo de sólo escritura, y
    // «1 personas» en todas las brechas porque nunca se podía poner el número.
    const m = marca();
    await abrirFormacion(page, context);

    const grupo = `${m} grupo`;
    await abrirAltaGrupo(page);
    await page.locator("#grupo-titulo").fill(grupo);
    await page.getByRole("button", { name: "Crear grupo" }).click();
    const destino = page.locator("#grupo-destino");
    await expect(destino.locator("option", { hasText: grupo })).toHaveCount(1);
    await destino.selectOption({ label: `${grupo} (0)` });
    await expect(page.getByText("Este grupo todavía no tiene brechas dentro.")).toBeVisible();

    // Nace interna y con 9 personas: el número lo pone quien registra.
    const titulo = `${m} interna que se comparte`;
    await abrirAltaBrecha(page);
    await page.locator("#gap-titulo").fill(titulo);
    await page.locator("#gap-ambito").selectOption("sector");
    await page.locator("#gap-etiqueta").fill("M08X Agroindustria");
    await page.locator("#gap-headcount").fill("9");
    await page.locator("#gap-compartir").selectOption("institucional");
    await page.getByRole("button", { name: "Registrar brecha" }).click();

    const fila = page.locator('li[data-testid^="gap-"]').filter({ hasText: titulo });
    await expect(fila).toHaveCount(1);
    await expect(fila.getByText("9 personas")).toBeVisible();
    await expect(fila.getByText("Interna", { exact: true })).toBeVisible();
    await expect(fila.getByRole("button", { name: "Agrupar" })).toHaveCount(0);

    // --- el botón que la instrucción llevaba pidiendo ----------------------
    await fila.getByRole("button", { name: "Marcar como del ecosistema" }).click();
    await expect(fila.getByText("Del ecosistema", { exact: true })).toBeVisible();
    await expect(
      fila.getByRole("button", { name: "Marcar como del ecosistema" }),
    ).toHaveCount(0);

    // --- y ahora el grupo se puede mirar y deshacer ------------------------
    await fila.getByRole("button", { name: "Agrupar" }).click();
    const miembro = page.locator('li[data-testid^="member-"]').filter({ hasText: titulo });
    await expect(miembro).toHaveCount(1);

    await miembro.getByRole("button", { name: "Sacar del grupo" }).click();
    await expect(page.locator('li[data-testid^="member-"]')).toHaveCount(0);
    await expect(page.getByText("Este grupo todavía no tiene brechas dentro.")).toBeVisible();
  });

  test("una brecha que señala a otra organización no sale al ecosistema", async ({
    page,
    context,
  }) => {
    // `clusterable` protege a quien registra. Esto protege a la organización de
    // la que HABLA el dato, que es la que no tenía voz: la veía publicada y no
    // podía retirarla.
    const m = marca();
    await abrirFormacion(page, context);
    const api = context.request;
    const AGRICOLA = "00000000-0000-4000-8000-000000000004";

    const delatando = await api.post(`${API}/gaps`, {
      data: {
        title: `${m} delatando a un tercero`,
        scopeType: "empresa",
        scopeOrganizationId: AGRICOLA,
        visibility: "ecosistema",
      },
    });
    expect(delatando.status()).toBe(400);

    // Puertas adentro se sigue registrando; lo que no se puede es publicarla.
    const adentro = await api.post(`${API}/gaps`, {
      data: {
        title: `${m} sobre un tercero`,
        scopeType: "empresa",
        scopeOrganizationId: AGRICOLA,
        visibility: "institucional",
      },
    });
    expect(adentro.status()).toBe(201);
    const id = (await adentro.json()).id as string;
    expect((await api.post(`${API}/gaps/${id}/actions/share`, { data: {} })).status()).toBe(400);

    await page.reload();
    await expect(page.getByText("Cargando brechas")).toHaveCount(0);
    const fila = page.locator('li[data-testid^="gap-"]').filter({
      hasText: `${m} sobre un tercero`,
    });
    await expect(fila).toHaveCount(1);
    await expect(fila.getByText(/habla de otra organización/)).toBeVisible();
    await expect(
      fila.getByRole("button", { name: "Marcar como del ecosistema" }),
    ).toHaveCount(0);
  });

  test("buscar la oferta y relacionarla con la brecha que atiende", async ({
    page,
    context,
  }) => {
    // RF-004 y RF-005 estaban enteros en el API y sin una sola forma de usarlos
    // desde la pantalla.
    const m = marca();
    await abrirFormacion(page, context);

    const brecha = `${m} brecha que atiende`;
    await abrirAltaBrecha(page);
    await page.locator("#gap-titulo").fill(brecha);
    await page.locator("#gap-ambito").selectOption("sector");
    await page.locator("#gap-etiqueta").fill("M08X Agroindustria");
    await page.getByRole("button", { name: "Registrar brecha" }).click();
    await expect(
      page.locator('li[data-testid^="gap-"]').filter({ hasText: brecha }),
    ).toHaveCount(1);
    // Sin número puesto es UNA, y en singular: decía «1 personas» en todas.
    await expect(
      page.locator('li[data-testid^="gap-"]').filter({ hasText: brecha }),
    ).toContainText(/· 1 persona(?!s)/);

    const titulo = `${m} oferta buscable`;
    await abrirAltaOferta(page);
    await page.locator("#offer-titulo").fill(titulo);
    await page.getByRole("button", { name: "Guardar oferta" }).click();
    const fila = page.locator('li[data-testid^="offer-"]').filter({ hasText: titulo });
    await expect(fila).toHaveCount(1);

    // --- RF-005 ------------------------------------------------------------
    const idOferta = (await fila.getAttribute("data-testid"))!.replace("offer-", "");
    await fila.locator(`#brecha-${idOferta}`).selectOption({ label: brecha });
    await fila.getByRole("button", { name: "Relacionar" }).click();
    // El vínculo no tiene lista propia todavía, así que la señal de que el API
    // lo aceptó es que el desplegable se vacía: sólo se limpia si no hubo error.
    // (No vale mirar `getByRole("alert")`: el layout ya trae una región viva
    // vacía con ese rol y la comprobación pasaría o fallaría por otra cosa.)
    await expect(fila.locator(`#brecha-${idOferta}`)).toHaveValue("");

    // --- RF-004: la caja de búsqueda manda q -------------------------------
    await page.locator("#offer-buscar").fill(titulo);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page.locator('li[data-testid^="offer-"]')).toHaveCount(1);
    await expect(
      page.locator('li[data-testid^="offer-"]').filter({ hasText: titulo }),
    ).toHaveCount(1);

    // Y vaciarla devuelve la lista entera: sin esto, el filtro se queda pegado.
    await page.locator("#offer-buscar").fill("");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page.locator('li[data-testid^="offer-"]').first()).toBeVisible();
  });
});
