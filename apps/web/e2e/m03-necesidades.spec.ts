/**
 * M03 — la cadena empieza aquí: registrar, estructurar, convertir, seguir.
 *
 * El resto del módulo ya está medido por HTTP (`apps/api/src/m03-necesidades-http.test.ts`)
 * y por unidad. Lo que sólo se puede medir con un navegador —y lo que la demo
 * recorre— son los DOS caminos que faltaban:
 *
 *  1. **Registrar la segunda necesidad.** `canRegister` se calculaba en la
 *     página y sólo se consumía en el estado vacío; con la lista llena, la
 *     pantalla «Necesidades» no tenía por dónde ir a `/needs/new`. Medido el
 *     05-09-2026 con la sesión de Rodrigo: siete filas, cero enlaces.
 *
 *  2. **Ir de la necesidad al desafío que acaba de nacer.** La conversión
 *     devolvía el desafío con su id y la pantalla lo tiraba; como la necesidad
 *     pasa a `converted`, el stepper desaparece y no quedaba ningún enlace.
 *     El desafío sí enlaza de vuelta; faltaba el camino de ida.
 *
 * Los dos lados de la puerta, en el mismo archivo: Rodrigo
 * (representante_empresarial) puede registrar y la ve; María
 * (gestor_institucional) no puede y no la ve. Sin el segundo, un enlace puesto
 * para todo el mundo pasaría por arreglo.
 *
 * La sesión se acuña por fuera (`sesion.ts`). No se enciende AUTH_DEV_LOGIN.
 */
import { test, expect } from "@playwright/test";
import { entrarComo } from "./sesion";
import { consultar } from "./oraculo";
import { URL_WEB } from "./entorno";

/** Prefijo reconocible: estos datos se quedan en la base compartida. */
const MARCA = `VTQA-M03-${Date.now().toString(36)}`;

/** La necesidad del caso de #316: ésta sí se retira al terminar. */
const MARCA_CONFLICTO = `${MARCA} conflicto de versión`;

test.afterAll(() => {
  // Sólo la fila del caso de #316. Su rastro en la bitácora se queda: es
  // append-only por diseño y no admite DELETE.
  consultar(`DELETE FROM need WHERE title LIKE '${MARCA_CONFLICTO}%'`);
});

test.describe("M03: necesidades y desafíos en el navegador", () => {
  test("con la lista llena, quien puede registrar tiene por dónde", async ({ context, page }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/needs");

    // Precondición: la lista NO está vacía. Si lo estuviera, el enlace saldría
    // por la rama del estado vacío y el test no estaría midiendo nada.
    await expect(page.getByRole("table")).toBeVisible();
    expect(await page.getByRole("row").count()).toBeGreaterThan(1);

    // El rail (SideNav) también enlaza /needs/new (dirección 40). Esta prueba
    // mide la puerta DENTRO del listado —la que faltaba con la lista llena—, no
    // el CTA global. Contar todos los `a[href="/needs/new"]` de la página
    // fallaría con 2 aunque el producto esté bien.
    const registrar = page.locator("main a[href='/needs/new']");
    await expect(registrar, "la lista llena se quedaba sin puerta a /needs/new").toHaveCount(1);
    await registrar.click();
    // `waitForURL`, no `toHaveURL`: en `next dev` la primera entrada a una ruta
    // incluye compilarla, y eso no cabe en el presupuesto de una aserción.
    // Medido y explicado en `busqueda.spec.ts`.
    await page.waitForURL(/\/needs\/new$/);
    await expect(page.getByRole("heading", { name: "Registrar necesidad" })).toBeVisible();
  });

  test("el otro lado: quien no puede registrar no ve la puerta", async ({ context, page }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs");

    await expect(page.locator("main")).toContainText("Necesidades");
    // Ni en el listado ni en el rail: quien no puede registrar no ve la puerta.
    await expect(page.locator('a[href="/needs/new"]')).toHaveCount(0);
  });

  test("quien gestiona puede LLEVARSE el catálogo, y el archivo es un CSV de verdad", async ({
    context,
    page,
  }) => {
    /*
     * VT-INT-EXP-001 (P0) exige «distinguir permiso de visualización de permiso de
     * exportación masiva», y esa distinción existía SÓLO en el servidor: medido el
     * 19-09-2026, CERO archivos del front mencionaban `exports`. O sea que un
     * requisito P0 con su política propia, su bitácora en la misma transacción, su
     * tope de filas y su defensa contra fórmulas en CSV era alcanzable únicamente
     * con `curl`.
     *
     * Va en navegador porque el endpoint respondía perfectamente desde siempre: lo
     * que faltaba era el único camino por el que una persona llega a él.
     */
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });

    const enlace = page.getByRole("link", { name: /Descargar CSV/ });
    await expect(enlace).toBeVisible();

    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      enlace.click(),
    ]);
    expect(descarga.suggestedFilename()).toMatch(/\.csv$/);

    const flujo = await descarga.createReadStream();
    const trozos: Buffer[] = [];
    for await (const t of flujo) trozos.push(Buffer.from(t));
    const texto = Buffer.concat(trozos).toString("utf8");

    // La cabecera que el controlador declara columna a columna, y al menos una fila.
    expect(texto).toContain("titulo");
    expect(texto).toContain("estado");
    expect(texto.trim().split(/\r?\n/).length).toBeGreaterThan(1);
  });

  test("y el archivo se lleva el filtro que se está mirando, no el catálogo entero", async ({
    context,
    page,
  }) => {
    /*
     * Sin pasar `?status=`, quien filtró por «Borrador» y descarga esperando eso se
     * lleva TODO sin enterarse. Exportar lo que se ve es lo que cualquiera supone, y
     * suponer mal aquí saca datos de más.
     */
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "Borrador", exact: true }).click();
    await expect(
      page.getByRole("link", { name: /Descargar CSV/ }),
    ).toHaveAttribute("href", /status=draft/);
  });

  test("el otro lado: quien registra necesidades NO puede llevarse el catálogo", async ({
    context,
    page,
  }) => {
    /*
     * Ver una ficha deja a la persona dentro del sistema; bajar el catálogo saca una
     * copia que ya vive fuera, sin RLS, sin sesión que caduque y sin membresía que
     * revocar. Por eso son dos permisos y no uno, y por eso a Rodrigo no se le
     * ofrece: un botón que el API va a rechazar es una promesa rota.
     */
    await entrarComo(context, "rodrigo");
    await page.goto("/needs", { waitUntil: "networkidle" });

    await expect(page.locator("main")).toContainText("Necesidades");
    await expect(page.getByRole("link", { name: /Descargar CSV/ })).toHaveCount(0);
  });

  test("de la necesidad al desafío recién creado, sin salir a buscarlo", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "rodrigo");

    // Una necesidad propia y nueva: convertir es irreversible y no se hace
    // sobre la del seed, que otras pruebas leen.
    await page.goto("/needs/new");
    const titulo = `${MARCA} pérdida de agua en el canal`;
    await page.getByRole("textbox", { name: "Título" }).fill(titulo);
    await page
      .getByRole("textbox", { name: "Descripción" })
      .fill("El canal pierde caudal entre la bocatoma y el predio.");
    const { elegirTerritorioYSector } = await import("./territorio-calidad");
    await elegirTerritorioYSector(page, { comuna: "San Carlos", sector: "medioambiente" });
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}$/);

    // El paso 3 arranca recogido. Luego, los cuatro pasos del stepper, hasta la
    // confirmación de dos toques.
    await page.getByRole("button", { name: "Empezar la conversión" }).click();
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "Continuar" }).click();
    }
    await page.getByRole("button", { name: "Revisar y confirmar" }).click();
    await page.getByRole("button", { name: "Crear desafío en borrador" }).click();

    await expect(page.getByText("Desafío creado en borrador")).toBeVisible();

    // Lo que faltaba: el camino de ida. Un enlace real, no un aviso.
    // Desde 9b947f2 son DOS —el del aviso y «Continuar en el desafío»—, así que
    // ya no se cuenta uno: se exige que haya alguno, que TODOS lleven al mismo
    // desafío (dos destinos distintos sería el defecto) y se pulsa uno por su
    // nombre, no «el primero que salga».
    const alDesafio = page.locator('main a[href^="/challenges/"]');
    await expect(
      alDesafio.first(),
      "tras convertir no quedaba ningún enlace al desafío recién creado",
    ).toBeVisible();
    const destinos = await alDesafio.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(
      new Set(destinos).size,
      `los enlaces al desafío no llevan al mismo sitio: ${destinos.join(", ")}`,
    ).toBe(1);
    expect(destinos[0]).toMatch(/^\/challenges\/[0-9a-f-]{36}$/);
    const continuar = page.locator("main").getByRole("link", { name: "Continuar en el desafío" });
    await expect(continuar).toHaveAttribute("href", destinos[0]!);
    await continuar.click();

    // Presupuesto de navegación y no de aserción: ver `busqueda.spec.ts`.
    await page.waitForURL(/\/challenges\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(titulo);
    // Y el camino de vuelta, que sí existía: la cadena se recorre en los dos sentidos.
    await expect(page.getByRole("link", { name: "necesidad de origen" })).toBeVisible();
  });

  test("VT-06: la comuna elegida se guarda por su nombre y no por su código", async ({
    context,
    page,
  }) => {
    await entrarComo(context, "rodrigo");

    await page.goto("/needs/new");
    await page.getByRole("textbox", { name: "Título" }).fill(`${MARCA} comuna por nombre`);
    await page
      .getByRole("textbox", { name: "Descripción" })
      .fill("El territorio de la necesidad tiene que leerse como una comuna.");
    const { elegirTerritorioYSector } = await import("./territorio-calidad");
    await elegirTerritorioYSector(page, { comuna: "Chillán", sector: "salud" });
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}$/);

    await expect(
      page.getByRole("combobox", { name: /Comuna/ }),
      "la necesidad guardaba el CUT de la comuna («16101») en vez de su nombre",
    ).toHaveValue("Chillán");
  });

  test("#316: si otra sesión guardó mientras se editaba, el guardado no la pisa, lo dice y no pierde lo escrito", async ({
    browser,
    context,
    page,
  }) => {
    /*
     * El defecto: la ficha guardaba sin decir qué versión había leído, y el
     * último en escribir ganaba sin que nadie se enterase. Aquí se demuestra de
     * punta a punta contra el API de verdad: una SEGUNDA sesión guarda entre la
     * lectura y el guardado de la primera, y se mira la FILA —no sólo la
     * pantalla— para comprobar que lo de la segunda sigue ahí.
     */
    await entrarComo(context, "rodrigo");
    await page.goto("/needs/new");
    await page.getByRole("textbox", { name: "Título" }).fill(MARCA_CONFLICTO);
    await page
      .getByRole("textbox", { name: "Descripción" })
      .fill("Descripción con la que nace la necesidad.");
    const { elegirTerritorioYSector } = await import("./territorio-calidad");
    await elegirTerritorioYSector(page, { comuna: "Bulnes", sector: "educacion" });
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop()!;

    const titulo = page.getByRole("textbox", { name: "Título", exact: true });
    const descripcion = page.getByRole("textbox", { name: "Descripción", exact: true });
    await expect(titulo).toHaveValue(MARCA_CONFLICTO);

    const fila = () => {
      const [t, d, v] = consultar(
        `SELECT title || '|' || description || '|' || version FROM need WHERE id = '${id}'`,
      ).ultima.split("|");
      return { title: t, description: d, version: Number(v) };
    };
    const alAbrir = fila().version;

    // La otra sesión: su propio contexto de navegador, su propia cookie. Lee,
    // y guarda con la versión que leyó, como haría su ficha.
    const otro = await browser.newContext();
    try {
      await entrarComo(otro, "rodrigo");
      const leida = await otro.request.get(`${URL_WEB}/api/v1/needs/${id}`);
      expect(leida.status()).toBe(200);
      const { version } = (await leida.json()) as { version: number };
      expect(version, "la lectura tiene que dar la versión de la fila").toBe(alAbrir);
      const guardado = await otro.request.patch(`${URL_WEB}/api/v1/needs/${id}`, {
        data: { title: `${MARCA_CONFLICTO} · lo de la otra sesión`, expectedVersion: version },
      });
      expect(guardado.status(), "la otra sesión tenía que poder guardar").toBe(200);
    } finally {
      await otro.close();
    }
    expect(fila()).toMatchObject({
      title: `${MARCA_CONFLICTO} · lo de la otra sesión`,
      version: alAbrir + 1,
    });

    // La primera sesión no se ha enterado: escribe y guarda con lo que leyó.
    const respuestas: Array<{ estado: number; cuerpo: string | null; respuesta: Promise<unknown> }> =
      [];
    // Las lecturas de la necesidad que salgan DESPUÉS del 409: no tiene que haber
    // ninguna. El motivo viene en la respuesta y la ficha lo lee de ahí.
    const relecturas: string[] = [];
    page.on("request", (r) => {
      if (
        respuestas.length > 0 &&
        r.method() === "GET" &&
        new URL(r.url()).pathname === `/api/v1/needs/${id}`
      ) {
        relecturas.push(r.url());
      }
    });
    page.on("response", (r) => {
      if (r.request().method() === "PATCH" && r.url().endsWith(`/api/v1/needs/${id}`)) {
        respuestas.push({
          estado: r.status(),
          cuerpo: r.request().postData(),
          respuesta: r.json().catch(() => null),
        });
      }
    });
    await descripcion.fill("Lo que yo escribí mientras la otra sesión guardaba.");
    await page.getByRole("button", { name: "Guardar borrador" }).click();

    const aviso = page.getByRole("alert").filter({ hasText: "Otra persona guardó cambios" });
    // La frase de estado, no las filas «Borrador guardado» del historial.
    const guardadoDicho = page.getByRole("status").filter({ hasText: "Borrador guardado." });
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText(
      "Otra persona guardó cambios en esta necesidad mientras la editabas.",
    );
    await expect(aviso).toContainText("Tus cambios no se han guardado");
    await expect(aviso).toBeFocused();
    await expect(aviso).toBeInViewport();
    // Ni códigos ni identificadores en lo que la persona lee.
    expect(await aviso.innerText()).not.toMatch(/VT_|409|expectedVersion|[0-9a-f]{8}-[0-9a-f]{4}/);

    // El API respondió 409 a un PATCH que SÍ llevaba la versión leída.
    expect(respuestas).toHaveLength(1);
    expect(respuestas[0]!.estado).toBe(409);
    expect(JSON.parse(respuestas[0]!.cuerpo ?? "{}").expectedVersion).toBe(alAbrir);
    // …y el motivo llega al NAVEGADOR, a través del proxy de la web, en `details`.
    expect(
      await respuestas[0]!.respuesta,
      "el 409 tiene que traer su motivo hasta el navegador",
    ).toMatchObject({
      error: { code: "VT_CONFLICT", details: [{ reason: "version_mismatch" }] },
    });
    // Con el aviso ya en pantalla y con el foco: la ficha no releyó para decidirlo.
    expect(relecturas, "tras el 409 no sale ninguna lectura de la necesidad").toEqual([]);

    // Lo escrito sigue en los campos, y lo de la otra sesión NO se le puso encima…
    await expect(descripcion).toHaveValue("Lo que yo escribí mientras la otra sesión guardaba.");
    await expect(titulo).toHaveValue(MARCA_CONFLICTO);
    await expect(guardadoDicho).toHaveCount(0);
    // …y en la base manda lo de la otra sesión: nada se pisó, la versión no se movió.
    expect(fila()).toEqual({
      title: `${MARCA_CONFLICTO} · lo de la otra sesión`,
      description: "Descripción con la que nace la necesidad.",
      version: alAbrir + 1,
    });

    // La salida: ver la versión actual. Trae lo del servidor y lo dice.
    await aviso
      .getByRole("button", { name: "Descartar lo que escribí y ver la versión actual" })
      .click();
    await expect(titulo).toHaveValue(`${MARCA_CONFLICTO} · lo de la otra sesión`);
    await expect(descripcion).toHaveValue("Descripción con la que nace la necesidad.");
    await expect(aviso).toHaveCount(0);
    const hecho = page.getByText("Lo que habías escrito sin guardar se descartó");
    await expect(hecho).toBeVisible();
    await expect(hecho).toBeFocused();

    // Ahora sí se guarda, sobre la versión actual y sin tocar el título ajeno.
    await descripcion.fill("Mis cambios, vueltos a escribir sobre la versión actual.");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(guardadoDicho).toBeVisible();
    expect(fila()).toEqual({
      title: `${MARCA_CONFLICTO} · lo de la otra sesión`,
      description: "Mis cambios, vueltos a escribir sobre la versión actual.",
      version: alAbrir + 2,
    });

    // Y un segundo guardado seguido de la misma persona no es un conflicto falso.
    await descripcion.fill("Segundo guardado seguido.");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect.poll(() => fila().version).toBe(alAbrir + 3);
    await expect(guardadoDicho).toBeVisible();
    await expect(aviso).toHaveCount(0);
    expect(respuestas.map((r) => r.estado)).toEqual([409, 200, 200]);
    expect(respuestas.map((r) => JSON.parse(r.cuerpo ?? "{}").expectedVersion)).toEqual([
      alAbrir,
      alAbrir + 1,
      alAbrir + 2,
    ]);
  });

  test("#316: contra un API ANTERIOR, que no marca el motivo del 409, el aviso de conflicto aparece igual", async ({
    browser,
    context,
    page,
  }) => {
    /*
     * La ventana de despliegue: empujar `main` publica la web y no el API. Una
     * web nueva habla entonces con un API anterior a f618ee1, cuyo 409 no trae
     * `details`. Se simula aquí con el API de verdad: la petición pasa, el
     * conflicto es real, y a la respuesta se le quita `details` antes de que
     * llegue a la página. Sin motivo, la ficha relee y decide con hechos.
     */
    const MIO = `${MARCA_CONFLICTO} · API anterior`;
    await entrarComo(context, "rodrigo");
    await page.goto("/needs/new");
    await page.getByRole("textbox", { name: "Título" }).fill(MIO);
    await page
      .getByRole("textbox", { name: "Descripción" })
      .fill("Descripción con la que nace la necesidad.");
    {
      const { elegirTerritorioYSector } = await import("./territorio-calidad");
      await elegirTerritorioYSector(page, { comuna: "Coihueco", sector: "vivienda" });
    }
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop()!;

    const titulo = page.getByRole("textbox", { name: "Título", exact: true });
    const descripcion = page.getByRole("textbox", { name: "Descripción", exact: true });
    await expect(titulo).toHaveValue(MIO);

    const fila = () => {
      const [t, d, v] = consultar(
        `SELECT title || '|' || description || '|' || version FROM need WHERE id = '${id}'`,
      ).ultima.split("|");
      return { title: t, description: d, version: Number(v) };
    };
    const alAbrir = fila().version;

    // La otra sesión guarda entre la lectura y el guardado de la primera.
    const otro = await browser.newContext();
    try {
      await entrarComo(otro, "rodrigo");
      const guardado = await otro.request.patch(`${URL_WEB}/api/v1/needs/${id}`, {
        data: { title: `${MIO} · lo de la otra sesión`, expectedVersion: alAbrir },
      });
      expect(guardado.status(), "la otra sesión tenía que poder guardar").toBe(200);
    } finally {
      await otro.close();
    }

    // El API «anterior»: el mismo 409, sin `details`. Lo demás pasa intacto.
    const llegaron: Array<{ estado: number; cuerpo: unknown }> = [];
    let traiaMotivo: unknown = null;
    await page.route(`**/api/v1/needs/${id}`, async (ruta) => {
      if (ruta.request().method() !== "PATCH") return ruta.continue();
      const real = await ruta.fetch();
      if (real.status() !== 409) return ruta.fulfill({ response: real });
      const cuerpo = (await real.json()) as { error: Record<string, unknown> };
      traiaMotivo = cuerpo.error.details;
      const { details: _quitado, ...sinDetalles } = cuerpo.error;
      const anterior = { ...cuerpo, error: sinDetalles };
      llegaron.push({ estado: real.status(), cuerpo: anterior });
      return ruta.fulfill({ response: real, json: anterior });
    });
    const relecturas: string[] = [];
    page.on("request", (r) => {
      if (
        llegaron.length > 0 &&
        r.method() === "GET" &&
        new URL(r.url()).pathname === `/api/v1/needs/${id}`
      ) {
        relecturas.push(r.url());
      }
    });

    await descripcion.fill("Lo que yo escribí contra el API anterior.");
    await page.getByRole("button", { name: "Guardar borrador" }).click();

    const aviso = page.getByRole("alert").filter({ hasText: "Otra persona guardó cambios" });
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText("Tus cambios no se han guardado");
    await expect(aviso).toBeFocused();

    // La simulación mordió: el API de verdad SÍ marcaba el motivo y a la página
    // le llegó un 409 VT_CONFLICT sin él.
    expect(traiaMotivo, "el API real tenía que marcar el motivo").toMatchObject([
      { reason: "version_mismatch" },
    ]);
    expect(llegaron).toHaveLength(1);
    expect(llegaron[0]!.cuerpo).toMatchObject({ error: { code: "VT_CONFLICT" } });
    expect(llegaron[0]!.cuerpo).not.toHaveProperty("error.details");
    // Sin motivo se decide releyendo: una lectura, y sólo una.
    expect(relecturas, "sin motivo, la ficha relee una vez para decidir").toHaveLength(1);

    // Lo escrito sigue en los campos, y lo releído NO se le puso encima…
    await expect(descripcion).toHaveValue("Lo que yo escribí contra el API anterior.");
    await expect(titulo).toHaveValue(MIO);
    // …y en la base manda lo de la otra sesión.
    expect(fila()).toEqual({
      title: `${MIO} · lo de la otra sesión`,
      description: "Descripción con la que nace la necesidad.",
      version: alAbrir + 1,
    });

    // La salida sigue ahí y funciona.
    await aviso
      .getByRole("button", { name: "Descartar lo que escribí y ver la versión actual" })
      .click();
    await expect(titulo).toHaveValue(`${MIO} · lo de la otra sesión`);
    await expect(aviso).toHaveCount(0);
  });
});
