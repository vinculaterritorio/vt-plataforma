/**
 * Una UNIVERSIDAD lee la necesidad CONVERTIDA de una empresa de su región, en
 * un navegador — #329 (la web de #327, migraciones 0092 y 0093).
 *
 * El defecto: `/needs` y `/needs/[id]` estaban hechas para una sola situación,
 * «la necesidad es de mi organización». Desde #327 el API le sirve a una
 * universidad las convertidas de las empresas de su misma región, y esas
 * pantallas las habrían mostrado como propias: sin decir de quién eran, con
 * «solo tu organización» al lado, y con el formulario, el asistente de IA y la
 * conversión ofrecidos sobre texto ajeno.
 *
 * Las pruebas de componente montan lista y ficha con datos inventados. Aquí se
 * recorre con sesión, API y RLS de verdad:
 *
 *  · la UNIVERSIDAD lista la convertida de la empresa: la fila dice de qué
 *    organización es, con texto; el borrador de la misma empresa NO aparece;
 *  · abre la ficha: sólo lectura —sin edición, sin asistente de IA, sin
 *    conversión, sin historial— y sin pedirle al API nada de eso; sus
 *    documentos se listan y se descargan, sin subir ni borrar (concilio del
 *    13-10-2026, D1), y del texto original dice que aquí no se muestra (D2,
 *    interina: el API manda `originalText: null` a quien lee por región);
 *  · la EMPRESA, dueña, ve la misma fila como suya;
 *  · la base queda como estaba: nadie escribió la necesidad ni llamó a la IA.
 *
 * Cada cosa se contrasta contra la base con `oraculo.ts`: preguntarle al API si
 * hizo lo que dijo es un oráculo circular.
 *
 * LA SIEMBRA. La semilla local (`db/seed-dev.sql`) no declara región en ninguna
 * organización, y la regla de la 0092 exige que la declaren LAS DOS y que sea
 * la misma. Tocar la región de las organizaciones de la semilla cambiaría lo
 * que ven los demás specs (un fallo a medias la dejaría puesta), así que este
 * fichero siembra las suyas: una empresa y una universidad con la misma región,
 * de texto único por corrida, una persona en cada una con el rol de su tipo
 * (I-4, #333), y dos necesidades de la empresa. Las necesidades NO se insertan
 * por SQL: las registra y convierte la empresa por el API, con su sesión, que
 * es el camino que pasa por los disparadores y sella lo que haya que sellar.
 *
 * Revisada el mismo día tras la segunda ronda del concilio (D1 y D2); sigue sin
 * ejecutarse.
 *
 * ESCRITA EL 13-10-2026 Y NO EJECUTADA: quien la escribió tenía prohibido
 * correr `pnpm e2e` (otra sesión usaba los puertos 3100/3101). Lo que se
 * contrastó leyendo, y sólo eso:
 *  · `entrarComo`, `acunarSid` y `Forastera` (`sesion.ts`); `consultar`, `valor`
 *    y `lit` (`oraculo.ts`); `sembrarPersona` (`administracion.ts`); `analizar`
 *    y `comoTexto` (`axe.ts`) existen con las firmas que aquí se usan;
 *  · `INSERT INTO organization (legal_name, kind, region)` es el que usa
 *    `apps/api/src/pruebas/partida-de-region.ts`, y el orden de borrado es el
 *    de su `limpiar`; la limpieza y el rastro buscan por la MARCA, no por ids,
 *    y el rastro cuenta también `file_asset`, `vt_session` y `vt_identity`;
 *  · los textos que se esperan son los que la pantalla pinta hoy.
 * NO se contrastó contra un navegador: selectores, tiempos de espera, que el
 * API acepte el alta y la conversión tal como van escritas y que la limpieza
 * no tropiece con una clave foránea siguen sin medir. La primera corrida lo
 * dice. Está en `testMatch`, así que `playwright test --list` lo colecciona.
 */
import { test, expect, request, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { acunarSid, entrarComo, type Forastera } from "./sesion";
import { consultar, lit, valor } from "./oraculo";
import { sembrarPersona, type Sembrada } from "./administracion";
import { analizar, comoTexto } from "./axe";
import { URL_WEB } from "./entorno";

const MARCA = `n329-${Date.now().toString(36)}`;
/** Texto libre y único: sólo estas dos organizaciones comparten esta región. */
const REGION = `Región de prueba ${MARCA}`;
const NOMBRE_EMPRESA = `${MARCA} Agrícola del Itata SpA`;
const NOMBRE_UNIVERSIDAD = `${MARCA} Universidad de prueba`;
const TITULO_CONVERTIDA = `${MARCA} pérdida de fruta en poscosecha`;
const TITULO_BORRADOR = `${MARCA} borrador que no debe verse`;
const DESCRIPCION = "Se pierde fruta por falta de frío entre el predio y el packing.";
const NOMBRE_DOCUMENTO = `${MARCA}-antecedentes.txt`;
const TEXTO_DOCUMENTO = "Antecedentes de la necesidad: volumen anual.";

let empresa: string;
let universidad: string;
let creadora: Sembrada;
let lectora: Sembrada;
let sesionEmpresa: Forastera;
let sesionUniversidad: Forastera;
let convertida: string;
let borrador: string;
/** Lo que la base decía de la convertida antes de que nadie la mirase. */
let huellaAntes: string;

function insertar(sql: string, queEs: string): string {
  const r = consultar(`WITH nueva AS (${sql}) SELECT id FROM nueva`);
  expect(r.ok, `no se pudo crear ${queEs}: ${r.ultima}`).toBe(true);
  expect(r.ultima, `${queEs} no devolvió un id: ${r.todo}`).toMatch(/^[0-9a-f-]{36}$/);
  return r.ultima.trim();
}

/** Versión, estado y fecha de la necesidad: si alguien la escribe, cambia. */
const huellaDe = (id: string) =>
  valor(`select version || '|' || status || '|' || updated_at from need where id = ${lit(id)}`);

/** Cuántas interacciones de IA tiene registradas una organización. */
const interaccionesDeIa = (org: string) =>
  valor(`select count(*)::text from ai_interaction where organization_id = ${lit(org)}`);

async function crearPorElApi(api: APIRequestContext, titulo: string): Promise<string> {
  // Calidad en origen: communeCut + sectorCode obligatorios al alta.
  const alta = await api.post("/api/v1/needs", {
    data: {
      title: titulo,
      description: DESCRIPCION,
      communeCut: "16101",
      territory: "Chillán",
      sectorCode: "medioambiente",
    },
  });
  expect(alta.status(), `alta de «${titulo}»: ${await alta.text()}`).toBe(201);
  return ((await alta.json()) as { id: string }).id;
}

test.beforeAll(async () => {
  empresa = insertar(
    `INSERT INTO organization (legal_name, kind, region)
     VALUES (${lit(NOMBRE_EMPRESA)}, 'empresa', ${lit(REGION)}) RETURNING id`,
    "la empresa",
  );
  universidad = insertar(
    `INSERT INTO organization (legal_name, kind, region)
     VALUES (${lit(NOMBRE_UNIVERSIDAD)}, 'universidad', ${lit(REGION)}) RETURNING id`,
    "la universidad",
  );
  // Rol y tipo atados (I-4): representante en la empresa, gestora en la universidad.
  creadora = sembrarPersona(`${MARCA} Creadora Apellido`, {
    organizationId: empresa,
    role: "representante_empresarial",
  });
  lectora = sembrarPersona(`${MARCA} Lectora Apellido`, {
    organizationId: universidad,
    role: "gestor_institucional",
  });
  sesionEmpresa = {
    identityId: creadora.identidad,
    organizationId: empresa,
    role: "representante_empresarial",
    nombre: creadora.nombre,
  };
  sesionUniversidad = {
    identityId: lectora.identidad,
    organizationId: universidad,
    role: "gestor_institucional",
    nombre: lectora.nombre,
  };

  // La empresa registra dos necesidades y convierte una, por el API y con su sesión.
  const api = await request.newContext({
    baseURL: URL_WEB,
    extraHTTPHeaders: { cookie: `vt_sid=${acunarSid(sesionEmpresa)}` },
  });
  try {
    borrador = await crearPorElApi(api, TITULO_BORRADOR);
    convertida = await crearPorElApi(api, TITULO_CONVERTIDA);
    // Un documento, adjuntado por la dueña antes de convertir: es lo que la
    // universidad tiene que poder listar y descargar, y no subir ni borrar.
    const adjunto = await api.post(`/api/v1/needs/${convertida}/documents`, {
      data: {
        fileName: NOMBRE_DOCUMENTO,
        mimeType: "text/plain",
        contentBase64: Buffer.from(TEXTO_DOCUMENTO, "utf8").toString("base64"),
      },
    });
    expect(adjunto.status(), `adjunto: ${await adjunto.text()}`).toBe(201);
    const conversion = await api.post(`/api/v1/needs/${convertida}/actions/convert`, {
      data: {
        title: `${MARCA} desafío`,
        objective: "reducir la pérdida de fruta",
        scope: "packing, temporada 2027",
      },
    });
    expect(conversion.status(), `conversión: ${await conversion.text()}`).toBe(201);
  } finally {
    await api.dispose();
  }

  expect(valor(`select status from need where id = ${lit(convertida)}`), "la partida").toBe("converted");
  expect(valor(`select status from need where id = ${lit(borrador)}`), "la partida").toBe("draft");
  // Las dos declaran la MISMA región: sin eso la 0092 no abre nada.
  expect(
    valor(
      `select count(distinct region)::text || '/' || count(*)::text from organization
        where id in (${lit(empresa)}, ${lit(universidad)}) and region is not null`,
    ),
    "las dos organizaciones no comparten una región declarada",
  ).toBe("1/2");
  huellaAntes = huellaDe(convertida);
});

/*
 * TODO LO SEMBRADO SE ENCUENTRA POR LA MARCA, no por los ids que guardó este
 * fichero (H3 del CONTRA, 13-10-2026). Con ids, un fallo entre los dos INSERT
 * del `beforeAll` dejaba la empresa creada y la limpieza se saltaba entera,
 * porque `universidad` seguía sin valor. Las dos organizaciones llevan la marca
 * en `legal_name` y las dos personas en `full_name`; de ahí cuelga lo demás.
 * Son subconsultas de SQL escritas aquí: no entra ningún valor de fuera salvo
 * la marca, que es de este fichero y va escapada con `lit`.
 */
const MARCADAS = lit(`${MARCA}%`);
const ORGS = `(select id from organization where legal_name like ${MARCADAS})`;
const PERSONAS = `(select id from person where full_name like ${MARCADAS})`;
const IDENTIDADES = `(select id from vt_identity where person_id in ${PERSONAS})`;

/** Lo que este fichero dejó en la base, tabla por tabla; «nada» si nada. */
function rastro(): string {
  return valor(
    `select coalesce(nullif(string_agg(tabla || '=' || n, ', ' order by tabla), ''), 'nada') from (
       select 'organization' as tabla, count(*) as n from organization where legal_name like ${MARCADAS}
       union all select 'need', count(*) from need where organization_id in ${ORGS}
       union all select 'challenge', count(*) from challenge where organization_id in ${ORGS}
       union all select 'file_asset', count(*) from file_asset where organization_id in ${ORGS}
       union all select 'audit_event', count(*) from audit_event where organization_id in ${ORGS}
       union all select 'membership', count(*) from membership where organization_id in ${ORGS}
       union all select 'vt_session', count(*) from vt_session where vt_identity_id in ${IDENTIDADES}
       union all select 'vt_identity', count(*) from vt_identity where person_id in ${PERSONAS}
       union all select 'person', count(*) from person where full_name like ${MARCADAS}
     ) q where n > 0`,
  );
}

/**
 * LIMPIEZA SIN RASTRO, mismo molde que `m04-invitada.spec.ts`: todo en UN
 * `psql -c` —una transacción: o se va entero o no se toca nada—, con `valor`,
 * que lanza con el error de la base; después se CUENTA lo que quedó y se lanza
 * si no es cero. El orden es el de `limpiar` en
 * `apps/api/src/pruebas/partida-de-region.ts`. Sólo borra lo que lleva la marca
 * de esta corrida, en la base de la suite; la semilla no se toca.
 *
 * Corre SIEMPRE, también si el `beforeAll` falló a medias: no depende de
 * ninguna variable de este fichero, sólo de la marca.
 */
test.afterAll(() => {
  valor(
    `delete from ai_suggestion where organization_id in ${ORGS};
     delete from ai_interaction where organization_id in ${ORGS};
     delete from field_origin where organization_id in ${ORGS};
     delete from file_asset where organization_id in ${ORGS};
     delete from challenge where organization_id in ${ORGS};
     delete from need where organization_id in ${ORGS};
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
  if (quedan !== "nada") {
    throw new Error(`needs-ajena-en-su-region dejó filas en la base (marca ${MARCA}): ${quedan}`);
  }
});

/** Todo lo que la página le pide al API mientras dura lo que se le pase. */
function vigilarElApi(page: Page): { pedidas: string[]; fallidas: string[] } {
  const pedidas: string[] = [];
  const fallidas: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/v1")) pedidas.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  page.on("response", (r) => {
    if (r.url().includes("/api/v1") && r.status() >= 400) {
      fallidas.push(`${r.status()} ${r.request().method()} ${r.url()}`);
    }
  });
  return { pedidas, fallidas };
}

/** Cuánto se sale el documento por la derecha; 0 o menos es que no desborda. */
const desbordamiento = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * ¿Está el control a la vista y sin nada encima? Se pregunta qué elemento hay
 * en su centro: si es él o algo suyo, se puede pulsar; si es otro, lo tapa.
 */
/** Qué hay encima del centro del control: `null` si nada. Dice QUÉ lo tapa, no sólo que algo lo tapa. */
async function quienTapa(control: Locator): Promise<string | null> {
  // Al CENTRO de la ventana, no al borde: bajo 768 px la navegación es una barra
  // fija abajo y el contenido reserva su alto con `padding-bottom`. Llevado sólo
  // «hasta que se vea», el control queda justo debajo de la barra y la sonda
  // mide la barra. Si el contenido no reservara ese hueco, el último control
  // seguiría tapado también así, que es el defecto que esto vigila.
  await control.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
  return control.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return "sin tamaño";
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const encima = document.elementFromPoint(x, y);
    if (encima === el || el.contains(encima)) return null;
    if (!encima) return `fuera de la ventana (centro en ${Math.round(x)},${Math.round(y)}; ventana ${window.innerWidth}x${window.innerHeight})`;
    const e = encima as HTMLElement;
    return `${e.tagName.toLowerCase()}#${e.id}.${String(e.className).slice(0, 60)} «${(e.innerText || "").trim().slice(0, 40)}» position=${getComputedStyle(e).position}`;
  });
}

async function estaDespejado(control: Locator): Promise<boolean> {
  return (await quienTapa(control)) === null;
}

/*
 * OBJETIVOS TÁCTILES — qué exige la regla, y dónde (H2 del CONTRA, 13-10-2026).
 *
 *   bajo 768 px  → 44 px (CLAUDE.md, «Accesibilidad»). Vale también para un
 *     `Button size="compact"`: `compact` en el botón sólo cambia la letra; el
 *     alto es `min-height: var(--vt-density-control)`, y `tokens.css` fija ese
 *     token en 44 px bajo 768 px para las dos densidades («la densidad compact
 *     no existe en móvil»). Si a 390 midiera menos, es un defecto del producto.
 *   desde 768 px → 24 px, el mínimo de WCAG 2.2 AA (2.5.8). Ahí un botón
 *     compacto mide 32 o 40 px según la densidad, y exigirle 44 sería pedir lo
 *     que la regla no pide.
 */
const TACTIL_EN_MOVIL = 44;
const DESTINO_MINIMO_AA = 24;

/** La fila de la tabla de necesidades que lleva ese título. */
const filaDe = (page: Page, titulo: string) =>
  page.getByRole("table", { name: "Necesidades" }).getByRole("row").filter({ hasText: titulo });

/** Lo que la ficha de una necesidad ajena ofrece —leer y descargar— y lo que no. */
async function esSoloLectura(page: Page): Promise<void> {
  // Edición; y de documentos, ni subir ni borrar.
  await expect(page.getByRole("textbox", { name: "Título" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: /Descripción/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /guardar|adjuntar|subir|quitar|eliminar|borrar/i })).toHaveCount(0);
  // Asistente de IA: ni el paso, ni su botón, ni «Aplicar».
  await expect(page.getByText(/Paso 1|Paso 2|Paso 3/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /asistente|aplicar|descartar/i })).toHaveCount(0);
  // Conversión, y el desafío que nació de ella.
  await expect(page.getByRole("button", { name: /convert/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /continuar en el desafío/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Historial" })).toHaveCount(0);
  // Dentro del bloque de lectura lo ÚNICO accionable es la descarga (D1).
  const bloque = page.getByRole("region", { name: "Lo que se registró" });
  await expect(bloque).toBeVisible();
  await expect(bloque.getByRole("heading", { name: "Documentos" })).toBeVisible();
  await expect(bloque.getByRole("button", { name: `Descargar ${NOMBRE_DOCUMENTO}` })).toBeVisible();
  await expect(bloque.locator("button")).toHaveCount(1);
  await expect(bloque.locator('a, input, textarea, select, [tabindex], input[type="file"]')).toHaveCount(0);
  // D2: el texto original llega nulo, y la ficha dice que aquí no se muestra.
  await expect(bloque).toContainText("Aquí no se muestra el texto con el que se registró la necesidad.");
}

test.describe("#329 · una universidad lee la necesidad convertida de una empresa de su región", () => {
  test("el listado dice de qué organización es cada fila, con texto, y no la presenta como propia", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await entrarComo(context, sesionUniversidad);
    const { fallidas } = vigilarElApi(page);
    await page.goto("/needs", { waitUntil: "networkidle" });

    // La bajada dice quién ve qué, y ya no «todas las de {organización}».
    const cabecera = page.locator("header").filter({ has: page.getByRole("heading", { level: 1, name: "Necesidades" }) });
    await expect(cabecera).toContainText("Cada fila dice de qué organización es");
    await expect(cabecera).not.toContainText("Se ven sólo dentro de la organización");

    const fila = filaDe(page, TITULO_CONVERTIDA);
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText(NOMBRE_EMPRESA);
    await expect(fila).toContainText("Otra organización");
    await expect(fila).toContainText("sólo lectura");
    await expect(fila).not.toContainText("Tu organización");
    await expect(fila).toContainText("Su organización; desde la tuya se lee sin poder cambiarla");
    await expect(fila).not.toContainText("solo tu organización");

    // El borrador de la misma empresa no llega: sólo desde `converted`.
    await expect(filaDe(page, TITULO_BORRADOR)).toHaveCount(0);

    // El recuento no se presenta como de la universidad.
    await expect(page.getByText(/necesidad(es)?, contando las de otras organizaciones/)).toBeVisible();
    await expect(page.getByText(/necesidades registradas/i)).toHaveCount(0);
    // Una universidad no registra necesidades (I-4).
    await expect(page.getByRole("link", { name: /Registrar/ })).toHaveCount(0);

    expect(fallidas, "el listado pidió algo que el API le negó").toEqual([]);
    const infracciones = await analizar(page);
    expect(infracciones, comoTexto("/needs (universidad, 1440)", infracciones)).toEqual([]);
  });

  test("la ficha es sólo lectura: sin edición, sin IA ni conversión; sus documentos se descargan y no se suben, y no pide al API lo que no muestra", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await entrarComo(context, sesionUniversidad);
    await page.goto("/needs", { waitUntil: "networkidle" });

    const { pedidas, fallidas } = vigilarElApi(page);
    // Se llega con el teclado: el título de la fila es un enlace real.
    const enlace = filaDe(page, TITULO_CONVERTIDA).getByRole("link", { name: TITULO_CONVERTIDA });
    await enlace.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL((url) => url.pathname === `/needs/${convertida}`);
    await page.waitForLoadState("networkidle");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(TITULO_CONVERTIDA);
    const cabecera = page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) });
    await expect(cabecera).toContainText("Sólo lectura.");
    await expect(cabecera).toContainText(`La registró ${NOMBRE_EMPRESA}.`);
    await expect(cabecera).toContainText(`Desde ${NOMBRE_UNIVERSIDAD} se puede leer; no se puede modificar.`);
    await expect(cabecera).toContainText("Sus documentos se pueden descargar.");
    await expect(cabecera).not.toContainText("Guardar no publica");
    // Se lee entera.
    await expect(page.getByRole("region", { name: "Lo que se registró" })).toContainText(DESCRIPCION);

    await esSoloLectura(page);

    // El API le mandó el texto original nulo: se afirma el valor, no sólo la pantalla.
    const leida = await page.request.get(`/api/v1/needs/${convertida}`);
    expect(leida.status()).toBe(200);
    const cuerpo = (await leida.json()) as { originalText: unknown; fieldOrigins: unknown };
    expect(cuerpo.originalText, "originalText para quien lee por región").toBeNull();
    expect(cuerpo.fieldOrigins, "fieldOrigins para quien lee por región").toEqual({});

    // La descarga funciona, con el teclado, y trae los bytes de la dueña.
    const boton = page.getByRole("button", { name: `Descargar ${NOMBRE_DOCUMENTO}` });
    await boton.focus();
    const [bytes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/needs/${convertida}/documents/`) && r.url().endsWith("/content")),
      page.keyboard.press("Enter"),
    ]);
    expect(bytes.status(), "descarga del documento ajeno").toBe(200);

    // Subir no: la pantalla no lo ofrece y el API lo niega igual.
    const intruso = await page.request.post(`/api/v1/needs/${convertida}/documents`, {
      data: { fileName: `${MARCA}-intruso.txt`, mimeType: "text/plain", contentBase64: "eA==" },
    });
    expect(intruso.status(), "subir un documento a una necesidad ajena").toBe(404);
    expect(
      valor(`select count(*)::text from file_asset where need_id = ${lit(convertida)}`),
      "la necesidad ajena tiene más documentos que el de su dueña",
    ).toBe("1");

    // Lo que no se muestra tampoco se pide. Los documentos sí: sólo por GET.
    const prohibidas = pedidas.filter(
      (p) =>
        p.includes("/suggestions") ||
        p.includes("/audit") ||
        p.includes("structure-with-ai") ||
        p.includes("/challenges") ||
        !p.startsWith("GET "),
    );
    expect(prohibidas, "la ficha ajena pidió lo que no muestra, o escribió").toEqual([]);
    expect(fallidas, "la ficha ajena pidió algo que el API le negó").toEqual([]);

    const infracciones = await analizar(page);
    expect(infracciones, comoTexto("/needs/[id] (universidad, 1440)", infracciones)).toEqual([]);
  });

  test("a 390 px: la tarjeta de la fila dice de quién es, nada desborda, y la ficha sigue siendo sólo lectura", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await entrarComo(context, sesionUniversidad);
    await page.goto("/needs", { waitUntil: "networkidle" });

    const fila = filaDe(page, TITULO_CONVERTIDA);
    await expect(fila).toContainText(NOMBRE_EMPRESA);
    await expect(fila).toContainText("Otra organización");
    await expect(fila).toContainText("sólo lectura");
    // El destino táctil del título: al menos 44 px de alto bajo 768.
    const caja = await fila.getByRole("link", { name: TITULO_CONVERTIDA }).boundingBox();
    expect(caja?.height ?? 0, "alto del enlace de título en móvil").toBeGreaterThanOrEqual(TACTIL_EN_MOVIL);
    const desborda = () => desbordamiento(page);
    expect(await desborda(), "desbordamiento horizontal en /needs a 390").toBeLessThanOrEqual(0);
    let infracciones = await analizar(page);
    expect(infracciones, comoTexto("/needs (universidad, 390)", infracciones)).toEqual([]);

    await page.goto(`/needs/${convertida}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(TITULO_CONVERTIDA);
    await esSoloLectura(page);
    // El botón de descarga es `size="compact"`, y aun así bajo 768 px tiene que
    // dar 44: su alto sale de `--vt-density-control` (ver TACTIL_EN_MOVIL).
    const botonDeDescarga = page.getByRole("button", { name: `Descargar ${NOMBRE_DOCUMENTO}` });
    const descarga = await botonDeDescarga.boundingBox();
    expect(descarga?.height ?? 0, "alto del botón de descarga en móvil").toBeGreaterThanOrEqual(TACTIL_EN_MOVIL);
    expect(await quienTapa(botonDeDescarga), "el botón de descarga queda tapado a 390").toBeNull();
    expect(await desborda(), "desbordamiento horizontal en la ficha a 390").toBeLessThanOrEqual(0);
    infracciones = await analizar(page);
    expect(infracciones, comoTexto("/needs/[id] (universidad, 390)", infracciones)).toEqual([]);
  });

  test("a 1024 px: la tabla de seis columnas no desborda ni tapa sus controles, y la ficha tampoco", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await entrarComo(context, sesionUniversidad);
    await page.goto("/needs", { waitUntil: "networkidle" });

    // Seis columnas desde #329 («Organización» es la nueva), todas a la vista.
    const tabla = page.getByRole("table", { name: "Necesidades" });
    const cabeceras = tabla.getByRole("columnheader");
    await expect(cabeceras).toHaveCount(6);
    await expect(cabeceras).toContainText([
      "Título",
      "Organización",
      "Estado",
      "Territorio",
      "Actualizado",
      "Quién puede verlo",
    ]);
    for (let i = 0; i < 6; i += 1) await expect(cabeceras.nth(i)).toBeVisible();

    // No desborda: ni el documento ni la tabla se salen del ancho de la ventana.
    expect(await desbordamiento(page), "desbordamiento horizontal en /needs a 1024").toBeLessThanOrEqual(0);
    const cajaDeTabla = await tabla.boundingBox();
    expect(cajaDeTabla, "la tabla no tiene caja").not.toBeNull();
    expect(cajaDeTabla!.x, "la tabla empieza fuera de la ventana").toBeGreaterThanOrEqual(0);
    expect(cajaDeTabla!.x + cajaDeTabla!.width, "la tabla se sale por la derecha a 1024").toBeLessThanOrEqual(1024);

    // No tapa controles: los cinco botones de ordenar y el enlace de la fila
    // siguen a la vista, sin nada encima y con el destino mínimo de AA.
    const ordenar = tabla.locator("thead").getByRole("button");
    await expect(ordenar).toHaveCount(5);
    for (let i = 0; i < 5; i += 1) {
      const boton = ordenar.nth(i);
      const rotulo = (await boton.textContent())?.trim() ?? `cabecera ${i}`;
      expect(await estaDespejado(boton), `el botón «${rotulo}» queda tapado a 1024`).toBe(true);
      const caja = await boton.boundingBox();
      expect(caja?.height ?? 0, `alto del botón «${rotulo}»`).toBeGreaterThanOrEqual(DESTINO_MINIMO_AA);
      expect((caja?.x ?? 0) + (caja?.width ?? 0), `el botón «${rotulo}» se sale por la derecha`).toBeLessThanOrEqual(1024);
    }
    const fila = filaDe(page, TITULO_CONVERTIDA);
    const enlace = fila.getByRole("link", { name: TITULO_CONVERTIDA });
    expect(await estaDespejado(enlace), "el enlace de la fila queda tapado a 1024").toBe(true);
    // La celda nueva se lee entera: nombre y rótulo, sin recortar.
    const celda = fila.getByRole("cell").nth(1);
    await expect(celda).toContainText(NOMBRE_EMPRESA);
    await expect(celda).toContainText("Otra organización · sólo lectura");
    expect(
      await celda.evaluate((el) => el.scrollWidth - el.clientWidth),
      "la celda «Organización» recorta su contenido a 1024",
    ).toBeLessThanOrEqual(0);
    // Los filtros de la barra tampoco quedan tapados por la tabla.
    const filtroTodas = page.getByRole("button", { name: "Todas", exact: true });
    expect(await estaDespejado(filtroTodas), "el filtro «Todas» queda tapado a 1024").toBe(true);

    let infracciones = await analizar(page);
    expect(infracciones, comoTexto("/needs (universidad, 1024)", infracciones)).toEqual([]);

    // La ficha, al mismo ancho.
    await page.goto(`/needs/${convertida}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toContainText(TITULO_CONVERTIDA);
    await esSoloLectura(page);
    expect(await desbordamiento(page), "desbordamiento horizontal en la ficha a 1024").toBeLessThanOrEqual(0);
    const botonDeDescarga = page.getByRole("button", { name: `Descargar ${NOMBRE_DOCUMENTO}` });
    expect(await estaDespejado(botonDeDescarga), "el botón de descarga queda tapado a 1024").toBe(true);
    // Desde 768 px la regla pide el mínimo de AA, no los 44 del móvil.
    const descarga = await botonDeDescarga.boundingBox();
    expect(descarga?.height ?? 0, "alto del botón de descarga a 1024").toBeGreaterThanOrEqual(DESTINO_MINIMO_AA);
    infracciones = await analizar(page);
    expect(infracciones, comoTexto("/needs/[id] (universidad, 1024)", infracciones)).toEqual([]);
  });

  test("la universidad no abre lo que no lista: el borrador de la empresa es «no disponible»", async ({
    page,
    context,
  }) => {
    await entrarComo(context, sesionUniversidad);
    await page.goto(`/needs/${borrador}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "Necesidad no disponible" })).toBeVisible();
    await expect(page.getByText(TITULO_BORRADOR)).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Título" })).toHaveCount(0);
  });

  test("para la dueña no cambia: ve sus dos necesidades como suyas", async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await entrarComo(context, sesionEmpresa);
    await page.goto("/needs", { waitUntil: "networkidle" });

    for (const titulo of [TITULO_CONVERTIDA, TITULO_BORRADOR]) {
      const fila = filaDe(page, titulo);
      await expect(fila).toContainText(NOMBRE_EMPRESA);
      await expect(fila).toContainText("Tu organización");
      await expect(fila).not.toContainText("Otra organización");
    }
    // Todas propias: el recuento no habla de otras organizaciones.
    await expect(page.getByText(/contando las de otras organizaciones/)).toHaveCount(0);

    // Y su borrador se sigue trabajando: el formulario está.
    await page.goto(`/needs/${borrador}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("textbox", { name: "Título" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar borrador" })).toBeVisible();
  });

  test("después de todo, la base dice que nadie escribió la necesidad ni llamó a la IA desde la universidad", () => {
    expect(huellaDe(convertida), "la necesidad convertida cambió").toBe(huellaAntes);
    expect(interaccionesDeIa(universidad), "la universidad tiene interacciones de IA").toBe("0");
    expect(
      valor(
        `select count(*)::text from audit_event
          where subject_id::text = ${lit(convertida)} and actor_identity::text = ${lit(lectora.identidad)}`,
      ),
      "la lectora dejó eventos de negocio sobre la necesidad ajena",
    ).toBe("0");
  });
});
