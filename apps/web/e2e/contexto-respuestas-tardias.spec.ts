/**
 * Cambiar de contexto con la red en contra (#321), medido en el navegador.
 *
 * El `Shell` remonta el contenido cuando cambia la membresía activa. Eso tira
 * el estado de la pantalla; lo que NO demuestra por sí solo es que no quede
 * nada del contexto anterior. Aquí se mide lo que el remontaje no cubre:
 *
 *   1. una respuesta LENTA del contexto anterior que llega con el nuevo ya
 *      activo —se retiene con `page.route` y se suelta después del cambio—;
 *   2. el ida y vuelta rápido A→B→A, con la respuesta de B llegando ya en A;
 *   3. el arranque sin contexto, cuando la sesión se auto-activa en el último
 *      (B-04): cuántas veces se pide, qué se ve entre medias y si se pierde
 *      algo que la persona empiece a escribir.
 *
 * La respuesta retenida se PIDE al servidor en el acto (`route.fetch()`), con
 * la cookie y el contexto de ese instante, y sólo se retiene su ENTREGA: es una
 * respuesta de verdad que llega tarde, no una inventada.
 *
 * La unitaria con promesas controladas es
 * `src/__tests__/cambiar-contexto-respuestas-tardias.test.tsx`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type Page, type Route, type BrowserContext } from "@playwright/test";
import { entrarComo, SEMILLA, type Persona } from "./sesion";

const FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const UNACH = SEMILLA.maria.organizationId;
const STN = SEMILLA.mariaRegional.organizationId;
/** Membresías del corpus (`db/seed-dev.sql`). */
const M_UNACH_GESTORA = "00000000-0000-4000-8000-000000000011";
const M_STN_REGIONAL = "00000000-0000-4000-8000-000000000012";
/** La OTRA membresía de María en la UnACh: representante empresarial. */
const M_UNACH_REPRESENTANTE = "00000000-0000-4000-8000-000000000016";

/*
 * Las capturas y mediciones van a `test-results/` (sin versionar). Sólo con
 * `VT_E2E_GUARDAR_EVIDENCIA=1` se escriben en la carpeta versionada de la
 * issue: cada corrida de la suite reescribía esos ficheros y dejaba el árbol
 * sucio (medido el 05-10-2026 tras `pnpm e2e`), y con el árbol sucio
 * `desplegar-api.sh` se niega.
 */
const EVIDENCIA =
  process.env.VT_E2E_GUARDAR_EVIDENCIA === "1"
    ? path.join(__dirname, "..", "..", "..", "gobernanza", "evidencia", "issue-321")
    : path.join(__dirname, "..", "test-results", "evidencia-issue-321");
/** Playwright crea la carpeta al guardar una captura; para un JSON hay que crearla. */
const captura = (nombre: string) => path.join(EVIDENCIA, nombre);
function guardarMedicion(nombre: string, medicion: unknown) {
  // La ruta se calcula a partir de este fichero, no de nada que venga de fuera.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  mkdirSync(EVIDENCIA, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  writeFileSync(captura(nombre), JSON.stringify(medicion, null, 2));
}

const esListado = (url: string | URL) => new URL(String(url)).pathname === "/api/v1/needs";
const esActivar = (url: string | URL) =>
  new URL(String(url)).pathname === "/api/v1/contexts/actions/activate";

/** El contexto activo según el SERVIDOR, no según lo que pinta la barra. */
async function contextoDelServidor(page: Page) {
  const r = await page.request.get("/api/v1/session");
  expect(r.status()).toBe(200);
  return (await r.json()).activeContext as {
    membershipId: string;
    organizationId: string;
    organizationName: string;
    role: string;
  } | null;
}

const chip = (page: Page) => page.getByRole("button", { name: /^Contexto activo:/ });

async function elegirPorLaBarra(page: Page, opcion: string) {
  await chip(page).click();
  await page.getByRole("button", { name: opcion, exact: true }).click();
  await expect(page.locator("dialog")).toHaveCount(0);
}

/**
 * Retiene la ENTREGA de las respuestas que cumplan `cuales`. Devuelve las
 * retenidas —con su cuerpo, ya contestado por el servidor— y cómo soltarlas.
 */
async function retenerEntrega(page: Page, cuales: (url: string) => boolean) {
  const retenidas: Array<{ url: string; cuerpo: string; estado: number; soltar: () => Promise<void> }> = [];
  let activo = true;
  const manejador = async (route: Route) => {
    const url = route.request().url();
    if (!activo || route.request().method() !== "GET" || !cuales(url)) return route.fallback();
    const respuesta = await route.fetch();
    const cuerpo = await respuesta.text();
    retenidas.push({
      url,
      cuerpo,
      estado: respuesta.status(),
      soltar: () => route.fulfill({ response: respuesta, body: cuerpo }).catch(() => undefined),
    });
  };
  await page.route("**/api/v1/**", manejador);
  return {
    retenidas,
    /** Lo que se pida a partir de aquí pasa sin retener. */
    dejarPasar: () => {
      activo = false;
    },
    volverARetener: () => {
      activo = true;
    },
    soltarTodas: async () => {
      const pendientes = retenidas.splice(0);
      for (const r of pendientes) await r.soltar();
      return pendientes;
    },
  };
}

/**
 * Vigila `<main>` desde antes de que exista y apunta si un texto aparece, con
 * el reloj del navegador. Una aserción al final sólo dice cómo quedó; esto dice
 * si en algún momento se vio.
 */
async function vigilarTexto(context: BrowserContext, texto: string) {
  await context.addInitScript((buscado) => {
    const visto: Array<{ t: number; contexto: string }> = [];
    (window as unknown as { __visto: typeof visto }).__visto = visto;
    const mirar = () => {
      const main = document.querySelector("main");
      if (main?.textContent?.includes(buscado)) {
        const barra = document.querySelector('header button[aria-haspopup="dialog"]');
        visto.push({ t: Math.round(performance.now()), contexto: barra?.textContent ?? "" });
      }
    };
    new MutationObserver(mirar).observe(document, { childList: true, subtree: true, characterData: true });
  }, texto);
}
const apariciones = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __visto: Array<{ t: number; contexto: string }> }).__visto,
  );

test.describe("#321 · una respuesta lenta del contexto anterior", () => {
  test("/needs: el listado de la universidad llega con la Secretaría activa y su fila no aparece NUNCA", async ({
    page,
    context,
  }) => {
    await vigilarTexto(context, FRAMBUESA);
    await entrarComo(context, "maria");
    const red = await retenerEntrega(page, esListado);

    await page.goto("/needs", { waitUntil: "domcontentloaded" });
    await expect(chip(page)).toContainText("Universidad Adventista de Chile");
    // La universidad pidió su listado y la respuesta no ha llegado.
    await expect.poll(() => red.retenidas.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(
      red.retenidas.every((r) => r.estado === 200 && r.cuerpo.includes(FRAMBUESA)),
      "lo retenido no es el listado de la universidad: la prueba no mediría nada",
    ).toBe(true);
    const retenidasDeLaUniversidad = red.retenidas.length;

    // Con eso en el aire, María cambia a la Secretaría Técnica.
    red.dejarPasar();
    const listadoNuevo = page.waitForResponse(
      (r) => esListado(r.url()) && r.request().method() === "GET" && r.status() === 200,
    );
    await elegirPorLaBarra(page, "Secretaría Técnica Ñuble, Gestor regional · Operador");
    await expect(chip(page)).toContainText("Secretaría Técnica Ñuble");
    expect(await (await listadoNuevo).text(), "la Secretaría recibió la necesidad de la universidad").not.toContain(
      FRAMBUESA,
    );
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({ path: captura("tardia-1-secretaria-antes-de-la-respuesta-lenta.png") });

    // Y AHORA llega lo de la universidad.
    const soltadas = await red.soltarTodas();
    expect(soltadas.length).toBe(retenidasDeLaUniversidad);
    await page.waitForTimeout(1_500);

    await expect(page.getByText(FRAMBUESA)).toHaveCount(0);
    expect(
      await apariciones(page),
      "la necesidad de la universidad llegó a pintarse en <main> en algún momento",
    ).toEqual([]);
    await expect(chip(page)).toContainText("Secretaría Técnica Ñuble");
    expect(await contextoDelServidor(page)).toMatchObject({ membershipId: M_STN_REGIONAL, organizationId: STN });
    await page.screenshot({ path: captura("tardia-2-secretaria-despues-de-la-respuesta-lenta.png") });
  });

  test("el buscador de la barra no ofrece lo que encontró para el contexto anterior", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });
    const campo = page.getByRole("combobox", { name: "Buscar" });
    await campo.fill("frambuesa");
    const lista = page.getByRole("listbox", { name: "Resultados" });
    await expect(lista.getByText(FRAMBUESA)).toBeVisible();

    const busquedaNueva = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/v1/search" && r.status() === 200,
    );
    await elegirPorLaBarra(page, "Secretaría Técnica Ñuble, Gestor regional · Operador");
    await expect(chip(page)).toContainText("Secretaría Técnica Ñuble");

    // Vuelve al campo: lo escrito sigue, lo encontrado no.
    await campo.focus();
    await expect(campo).toHaveValue("frambuesa");
    await expect(lista.getByText(FRAMBUESA)).toHaveCount(0);
    // Y se volvió a preguntar, ya como Secretaría.
    expect(await (await busquedaNueva).text()).not.toContain(FRAMBUESA);
    await expect(lista.getByText(FRAMBUESA)).toHaveCount(0);
    await page.screenshot({ path: captura("buscador-tras-cambiar-a-secretaria.png") });
  });
});

test.describe("#321 · doble cambio rápido A→B→A", () => {
  test("universidad → Secretaría → universidad sin esperar: barra, datos y servidor dicen lo mismo", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/needs", { waitUntil: "networkidle" });
    await expect(page.getByText(FRAMBUESA).first()).toBeVisible();

    // Lo que la Secretaría pida se retiene: llegará con la universidad de vuelta.
    const red = await retenerEntrega(page, esListado);
    const activaciones: number[] = [];
    page.on("response", (r) => {
      if (esActivar(r.url())) activaciones.push(r.status());
    });

    await elegirPorLaBarra(page, "Secretaría Técnica Ñuble, Gestor regional · Operador");
    await expect.poll(() => red.retenidas.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(red.retenidas.every((r) => !r.cuerpo.includes(FRAMBUESA))).toBe(true);
    red.dejarPasar();
    // De vuelta, sin esperar a que la pantalla de la Secretaría termine de cargar.
    await elegirPorLaBarra(
      page,
      "Universidad Adventista de Chile, Gestor institucional · Universidad",
    );

    await expect(page.getByText(FRAMBUESA).first()).toBeVisible();
    // Llega el listado VACÍO de la Secretaría, con la universidad en pantalla.
    await red.soltarTodas();
    await page.waitForTimeout(1_500);

    expect(activaciones, "alguna activación no respondió 2xx").toEqual([200, 200]);
    const servidor = await contextoDelServidor(page);
    expect(servidor).toMatchObject({ membershipId: M_UNACH_GESTORA, organizationId: UNACH });
    await expect(chip(page)).toContainText(servidor!.organizationName);
    await expect(chip(page)).toContainText("Gestor institucional");
    await expect(
      page.getByText(FRAMBUESA).first(),
      "el listado vacío de la Secretaría pisó el de la universidad",
    ).toBeVisible();
    await expect(page).toHaveURL(/\/needs$/);
    await page.screenshot({ path: captura("ida-y-vuelta-universidad.png") });
  });
});

/**
 * Deja escrito en el servidor cuál fue el último contexto de la persona y
 * devuelve el navegador con una sesión NUEVA y sin contexto: es como se llega
 * tras volver a entrar, y es cuando `SessionContext` auto-activa (B-04).
 */
async function entrarSinContextoTrasUsar(
  page: Page,
  context: BrowserContext,
  quien: Persona,
  membershipId?: string,
) {
  await entrarComo(context, quien);
  const contextos = (await (await page.request.get("/api/v1/contexts")).json()) as Array<{
    membershipId: string;
    organizationId: string;
    role: string;
  }>;
  const elegido = membershipId ? contextos.find((c) => c.membershipId === membershipId) : contextos[0];
  expect(elegido, "la persona no tiene esa membresía").toBeTruthy();
  const r = await page.request.post("/api/v1/contexts/actions/activate", {
    data: { membershipId: elegido!.membershipId },
  });
  expect(r.status(), "no se pudo dejar el último contexto").toBeLessThan(300);
  await context.clearCookies();
  await entrarComo(context, quien, { conContexto: false });
  return elegido!;
}

interface Estado {
  t: number;
  barra: string;
  titulo: string;
  principal: string;
}

/** Apunta cada estado DISTINTO de barra y contenido, con el reloj del navegador. */
async function grabarEstados(context: BrowserContext) {
  await context.addInitScript(() => {
    const estados: Estado[] = [];
    (window as unknown as { __estados: Estado[] }).__estados = estados;
    interface Estado {
      t: number;
      barra: string;
      titulo: string;
      principal: string;
    }
    const mirar = () => {
      const main = document.querySelector("main");
      const barra = document.querySelector('header button[aria-haspopup="dialog"]')?.textContent ?? "";
      const titulo = main?.querySelector("h1")?.textContent ?? "";
      const principal = (main?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
      const ultimo = estados[estados.length - 1];
      if (ultimo && ultimo.barra === barra && ultimo.titulo === titulo && ultimo.principal === principal) return;
      estados.push({ t: Math.round(performance.now()), barra, titulo, principal });
    };
    new MutationObserver(mirar).observe(document, { childList: true, subtree: true, characterData: true });
  });
}
const estadosDe = (page: Page) =>
  page.evaluate(() => (window as unknown as { __estados: Estado[] }).__estados);

function apuntarPeticiones(page: Page) {
  const peticiones: Array<{ t: number; que: string; estado?: number }> = [];
  const t0 = Date.now();
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (!u.pathname.startsWith("/api/v1/")) return;
    peticiones.push({
      t: Date.now() - t0,
      que: `${r.request().method()} ${u.pathname.replace("/api/v1", "")}`,
      estado: r.status(),
    });
  });
  return peticiones;
}

test.describe("#321 · arranque sin contexto: la sesión se auto-activa en el último (B-04)", () => {
  test("/needs: se pide sólo con el contexto ya activo, y no se ve la pantalla de «elige un contexto»", async ({
    page,
    context,
  }, testInfo) => {
    await grabarEstados(context);
    /*
     * Sale como REPRESENTANTE, no como gestora, y es a propósito (H5 del
     * CONTRA de #337). María tiene dos membresías en la UnACh, y desde #337
     * `GET /contexts` las ordena por organización, rol e id: la gestora es la
     * PRIMERA de esa organización. Con ella de «última usada» esta prueba
     * pasaba también con el defecto presente —abrir «la primera membresía de
     * la última organización» daba, por casualidad, la que se había usado—.
     * Con la representante el defecto abre la otra y la aserción de abajo falla.
     */
    const ultimo = await entrarSinContextoTrasUsar(page, context, "maria", M_UNACH_REPRESENTANTE);
    expect(ultimo.role, "la membresía elegida para salir no es la de representante").toBe(
      "representante_empresarial",
    );
    const peticiones = apuntarPeticiones(page);

    await page.goto("/needs", { waitUntil: "networkidle" });
    await expect(chip(page)).toContainText("Universidad Adventista de Chile");
    await expect(page.getByText(FRAMBUESA).first()).toBeVisible();
    await page.waitForLoadState("networkidle");

    const estados = await estadosDe(page);
    const medicion = { peticiones, estados };
    guardarMedicion("arranque-needs-medicion.json", medicion);
    await testInfo.attach("arranque-needs", { body: JSON.stringify(medicion, null, 2), contentType: "application/json" });
    await page.screenshot({ path: captura("arranque-needs-final.png") });

    // El servidor quedó en la organización que se usó por última vez.
    const servidor = await contextoDelServidor(page);
    expect(servidor?.organizationId).toBe(ultimo.organizationId);
    /*
     * Y en la MEMBRESÍA, que es lo que es un contexto (#337).
     *
     * Hasta el 13-10-2026 esto se medía y no se afirmaba: la sesión sólo traía
     * la organización del último contexto (`lastOrganizationId`) y
     * `GET /contexts` mandaba `lastUsed: false` en todas, así que con dos
     * membresías en la misma organización —María en la UnACh— el cliente tomaba
     * la primera de la lista. El 05-10-2026 volvió como representante
     * empresarial habiendo salido como gestora institucional, tres corridas de
     * tres. Ahora el servidor dice cuál fue y la aplicación abre ésa.
     *
     * Los dos sentidos, y qué pasa si esa membresía ya no está vigente, se
     * miden con una persona propia en `auto-activate-last-context.spec.ts`.
     */
    expect(
      { membershipId: servidor?.membershipId, role: servidor?.role },
      "se abrió otra membresía de la misma organización: la persona entra con un rol que no eligió",
    ).toEqual({ membershipId: M_UNACH_REPRESENTANTE, role: "representante_empresarial" });
    await expect(chip(page)).toContainText("Representante empresarial");
    await expect(chip(page)).not.toContainText("Gestor institucional");
    console.log(
      `[medición] última usada: ${ultimo.role} · auto-activada: ${servidor?.role} · ` +
        `GET /needs: ${peticiones.filter((p) => p.que === "GET /needs").length} · ` +
        `GET /session: ${peticiones.filter((p) => p.que === "GET /session").length}`,
    );
    await expect(chip(page)).toContainText(servidor!.organizationName);

    // Se auto-activó una sola vez.
    const activaciones = peticiones.filter((p) => p.que === "POST /contexts/actions/activate");
    expect(activaciones.map((a) => a.estado)).toEqual([200]);

    // El listado se pidió DESPUÉS de activar —se revalida— y ninguno antes:
    // sin contexto no hay nada que pedir.
    const listados = peticiones.filter((p) => p.que === "GET /needs");
    expect(listados.length, "tras auto-activar no se pidió el listado").toBeGreaterThan(0);
    expect(
      listados.filter((l) => l.t < activaciones[0]!.t),
      "se pidió el listado antes de tener contexto",
    ).toEqual([]);
    expect(listados.every((l) => l.estado === 200)).toBe(true);

    // Lo que se VIO: nunca la invitación a elegir contexto a mano mientras la
    // aplicación lo estaba eligiendo sola.
    expect(
      estados.filter((e) => /Elige un contexto/.test(e.principal)),
      "entre la carga y la lista se vio «Elige un contexto…»: parpadeo con una instrucción falsa",
    ).toEqual([]);
  });

  test("lo que la persona escribe mientras la auto-activación está en vuelo no se pierde", async ({
    page,
    context,
  }) => {
    await grabarEstados(context);
    await entrarSinContextoTrasUsar(page, context, "rodrigo");

    // La activación se retiene: el servidor ya la aplicó, la respuesta no llega.
    let soltar!: () => void;
    const puerta = new Promise<void>((r) => (soltar = r));
    let retenida = false;
    await page.route("**/api/v1/contexts/actions/activate", async (route) => {
      const respuesta = await route.fetch();
      retenida = true;
      await puerta;
      await route.fulfill({ response: respuesta });
    });

    await page.goto("/needs/new", { waitUntil: "domcontentloaded" });
    await expect.poll(() => retenida, { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(300);
    await page.screenshot({ path: captura("arranque-new-durante-la-auto-activacion.png") });
    // Se dice lo que está pasando, y el marco ya está: barra y navegación.
    await expect(page.locator("main").getByRole("status")).toHaveText("Abriendo tu último contexto…");
    await expect(page.getByRole("banner")).toBeVisible();

    // ¿Hay algo en lo que escribir DENTRO del contenido en este momento?
    const camposAntes = await page.locator("main").locator("input:visible, textarea:visible").count();
    const ESCRITO = "Texto que empecé a escribir antes de tiempo";
    if (camposAntes > 0) {
      await page.locator("main").locator("input:visible, textarea:visible").first().fill(ESCRITO);
    }

    soltar();
    await expect(chip(page)).toContainText("Agrícola Las Vegas");
    await expect(page.locator("main").locator("input:visible, textarea:visible").first()).toBeVisible();
    await page.screenshot({ path: captura("arranque-new-final.png") });

    // Si antes de activar se ofreció un campo, lo escrito tiene que seguir.
    expect(
      camposAntes === 0 || (await page.locator("main").getByRole("textbox").evaluateAll(
        (campos, t) => campos.some((c) => (c as HTMLInputElement).value === t),
        ESCRITO,
      )),
      `se ofrecieron ${camposAntes} campos antes de activar y lo escrito se perdió al remontar`,
    ).toBe(true);

    const estados = await estadosDe(page);
    guardarMedicion("arranque-new-medicion.json", { camposAntes, estados });
    expect(
      estados.filter((e) => /Elige un contexto/.test(e.principal)),
      "mientras se auto-activaba se vio «Elige un contexto…»",
    ).toEqual([]);
  });
});
