/**
 * La Secretaría Técnica GESTIONA el matching y la empresa lo SIGUE, en un
 * navegador — #352 (la web de #351; decisión del dueño del 13-10-2026, L-214).
 *
 * Tres actores, con sesión, API y RLS de verdad, a 1440 y a 390 px:
 *
 *  · la SECRETARÍA TÉCNICA (un operador de la región de la empresa) llega al
 *    desafío publicado desde su lista de «Desafíos» —la fila dice que gestiona
 *    su matching—, y en la ficha busca, propone, pasa a la lista corta, invita
 *    y descarta. Todo con el teclado (Intro sobre el control enfocado);
 *  · la EMPRESA dueña ve en su ficha quién gestiona y qué ve ella: la lista
 *    corta y el estado de cada invitación, sin buscador ni botones de gestión,
 *    y sin el candidato descartado;
 *  · la UNIVERSIDAD invitada lee el desafío y responde (lo de #343, que aquí
 *    sólo se recorre: la invitación la envió la Secretaría Técnica).
 *
 * Cada acto se contrasta contra la base con `oraculo.ts`: a nombre de quién
 * quedó la fila y qué persona la firmó.
 *
 * LA SIEMBRA. Ninguna organización de la semilla declara región, y la 0095
 * exige que la declaren las dos (D-13.4): la Secretaría Técnica de la semilla
 * NO gestiona nada. Tocar la región de la semilla cambiaría lo que ven otros
 * specs, así que este fichero siembra las suyas —empresa, operador y
 * universidad, con una región de texto único por corrida— y una persona en
 * cada una con el rol de su tipo (I-4, #333). El desafío lo crea, envía y abre
 * la empresa por el API, y lo declara admisible la Secretaría Técnica, también
 * por el API: el camino que pasa por los disparadores de la 0036, la 0081 y la
 * 0082. Las dos capacidades de la universidad se plantan por SQL, como en
 * `m04-invitada.spec.ts`.
 *
 * Todo lo sembrado lleva la MARCA y se retira por ella, en una transacción;
 * después se cuenta lo que quedó y se lanza si no es cero.
 */
import { test, expect, request, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { acunarSid, entrarComo, type Forastera } from "./sesion";
import { consultar, lit, valor } from "./oraculo";
import { sembrarPersona } from "./administracion";
import { analizar, comoTexto } from "./axe";
import { URL_WEB } from "./entorno";
import path from "node:path";

const MARCA = `m352-${Date.now().toString(36)}`;
const REGION = `Región de prueba ${MARCA}`;
const NOMBRE_EMPRESA = `${MARCA} Agrícola del Itata SpA`;
const NOMBRE_OPERADOR = `${MARCA} Secretaría Técnica`;
const NOMBRE_UNIVERSIDAD = `${MARCA} Universidad de prueba`;
const TITULO = `${MARCA} Frío en poscosecha`;
const CAP_INVITADA = `${MARCA} Laboratorio de poscosecha`;
const CAP_DESCARTADA = `${MARCA} Grupo de envases`;
const FUNDAMENTO = "Tienen cámara de frío experimental y ya trabajaron con berries.";
const MOTIVO_DESCARTE = "No trabaja con fruta fresca.";
/** H1 del CONTRA: una capacidad de la PROPIA empresa, a la que la ST la invita. */
const CAP_DE_LA_EMPRESA = `${MARCA} Línea de embalaje propia`;

let empresa: string;
let operador: string;
let universidad: string;
let sesionEmpresa: Forastera;
let sesionST: Forastera;
let sesionUniversidad: Forastera;
let personaST: string;
let capInvitada: string;
let capDescartada: string;
let capDeLaEmpresa: string;
let desafio: string;

/**
 * Las capturas van a `test-results/` (se borra en cada corrida); sólo con
 * `VT_E2E_GUARDAR_EVIDENCIA=1` a la carpeta versionada de la issue: una corrida
 * normal no puede dejar el árbol sucio (ver `contexto-respuestas-tardias`).
 */
const EVIDENCIA =
  process.env.VT_E2E_GUARDAR_EVIDENCIA === "1"
    ? path.join(__dirname, "..", "..", "..", "gobernanza", "evidencia", "issue-352")
    : path.join(__dirname, "..", "test-results", "evidencia-issue-352");
/**
 * La ficha desplaza dentro de su propio contenedor, y `fullPage` no lo ve. Para
 * que la captura enseñe la sección entera se alarga la ventana (mismo ancho:
 * a 390 sigue siendo el diseño móvil), se lleva la sección de matching —o el
 * título— arriba, y se devuelve la ventana a su alto.
 */
async function capturar(page: Page, nombre: string): Promise<void> {
  const ventana = page.viewportSize()!;
  await page.setViewportSize({ width: ventana.width, height: 2400 });
  await page.evaluate(() =>
    (document.getElementById("matching-titulo") ?? document.querySelector("h1"))?.scrollIntoView({ block: "start" }),
  );
  await page.screenshot({ path: path.join(EVIDENCIA, nombre) });
  await page.setViewportSize(ventana);
}

test.describe.configure({ mode: "serial" });

function insertar(sql: string, queEs: string): string {
  const r = consultar(`WITH nueva AS (${sql}) SELECT id FROM nueva`);
  expect(r.ok, `no se pudo crear ${queEs}: ${r.ultima}`).toBe(true);
  expect(r.ultima, `${queEs} no devolvió un id: ${r.todo}`).toMatch(/^[0-9a-f-]{36}$/);
  return r.ultima.trim();
}

const organizacion = (nombre: string, kind: string) =>
  insertar(
    `INSERT INTO organization (legal_name, kind, region) VALUES (${lit(nombre)}, ${lit(kind)}, ${lit(REGION)}) RETURNING id`,
    nombre,
  );

/** Una llamada al API con la sesión de alguien, comprobando el código. */
async function porElApi(quien: Forastera, ruta: string, data: Record<string, unknown>, esperado: number) {
  const api = await request.newContext({
    baseURL: URL_WEB,
    extraHTTPHeaders: { cookie: `vt_sid=${acunarSid(quien)}` },
  });
  try {
    const r = await api.post(`/api/v1${ruta}`, { data });
    expect(r.status(), `${ruta}: ${await r.text()}`).toBe(esperado);
    return (await r.json()) as { id: string };
  } finally {
    await api.dispose();
  }
}

test.beforeAll(async () => {
  empresa = organizacion(NOMBRE_EMPRESA, "empresa");
  operador = organizacion(NOMBRE_OPERADOR, "operador");
  universidad = organizacion(NOMBRE_UNIVERSIDAD, "universidad");
  const representante = sembrarPersona(`${MARCA} Representante Apellido`, {
    organizationId: empresa,
    role: "representante_empresarial",
  });
  const gestora = sembrarPersona(`${MARCA} Gestora Regional`, { organizationId: operador, role: "gestor_regional" });
  const academica = sembrarPersona(`${MARCA} Gestora Institucional`, {
    organizationId: universidad,
    role: "gestor_institucional",
  });
  personaST = gestora.identidad;
  sesionEmpresa = { identityId: representante.identidad, organizationId: empresa, role: "representante_empresarial", nombre: representante.nombre };
  sesionST = { identityId: gestora.identidad, organizationId: operador, role: "gestor_regional", nombre: gestora.nombre };
  sesionUniversidad = { identityId: academica.identidad, organizationId: universidad, role: "gestor_institucional", nombre: academica.nombre };

  const capacidad = (titulo: string) =>
    insertar(
      `INSERT INTO capability (organization_id, subject_type, title, visibility, created_by)
       VALUES (${lit(universidad)}::uuid, 'organizacion', ${lit(titulo)}, 'ecosistema', ${lit(academica.identidad)}::uuid)
       RETURNING id`,
      titulo,
    );
  capInvitada = capacidad(CAP_INVITADA);
  capDescartada = capacidad(CAP_DESCARTADA);
  capDeLaEmpresa = insertar(
    `INSERT INTO capability (organization_id, subject_type, title, visibility, created_by)
     VALUES (${lit(empresa)}::uuid, 'organizacion', ${lit(CAP_DE_LA_EMPRESA)}, 'ecosistema', ${lit(representante.identidad)}::uuid)
     RETURNING id`,
    CAP_DE_LA_EMPRESA,
  );

  // El ciclo del desafío, por el API: crea, envía, admite la ST, abre la empresa.
  desafio = (
    await porElApi(
      sesionEmpresa,
      "/challenges",
      { title: TITULO, objective: "reducir la pérdida de fruta antes del despacho", scope: "packing de Chillán, temporada 2027" },
      201,
    )
  ).id;
  await porElApi(sesionEmpresa, `/challenges/${desafio}/actions/submit`, {}, 200);
  await porElApi(sesionST, `/challenges/${desafio}/actions/review`, { outcome: "admisible" }, 200);
  await porElApi(sesionEmpresa, `/challenges/${desafio}/actions/send-to-matching`, {}, 200);
  expect(valor(`select status from challenge where id = ${lit(desafio)}`), "la partida").toBe("published");
});

const MARCADAS = lit(`${MARCA}%`);
const ORGS = `(select id from organization where legal_name like ${MARCADAS})`;
const PERSONAS = `(select id from person where full_name like ${MARCADAS})`;
const IDENTIDADES = `(select id from vt_identity where person_id in ${PERSONAS})`;

function rastro(): string {
  return valor(
    `select coalesce(nullif(string_agg(tabla || '=' || n, ', ' order by tabla), ''), 'nada') from (
       select 'organization' as tabla, count(*) as n from organization where legal_name like ${MARCADAS}
       union all select 'challenge', count(*) from challenge where organization_id in ${ORGS}
       union all select 'match_candidate', count(*) from match_candidate where organization_id in ${ORGS}
       union all select 'collaboration_invitation', count(*) from collaboration_invitation where organization_id in ${ORGS}
       union all select 'capability', count(*) from capability where title like ${MARCADAS}
       union all select 'audit_event', count(*) from audit_event where organization_id in ${ORGS}
       union all select 'membership', count(*) from membership where organization_id in ${ORGS}
       union all select 'vt_session', count(*) from vt_session where vt_identity_id in ${IDENTIDADES}
       union all select 'vt_identity', count(*) from vt_identity where person_id in ${PERSONAS}
       union all select 'person', count(*) from person where full_name like ${MARCADAS}
     ) q where n > 0`,
  );
}

test.afterAll(() => {
  valor(
    `delete from collaboration_invitation where organization_id in ${ORGS};
     delete from match_candidate where organization_id in ${ORGS};
     delete from challenge_taxonomy where challenge_id in (select id from challenge where organization_id in ${ORGS});
     delete from challenge where organization_id in ${ORGS};
     delete from capability where title like ${MARCADAS};
     delete from audit_event where organization_id in ${ORGS};
     delete from idempotency_record where organization_id in ${ORGS};
     delete from auth_event where vt_identity_id in ${IDENTIDADES} or actor_identity in ${IDENTIDADES};
     delete from vt_session where vt_identity_id in ${IDENTIDADES};
     delete from membership where organization_id in ${ORGS} or vt_identity_id in ${IDENTIDADES};
     delete from vt_identity where person_id in ${PERSONAS};
     delete from person where full_name like ${MARCADAS};
     delete from organization where legal_name like ${MARCADAS};
     select 'retirado';`,
  );
  const quedan = rastro();
  if (quedan !== "nada") throw new Error(`m04-secretaria-tecnica dejó filas en la base (marca ${MARCA}): ${quedan}`);
});

/** axe, tal cual: el criterio de #352 es «sin violaciones», no «sin graves». */
async function sinInfracciones(page: Page, donde: string): Promise<void> {
  const infracciones = await analizar(page);
  expect(infracciones.map((v) => `${v.impact} · ${v.id}`), comoTexto(donde, infracciones)).toEqual([]);
}

const desbordamiento = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Alto y ancho del control en pantalla, en px. */
async function medida(control: Locator): Promise<{ alto: number; ancho: number }> {
  await control.scrollIntoViewIfNeeded();
  const caja = await control.boundingBox();
  expect(caja, "el control no tiene caja: no está en pantalla").not.toBeNull();
  return { alto: caja!.height, ancho: caja!.width };
}

async function midenTactil(controles: Locator[]): Promise<void> {
  for (const control of controles) {
    const { alto, ancho } = await medida(control);
    const nombre = (await control.textContent())?.trim() || (await control.getAttribute("id")) || "?";
    expect(alto, `«${nombre}» mide ${alto} px de alto a 390 px`).toBeGreaterThanOrEqual(44);
    expect(ancho, `«${nombre}» mide ${ancho} px de ancho a 390 px`).toBeGreaterThanOrEqual(44);
  }
}

/** Activa un control con el TECLADO: foco y Intro. */
async function conTeclado(control: Locator): Promise<void> {
  await control.focus();
  await expect(control).toBeFocused();
  await control.press("Enter");
}

const seccionDeMatching = (page: Page) => page.getByRole("region", { name: "Quién puede ayudar" });
const filaDe = (page: Page, capacidad: string) =>
  page.locator('[data-testid^="cand-"]').filter({ hasText: capacidad });

async function abrir(browser: Browser, quien: Forastera, ancho: number): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: ancho === 390 ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
  await entrarComo(ctx, quien);
  return { ctx, page: await ctx.newPage() };
}

/** Lo que guardó la base de un candidato: estado, de quién es y quién lo firmó. */
const candidatoEnLaBase = (capacidad: string) =>
  valor(
    `select status || '|' || organization_id::text || '|' || created_by::text || '|' || coalesce(shortlisted_by::text, '-')
       from match_candidate where challenge_id = ${lit(desafio)} and capability_id = ${lit(capacidad)}`,
  );

test.describe("M04 · la Secretaría Técnica gestiona el matching, la empresa lo sigue (#352) — 1440", () => {
  test("la Secretaría Técnica llega desde «Desafíos», busca, propone, pasa a lista corta e invita, con el teclado", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const { ctx, page } = await abrir(browser, sesionST, 1440);
    try {
      // El camino: su lista de desafíos dice cuál gestiona.
      await page.goto("/challenges", { waitUntil: "networkidle" });
      const fila = page.getByRole("table", { name: "Desafíos", exact: true }).getByRole("row").filter({ hasText: TITULO });
      await expect(fila).toContainText(`Presentado por ${NOMBRE_EMPRESA}`);
      await expect(fila).toContainText("Tu organización gestiona su matching");
      await capturar(page, "1440-secretaria-tecnica-desafios.png");
      await conTeclado(fila.getByRole("link", { name: TITULO }));
      await expect(page).toHaveURL((url) => url.pathname === `/challenges/${desafio}`);
      await page.waitForLoadState("networkidle");

      // Arriba lo dice, con un enlace real a la herramienta.
      const aviso = page.getByText(/Lo ves porque/);
      await expect(aviso).toContainText("Contenido de sólo lectura.");
      await expect(aviso).toContainText(`${NOMBRE_OPERADOR} gestiona su matching`);
      await conTeclado(aviso.getByRole("link", { name: "Quién puede ayudar" }));
      await expect(page).toHaveURL(/#matching-titulo$/);
      // H3 del CONTRA: el foco va al título de destino, no se queda en <body>.
      await expect(page.locator("#matching-titulo")).toBeFocused();
      // Y el ciclo ya no dice que «lo que sigue» es de la empresa.
      await expect(page.getByText(/Su matching lo gestiona tu organización/)).toBeVisible();
      await expect(page.getByText(/Lo que sigue es de/)).toHaveCount(0);

      const seccion = seccionDeMatching(page);
      await expect(seccion).toContainText("Tu organización gestiona el matching de este desafío.");
      await expect(seccion).toContainText(`queda a nombre de ${NOMBRE_EMPRESA}, que ve la lista corta y el estado de cada invitación`);
      // Financiamiento y proyectos son de la dueña.
      await expect(page.getByRole("heading", { name: "Con qué se podría financiar" })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Proyectos" })).toHaveCount(0);
      await sinInfracciones(page, "ficha de la Secretaría Técnica, sin candidatos");

      // Buscar (Intro en el campo envía), proponer con fundamento.
      await page.locator("#match-buscar").fill(CAP_INVITADA);
      await page.locator("#match-buscar").press("Enter");
      const compatible = seccion.getByRole("listitem").filter({ hasText: CAP_INVITADA });
      await conTeclado(compatible.getByRole("button", { name: "Proponer como candidata" }));
      await compatible.getByLabel("Por qué esta capacidad sirve").fill(FUNDAMENTO);
      await conTeclado(compatible.getByRole("button", { name: "Proponer", exact: true }));
      const candidato = filaDe(page, CAP_INVITADA);
      await expect(candidato).toContainText(FUNDAMENTO);

      // Lista corta y, sólo entonces, invitar (RF-004).
      await conTeclado(candidato.getByRole("button", { name: "Pasar a lista corta" }));
      await expect(candidato).toContainText("en lista corta desde");
      await conTeclado(candidato.getByRole("button", { name: "Invitar a colaborar" }));
      await expect(page.getByRole("status").filter({ hasText: "Invitación enviada." })).toBeVisible();
      await expect(candidato).toContainText("invitación enviada");
      await expect(candidato).toContainText("La responde la organización invitada");

      // El oráculo: de la EMPRESA, firmado por la persona de la ST.
      expect(candidatoEnLaBase(capInvitada)).toBe(`en_shortlist|${empresa}|${personaST}|${personaST}`);
      expect(
        valor(
          `select status || '|' || organization_id::text || '|' || invited_organization_id::text || '|' || sent_by::text
             from collaboration_invitation where challenge_id = ${lit(desafio)}`,
        ),
      ).toBe(`enviada|${empresa}|${universidad}|${personaST}`);
      await sinInfracciones(page, "ficha de la Secretaría Técnica, con la invitación enviada");
      await capturar(page, "1440-secretaria-tecnica-ficha.png");
    } finally {
      await ctx.close();
    }
  });

  test("la empresa ve quién gestiona y su lista corta con el estado de la invitación, sin herramientas", async ({ browser }) => {
    const { ctx, page } = await abrir(browser, sesionEmpresa, 1440);
    try {
      // H2 del CONTRA: abrir la ficha en lectura no escribe nada.
      const escrituras: string[] = [];
      page.on("request", (r) => {
        if (r.url().includes("/api/v1/") && r.method() !== "GET") escrituras.push(`${r.method()} ${new URL(r.url()).pathname}`);
      });
      await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      expect(escrituras, "la ficha en lectura escribió al abrir").toEqual([]);
      const seccion = seccionDeMatching(page);
      await expect(seccion).toContainText(
        "Quién gestiona: la Secretaría Técnica de la región busca capacidades para este desafío, decide la lista corta e invita.",
      );
      await expect(seccion).toContainText("Qué ves: la lista corta y el estado de cada invitación.");
      const lista = seccion.getByRole("list", { name: "Lista corta del desafío" });
      await expect(filaDe(page, CAP_INVITADA)).toContainText("invitación enviada");
      await expect(lista.getByRole("listitem")).toHaveCount(1);
      await expect(page.locator("#match-buscar")).toHaveCount(0);
      await expect(seccion.getByRole("button")).toHaveCount(0);
      await sinInfracciones(page, "ficha de la empresa, lista corta en lectura");
      await capturar(page, "1440-empresa-ficha.png");
    } finally {
      await ctx.close();
    }
  });

  test("la universidad invitada lo encuentra en «Mi trabajo» y lee su invitación, sin el matching de la empresa", async ({
    browser,
  }) => {
    const { ctx, page } = await abrir(browser, sesionUniversidad, 1440);
    try {
      await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
      const pendiente = page.getByRole("listitem").filter({ hasText: TITULO });
      await expect(pendiente).toContainText("Invitación a colaborar");
      await conTeclado(pendiente.getByRole("link", { name: TITULO }));
      await expect(page).toHaveURL((url) => url.pathname === `/challenges/${desafio}`);
      await page.waitForLoadState("networkidle");
      const bloque = page.getByRole("region", { name: "La invitación de tu organización" });
      await expect(bloque).toContainText("Por responder");
      await expect(bloque).toContainText(CAP_INVITADA);
      await expect(seccionDeMatching(page)).toHaveCount(0);
      await sinInfracciones(page, "ficha de la universidad invitada");
      await capturar(page, "1440-universidad-ficha.png");
    } finally {
      await ctx.close();
    }
  });
});

test.describe("M04 · #352, H1 del CONTRA: la empresa invitada por la ST responde COMO INVITADA — 1440", () => {
  test("la ST invita a la propia empresa; la empresa responde desde su lectura; la base y las dos pantallas dicen que respondió la invitada", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const candidato = (
      await porElApi(
        sesionST,
        `/challenges/${desafio}/candidates`,
        { capabilityId: capDeLaEmpresa, origin: "manual", rationale: FUNDAMENTO },
        201,
      )
    ).id;
    await porElApi(sesionST, `/match-candidates/${candidato}/actions/shortlist`, {}, 200);
    await porElApi(sesionST, `/match-candidates/${candidato}/actions/invite`, {}, 201);

    const { ctx, page } = await abrir(browser, sesionEmpresa, 1440);
    try {
      await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const fila = filaDe(page, CAP_DE_LA_EMPRESA);
      await expect(fila).toContainText("Esta invitación es para tu organización: la respondes tú.");
      await conTeclado(fila.getByRole("button", { name: "Aceptar la invitación" }));
      await expect
        .poll(
          () =>
            valor(
              `select status || '|' || coalesce(responded_side, '-') from collaboration_invitation
                where challenge_id = ${lit(desafio)} and invited_organization_id = ${lit(empresa)}`,
            ),
          { timeout: 15_000 },
        )
        .toBe("aceptada|invitada");
      await expect(fila).toContainText("invitación aceptada, respondida por la organización invitada");
      await expect(fila).not.toContainText(/anotada por quien invita/);
      await sinInfracciones(page, "ficha de la empresa, tras responder la invitación a sí misma");
    } finally {
      await ctx.close();
    }
    const st = await abrir(browser, sesionST, 1440);
    try {
      await st.page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const fila = filaDe(st.page, CAP_DE_LA_EMPRESA);
      await expect(fila).toContainText("invitación aceptada, respondida por la organización invitada");
      await expect(fila).not.toContainText(/anotada por quien invita/);
      await expect(fila.getByRole("button")).toHaveCount(0);
    } finally {
      await st.ctx.close();
    }
  });
});

test.describe("M04 · la Secretaría Técnica gestiona el matching, la empresa lo sigue (#352) — 390", () => {
  test("la Secretaría Técnica propone y descarta: objetivos de 44 px y sin desbordar", async ({ browser }) => {
    test.setTimeout(120_000);
    const { ctx, page } = await abrir(browser, sesionST, 390);
    try {
      await page.goto("/challenges", { waitUntil: "networkidle" });
      const fila = page.getByRole("row").filter({ hasText: TITULO });
      await expect(fila).toContainText("Tu organización gestiona su matching");
      await fila.getByRole("link", { name: TITULO }).click();
      await expect(page).toHaveURL((url) => url.pathname === `/challenges/${desafio}`);
      await page.waitForLoadState("networkidle");
      expect(await desbordamiento(page), "la ficha desborda a 390 px").toBeLessThanOrEqual(0);

      // H3 del CONTRA: a 390 el enlace deja el título a la vista Y con el foco.
      await conTeclado(page.getByText(/Lo ves porque/).getByRole("link", { name: "Quién puede ayudar" }));
      await expect(page.locator("#matching-titulo")).toBeFocused();
      await expect(page.locator("#matching-titulo")).toBeInViewport();

      const seccion = seccionDeMatching(page);
      await page.locator("#match-buscar").fill(CAP_DESCARTADA);
      const buscar = seccion.getByRole("button", { name: "Buscar", exact: true });
      await midenTactil([buscar]);
      await buscar.click();
      const compatible = seccion.getByRole("listitem").filter({ hasText: CAP_DESCARTADA });
      const proponerComo = compatible.getByRole("button", { name: "Proponer como candidata" });
      await midenTactil([proponerComo]);
      await proponerComo.click();
      await compatible.getByLabel("Por qué esta capacidad sirve").fill(FUNDAMENTO);
      const proponer = compatible.getByRole("button", { name: "Proponer", exact: true });
      await midenTactil([proponer]);
      await proponer.click();

      const candidato = filaDe(page, CAP_DESCARTADA);
      const pasar = candidato.getByRole("button", { name: "Pasar a lista corta" });
      const descartar = candidato.getByRole("button", { name: "Descartar", exact: true });
      await midenTactil([pasar, descartar]);
      // La fila de la invitada, en lista corta, no tiene botones: sólo texto.
      await descartar.click();
      await candidato.getByLabel("Por qué se descarta").fill(MOTIVO_DESCARTE);
      const confirmar = candidato.getByRole("button", { name: "Descartar este candidato" });
      await midenTactil([confirmar, candidato.getByRole("button", { name: "Dejarlo como está" })]);
      await confirmar.click();
      await expect(candidato).toContainText(MOTIVO_DESCARTE);
      expect(candidatoEnLaBase(capDescartada)).toBe(`descartado|${empresa}|${personaST}|-`);
      expect(await desbordamiento(page), "la ficha desborda a 390 px tras actuar").toBeLessThanOrEqual(0);
      await sinInfracciones(page, "ficha de la Secretaría Técnica a 390 px");
      await capturar(page, "390-secretaria-tecnica-ficha.png");
    } finally {
      await ctx.close();
    }
  });

  test("la empresa: la lista corta en lectura, sin el descartado y sin desbordar", async ({ browser }) => {
    const { ctx, page } = await abrir(browser, sesionEmpresa, 390);
    try {
      await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const seccion = seccionDeMatching(page);
      await expect(filaDe(page, CAP_INVITADA)).toContainText("invitación enviada");
      // El descartado existe en la base y la empresa no lo ve en su ficha (#352).
      expect(candidatoEnLaBase(capDescartada).startsWith("descartado|")).toBe(true);
      await expect(seccion).not.toContainText(CAP_DESCARTADA);
      await expect(seccion).not.toContainText(MOTIVO_DESCARTE);
      await expect(seccion.getByRole("button")).toHaveCount(0);
      expect(await desbordamiento(page), "la ficha desborda a 390 px").toBeLessThanOrEqual(0);
      await sinInfracciones(page, "ficha de la empresa a 390 px");
      await capturar(page, "390-empresa-ficha.png");
    } finally {
      await ctx.close();
    }
  });

  test("la universidad acepta a 390 px; la empresa y la Secretaría Técnica lo leen, con de qué lado vino", async ({ browser }) => {
    test.setTimeout(120_000);
    const uni = await abrir(browser, sesionUniversidad, 390);
    try {
      await uni.page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const bloque = uni.page.getByRole("region", { name: "La invitación de tu organización" });
      const aceptar = bloque.getByRole("button", { name: "Aceptar la invitación" });
      await midenTactil([aceptar]);
      expect(await desbordamiento(uni.page), "la ficha de la invitada desborda a 390 px").toBeLessThanOrEqual(0);
      await sinInfracciones(uni.page, "ficha de la universidad a 390 px");
      await capturar(uni.page, "390-universidad-ficha.png");
      await aceptar.click();
      await expect
        .poll(
          () =>
            valor(
              `select status || '|' || coalesce(responded_side, '-') from collaboration_invitation where challenge_id = ${lit(desafio)}`,
            ),
          { timeout: 15_000 },
        )
        .toBe("aceptada|invitada");
    } finally {
      await uni.ctx.close();
    }

    for (const [quien, ancho] of [
      [sesionEmpresa, 390],
      [sesionST, 1440],
    ] as const) {
      const { ctx, page } = await abrir(browser, quien, ancho);
      try {
        await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
        await expect(filaDe(page, CAP_INVITADA)).toContainText(
          "invitación aceptada, respondida por la organización invitada",
        );
      } finally {
        await ctx.close();
      }
    }
  });

  test("H3: la empresa, con un 403 o un 404 al leer su lista corta, lee qué pasó y qué hacer, sin «Reintentar»", async ({
    browser,
  }) => {
    for (const [codigo, frase] of [
      [403, "Tu rol en esta organización no puede ver la lista corta de este desafío."],
      [404, "La lista corta de este desafío ya no está disponible para tu organización."],
    ] as const) {
      const { ctx, page } = await abrir(browser, sesionEmpresa, 390);
      try {
        await page.route("**/api/v1/challenges/*/candidates", (r) =>
          r.fulfill({
            status: codigo,
            contentType: "application/json",
            body: JSON.stringify({ error: { code: "X", message: "SELECT * FROM match_candidate" } }),
          }),
        );
        await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
        const seccion = seccionDeMatching(page);
        await expect(seccion).toContainText(frase);
        await expect(seccion).not.toContainText("SELECT");
        await expect(seccion.getByRole("button", { name: /reintentar/i })).toHaveCount(0);
        await sinInfracciones(page, `ficha de la empresa con un ${codigo} en la lista corta`);
      } finally {
        await ctx.close();
      }
    }
  });
});

test.describe("M04 · #368: la Secretaría Técnica ve vencida la invitación que envió y la vuelve a enviar — 1440", () => {
  test("vencido el plazo, al abrir el matching la invitación queda «vencida» y se ofrece «Invitar de nuevo»; la empresa la lee vencida", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const CAP_VENCIDA = `${MARCA} Grupo de logística en frío`;
    const capVencida = insertar(
      `INSERT INTO capability (organization_id, subject_type, title, visibility)
       VALUES (${lit(universidad)}::uuid, 'organizacion', ${lit(CAP_VENCIDA)}, 'ecosistema')
       RETURNING id`,
      CAP_VENCIDA,
    );
    // La Secretaría Técnica propone, pone en lista corta e invita, por el API.
    const candidato = (
      await porElApi(
        sesionST,
        `/challenges/${desafio}/candidates`,
        { capabilityId: capVencida, origin: "manual", rationale: FUNDAMENTO },
        201,
      )
    ).id;
    await porElApi(sesionST, `/match-candidates/${candidato}/actions/shortlist`, {}, 200);
    const invitacion = (await porElApi(sesionST, `/match-candidates/${candidato}/actions/invite`, {}, 201)).id;
    // Nadie responde en catorce días: el reloj, adelantado en la base (por las
    // rutas una invitación no nace vencida).
    expect(
      valor(
        `with vencida as (
           update collaboration_invitation set sent_at = now() - interval '15 days', expires_at = now() - interval '1 day'
            where id = ${lit(invitacion)} returning status)
         select status from vencida`,
      ),
    ).toBe("enviada");

    const { ctx, page } = await abrir(browser, sesionST, 1440);
    try {
      await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const fila = filaDe(page, CAP_VENCIDA);
      await expect(fila).toContainText("invitación vencida");
      const deNuevo = fila.getByRole("button", { name: "Invitar de nuevo" });
      await expect(deNuevo).toBeVisible();
      // La base: la materializó la pantalla de la ST al abrir; el resto, como se envió.
      expect(
        valor(
          `select status || '|' || organization_id::text || '|' || sent_by::text from collaboration_invitation where id = ${lit(invitacion)}`,
        ),
      ).toBe(`expirada|${empresa}|${personaST}`);
      await sinInfracciones(page, "ficha de la Secretaría Técnica con una invitación vencida");
      await conTeclado(deNuevo);
      await expect(page.getByRole("status").filter({ hasText: "Nueva invitación enviada." })).toBeVisible();
      await expect(fila).toContainText("invitación enviada");
    } finally {
      await ctx.close();
    }

    // La empresa lee la vencida como vencida (y la nueva como enviada) sin escribir nada al abrir.
    const emp = await abrir(browser, sesionEmpresa, 1440);
    try {
      const escrituras: string[] = [];
      emp.page.on("request", (r) => {
        if (r.url().includes("/api/v1/") && r.method() !== "GET") escrituras.push(`${r.method()} ${new URL(r.url()).pathname}`);
      });
      await emp.page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      expect(escrituras, "la ficha en lectura escribió al abrir").toEqual([]);
      await expect(filaDe(emp.page, CAP_VENCIDA)).toContainText("invitación enviada");
      expect(
        valor(
          `select string_agg(status, ',' order by sent_at) from collaboration_invitation where candidate_id = ${lit(candidato)}`,
        ),
      ).toBe("expirada,enviada");
    } finally {
      await emp.ctx.close();
    }
  });
});
