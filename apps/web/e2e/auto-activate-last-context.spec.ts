/**
 * B-04 y #337, en el navegador: al volver a entrar se abre la última MEMBRESÍA
 * que la persona usó, y si ésa ya no está vigente no se abre ninguna.
 *
 * ─── QUÉ HABÍA AQUÍ, Y POR QUÉ NO CORRÍA ───────────────────────────────────
 * Dos pruebas llegadas con origin/main el 08-09-2026. Estaban en NO_CORREN
 * (`src/__tests__/specs-declarados.test.ts`) por dos motivos:
 *
 *   1. Mandaban la cookie inventada `vt_sid=mock-session-user-1`, que el
 *      almacén de sesiones rechaza por forma: respondía 401 y creían medir la
 *      pantalla. SEGUÍA SIENDO CIERTO.
 *   2. «La mitad servidor de B-04 no está cableada: nadie escribe ni lee
 *      `last_organization_id`». DEJÓ DE SERLO hace semanas: `fijarContexto`
 *      (`apps/api/src/auth/session.store.ts`) escribe la memoria en cada
 *      activación, `GET /session` la devuelve, y lo mide
 *      `apps/api/src/b04-ultimo-contexto-http.test.ts`.
 *
 * Además no podían fallar: todo lo que importaba iba dentro de un `if` sin
 * `else` —con `console.warn` en la otra rama— y detrás de un
 * `test.skip(!process.env.RUN_B04_E2E)`. Y lo único que afirmaban era el
 * defecto de #337: que el contexto abierto fuera de la última ORGANIZACIÓN.
 *
 * ─── QUÉ MIDE AHORA ────────────────────────────────────────────────────────
 * Sobre una sesión real (`sesion.ts`), el API real y la base como oráculo
 * (`oraculo.ts`), con una persona de esta prueba que tiene DOS membresías
 * activas en la MISMA organización —gestora institucional y representante
 * empresarial de la UnACh, como la María que midió #321—:
 *
 *   · sale con una y vuelve con ESA, en los dos sentidos. Con uno solo, el
 *     defecto pasaba la mitad de las veces por el orden de la lista;
 *   · revocada la que usó, no se abre ninguna —tampoco la otra de la misma
 *     organización—, «Abriendo tu último contexto…» no se llega a decir, y la
 *     pantalla dice qué pasó y qué hacer;
 *   · quien nunca activó un contexto elige, sin aviso;
 *   · quien llegó CON un contexto y lo pierde a mitad de sesión no pasa sola a
 *     otro, aunque el servidor ofrezca un «último» disponible que usó en otra
 *     sesión: se le dice qué pasó y elige (H2 del CONTRA de #337).
 *
 * La persona es propia de la prueba y no María, por dos razones: revocar una
 * membresía del corpus tumbaría a los specs que entran como ella si esto
 * muriera a mitad, y la «última membresía» de María la mueven todos los specs
 * que cambian de contexto.
 *
 * Lo mismo por HTTP, sin navegador: `apps/api/src/ultima-membresia-http.test.ts`.
 * Con promesas controladas: `src/__tests__/ultimo-contexto.test.tsx`.
 */
import path from "node:path";
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { entrarComo, SEMILLA, type Forastera } from "./sesion";
import { URL_WEB } from "./entorno";
import { valor, lit } from "./oraculo";
import { sembrarPersona, retirarSinRastro, type Sembrada } from "./administracion";
import { analizar, comoTexto } from "./axe";

const UNACH = SEMILLA.maria.organizationId;
const NOMBRE_UNACH = "Universidad Adventista de Chile";
const MARCA = `b04-${Date.now().toString(36)}`;
const ABRIENDO = "Abriendo tu último contexto";

/*
 * Capturas a `test-results/` (sin versionar). Sólo con
 * `VT_E2E_GUARDAR_EVIDENCIA=1` van a la carpeta versionada de la issue: una
 * corrida normal no puede dejar el árbol sucio (ver `contexto-respuestas-tardias`).
 */
const EVIDENCIA =
  process.env.VT_E2E_GUARDAR_EVIDENCIA === "1"
    ? path.join(__dirname, "..", "..", "..", "gobernanza", "evidencia", "issue-337")
    : path.join(__dirname, "..", "test-results", "evidencia-issue-337");
const captura = (nombre: string) => path.join(EVIDENCIA, nombre);

interface Membresia {
  id: string;
  role: string;
  /** Como la rotula el chip de la barra y el selector. */
  etiqueta: string;
}

let persona: Sembrada;
let quien: Forastera;
let gestora: Membresia;
let representante: Membresia;

/**
 * La segunda membresía de la MISMA persona en la MISMA organización.
 *
 * Desde la 0085 (#333, interina I-4) cada tipo de organización da un solo rol,
 * así que dos membresías en la misma organización sólo existen como filas
 * ANTERIORES a la regla —producción tiene—, y la base ya no deja insertarlas.
 * Mismas cuatro sentencias en un `psql -c`, una transacción, que
 * `sembrarConRolAnteriorALaRegla` en `administracion.ts`; aquélla crea además
 * la persona, y aquí hace falta que sea la misma.
 */
function segundaMembresiaAnteriorALaRegla(identidad: string, organizationId: string, role: string): string {
  return valor(
    `alter table membership disable trigger membership_rol_corresponde_al_tipo;
     create temp table _segunda_membresia on commit drop as
       with nueva as (
         insert into membership (vt_identity_id, organization_id, role, status)
         values (${lit(identidad)}, ${lit(organizationId)}, ${lit(role)}, 'active') returning id
       ) select id from nueva;
     alter table membership enable trigger membership_rol_corresponde_al_tipo;
     select id from _segunda_membresia;`,
  );
}

const estadoDe = (membresia: string) => valor(`select status from membership where id = ${lit(membresia)}`);

/** Borra la memoria de último contexto de la persona: como si nunca hubiera entrado. */
const olvidar = () =>
  valor(
    `with tocadas as (
       update membership set last_organization_id = null, last_used_at = null
        where vt_identity_id = ${lit(persona.identidad)} returning 1
     ) select count(*)::text from tocadas`,
  );

const chip = (page: Page) => page.getByRole("button", { name: /^Contexto activo:/ });
const chipSinContexto = (page: Page) =>
  page.getByRole("button", { name: /Todavía no has elegido un contexto de trabajo/ });
/** Por el texto y no sólo por el papel: Next también pinta un `role="alert"` suyo. */
const aviso = (page: Page, titulo: string) => page.getByRole("alert").filter({ hasText: titulo });

/** El contexto activo según el SERVIDOR, no según lo que pinta la barra. */
async function contextoDelServidor(page: Page) {
  const r = await page.request.get("/api/v1/session");
  expect(r.status()).toBe(200);
  return (await r.json()).activeContext as { membershipId: string; role: string } | null;
}

/** Lo que el servidor le dice a una sesión que acaba de llegar, antes de abrir nada. */
async function loQueDiceElServidor(page: Page) {
  const sesion = (await (await page.request.get("/api/v1/session")).json()) as {
    activeContext: unknown;
    lastMembershipId: string | null;
    lastMembershipAvailable: boolean;
  };
  const contextos = (await (await page.request.get("/api/v1/contexts")).json()) as Array<{
    membershipId: string;
    organizationId: string;
    lastUsed: boolean;
  }>;
  return { sesion, contextos, marcadas: contextos.filter((c) => c.lastUsed).map((c) => c.membershipId) };
}

/**
 * Entra, activa esa membresía por el API —es lo que deja escrita la última— y
 * vuelve a entrar con una sesión NUEVA y sin contexto: así se llega tras
 * ingresar otra vez, y es cuando la aplicación abre sola el último (B-04).
 */
async function salirHabiendoUsado(page: Page, context: BrowserContext, membershipId: string) {
  await context.clearCookies();
  await entrarComo(context, quien, { conContexto: false });
  const r = await page.request.post("/api/v1/contexts/actions/activate", { data: { membershipId } });
  expect(r.status(), "no se pudo dejar escrita la última membresía").toBe(200);
  await context.clearCookies();
  await entrarComo(context, quien, { conContexto: false });
}

/** Las activaciones que manda el NAVEGADOR (no las de `page.request`): cuál y con qué resultado. */
function apuntarActivaciones(page: Page) {
  const activaciones: Array<{ membershipId: string; estado: number }> = [];
  page.on("response", (r) => {
    if (new URL(r.url()).pathname !== "/api/v1/contexts/actions/activate") return;
    const cuerpo = r.request().postDataJSON() as { membershipId?: string } | null;
    activaciones.push({ membershipId: cuerpo?.membershipId ?? "", estado: r.status() });
  });
  return activaciones;
}

/**
 * Vigila `<main>` desde antes de que exista y apunta si un texto aparece. Una
 * aserción al final sólo dice cómo quedó; esto dice si en algún momento se vio.
 *
 * UN VIGÍA QUE SÓLO SE USA PARA AFIRMAR «NUNCA» NO PRUEBA NADA (H6 del CONTRA
 * de #337): una lista vacía sale igual si el texto no se pintó que si el vigía
 * no ve —el selector de `<main>` cambió, el guion no se inyectó, el texto se
 * reescribió—. Por eso los casos «vuelve como…» lo usan al revés: ahí el texto
 * SÍ tiene que verse, y se exige que el vigía lo haya apuntado. Si ese control
 * se pone rojo, los «nunca» de los demás casos dejaron de medir.
 */
async function vigilarTexto(context: BrowserContext, texto: string) {
  await context.addInitScript((buscado) => {
    const visto: number[] = [];
    (window as unknown as { __visto: number[] }).__visto = visto;
    const mirar = () => {
      if (document.querySelector("main")?.textContent?.includes(buscado)) {
        visto.push(Math.round(performance.now()));
      }
    };
    new MutationObserver(mirar).observe(document, { childList: true, subtree: true, characterData: true });
  }, texto);
}
const apariciones = (page: Page) =>
  page.evaluate(() => (window as unknown as { __visto: number[] }).__visto);

test.beforeAll(() => {
  persona = sembrarPersona(`${MARCA} Dos Roles`, { organizationId: UNACH, role: "gestor_institucional" });
  // #469: el botón del diálogo nombra rol · tipo de organización.
  gestora = {
    id: persona.membresia,
    role: "gestor_institucional",
    etiqueta: "Gestor institucional · Universidad",
  };
  representante = {
    id: segundaMembresiaAnteriorALaRegla(persona.identidad, UNACH, "representante_empresarial"),
    role: "representante_empresarial",
    etiqueta: "Representante empresarial · Universidad",
  };
  quien = { identityId: persona.identidad, organizationId: UNACH, nombre: persona.nombre };

  // El caso tiene que existir: dos membresías ACTIVAS en la misma organización.
  expect(
    valor(
      `select count(*)::text from active_membership
        where vt_identity_id = ${lit(persona.identidad)} and organization_id = ${lit(UNACH)}`,
    ),
    "sin dos membresías activas en la misma organización este spec no mide nada",
  ).toBe("2");
});

/*
 * S2 del CONTRA de #337. La persona de este spec ENTRA y activa contextos, así
 * que la bitácora tiene filas suyas. Con `retirarSembradas` —de mejor esfuerzo,
 * y callada— el borrado de su identidad chocaba con esas filas y nadie lo
 * decía: quedaba en la base, con su identidad y sus eventos, a la vista de los
 * specs que corren después. `retirarSinRastro` borra antes lo que cuelga de
 * ella, y LANZA si queda algo: este `afterAll` falla si el spec deja rastro.
 */
test.afterAll(() => {
  retirarSinRastro(persona);
});

test.describe("#337 · quien nunca activó un contexto", () => {
  test("elige: la aplicación no abre ninguno por ella ni le avisa de nada", async ({ page, context }) => {
    olvidar();
    await vigilarTexto(context, ABRIENDO);
    await entrarComo(context, quien, { conContexto: false });
    const { sesion, marcadas } = await loQueDiceElServidor(page);
    expect(sesion.lastMembershipId).toBeNull();
    expect(sesion.lastMembershipAvailable).toBe(false);
    expect(marcadas).toEqual([]);

    const activaciones = apuntarActivaciones(page);
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    await expect(chipSinContexto(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Aún no tienes un contexto activo" })).toBeVisible();
    expect(activaciones, "abrió un contexto que nadie eligió").toEqual([]);
    expect(await apariciones(page), "anunció que abría un último contexto que no existe").toEqual([]);
    await expect(aviso(page, "Tu último contexto ya no está disponible")).toHaveCount(0);
    await expect(aviso(page, "No pudimos abrir tu último contexto")).toHaveCount(0);
    expect(await contextoDelServidor(page)).toBeNull();
  });
});

test.describe("#337 · con dos membresías en la misma organización se vuelve a la que se usó", () => {
  // Función y no constante: las membresías se siembran en `beforeAll`.
  const sentidos = () => [
    { usada: gestora, otra: representante },
    { usada: representante, otra: gestora },
  ];

  for (const indice of [0, 1] as const) {
    const rotulo = indice === 0 ? "gestora institucional" : "representante empresarial";
    test(`salió como ${rotulo}: vuelve como ${rotulo}`, async ({ page, context }) => {
      const { usada, otra } = sentidos()[indice]!;
      await salirHabiendoUsado(page, context, usada.id);

      // Antes de abrir nada: el servidor dice CUÁL fue, y marca sólo ésa.
      const { sesion, contextos, marcadas } = await loQueDiceElServidor(page);
      expect(sesion.activeContext, "la sesión de vuelta no debía traer contexto").toBeNull();
      expect(sesion.lastMembershipId).toBe(usada.id);
      expect(sesion.lastMembershipAvailable).toBe(true);
      expect(marcadas).toEqual([usada.id]);
      expect(
        contextos.filter((c) => c.organizationId === UNACH).map((c) => c.membershipId).sort(),
        "las dos membresías tenían que estar entre las opciones",
      ).toEqual([usada.id, otra.id].sort());

      // El mismo vigía que en los casos «nunca», aquí donde SÍ debe verse.
      await vigilarTexto(context, ABRIENDO);
      const activaciones = apuntarActivaciones(page);
      await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

      await expect(chip(page)).toContainText(NOMBRE_UNACH);
      await expect(chip(page)).toContainText(usada.etiqueta);
      await expect(chip(page)).not.toContainText(otra.etiqueta);
      // Control positivo del vigía: mientras se abría, la pantalla lo dijo, y
      // el vigía lo apuntó. Sin esto, un `[]` en los otros casos no dice nada.
      expect(
        (await apariciones(page)).length,
        "se abrió el último contexto y el vigía no vio «Abriendo tu último contexto…»: " +
          "o la pantalla ya no lo dice, o el vigía dejó de ver y los «nunca» de este spec no miden",
      ).toBeGreaterThan(0);
      // La barra puede decir una cosa y el servidor otra: se le pregunta a él.
      expect(await contextoDelServidor(page)).toMatchObject({ membershipId: usada.id, role: usada.role });
      // UNA activación, y de ESA membresía: ni la otra, ni las dos.
      expect(activaciones).toEqual([{ membershipId: usada.id, estado: 200 }]);
      await expect(aviso(page, "Tu último contexto ya no está disponible")).toHaveCount(0);
      await page.screenshot({ path: captura(`vuelve-como-${usada.role}.png`) });
    });
  }
});

test.describe("#337 · si la última membresía ya no está vigente no se abre ninguna", () => {
  test("revocada la que usó: ni ésa ni la otra de la misma organización; lo dice y deja elegir", async ({
    page,
    context,
  }) => {
    await salirHabiendoUsado(page, context, gestora.id);
    valor(
      `with tocadas as (update membership set status = 'revoked' where id = ${lit(gestora.id)} returning 1)
       select count(*)::text from tocadas`,
    );
    expect(estadoDe(gestora.id), "la membresía no quedó revocada: el fixture no hizo nada").toBe("revoked");

    try {
      // El servidor la RECUERDA y no la ofrece; la otra sigue ahí, sin marca.
      const { sesion, contextos, marcadas } = await loQueDiceElServidor(page);
      expect(sesion.lastMembershipId).toBe(gestora.id);
      expect(sesion.lastMembershipAvailable).toBe(false);
      expect(contextos.map((c) => c.membershipId)).toEqual([representante.id]);
      expect(marcadas, "marcó la otra membresía de la misma organización como la última usada").toEqual([]);

      await vigilarTexto(context, ABRIENDO);
      const activaciones = apuntarActivaciones(page);
      await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

      // Qué pasó y qué hacer.
      const noDisponible = aviso(page, "Tu último contexto ya no está disponible");
      await expect(noDisponible).toBeVisible();
      await expect(noDisponible).toContainText("ya no está vigente");
      await expect(noDisponible).toContainText("no abrimos ningún contexto por ti");
      await expect(noDisponible).toContainText("Elige con cuál quieres trabajar ahora");
      await expect(noDisponible).not.toContainText(/VT_|membership|[0-9a-f]{8}-[0-9a-f]{4}/i);
      // El aviso va ANTES del h1 de la página: su título no es un encabezado,
      // y el primero que encuentra quien navega por encabezados es el de la pantalla.
      await expect(noDisponible.getByRole("heading")).toHaveCount(0);
      expect(
        await page.locator("main").getByRole("heading").first().evaluate((h) => h.tagName),
        "hay un encabezado por delante del h1 de la página",
      ).toBe("H1");
      await page.screenshot({ path: captura("revocada-aviso.png") });

      // No se abrió nada: ni en la barra, ni en el servidor, ni se intentó.
      await expect(chipSinContexto(page)).toBeVisible();
      await expect(chip(page)).toHaveCount(0);
      expect(activaciones, "abrió un contexto que la persona no eligió").toEqual([]);
      expect(await contextoDelServidor(page)).toBeNull();
      expect(
        await apariciones(page),
        "dijo «Abriendo tu último contexto…» y no abrió ninguno: la frase era falsa",
      ).toEqual([]);

      /*
       * Con el aviso a la vista, ninguna infracción `critical` NI `serious`
       * (S4 del CONTRA de #337). Para axe son «serious» un contraste que no
       * llega, un control sin nombre accesible o un `aria-*` mal puesto: justo
       * lo que un aviso nuevo puede traer. Mirar sólo `critical` los dejaba
       * pasar. La otra mitad —que con el aviso no haya MÁS infracciones que
       * sin él, del impacto que sean— la mide la prueba siguiente.
       */
      const conAviso = await analizar(page);
      expect(
        conAviso
          .filter((v) => v.impact === "critical" || v.impact === "serious")
          .map((v) => `${v.impact} · ${v.id}`),
        comoTexto("/mi-trabajo con el aviso", conAviso),
      ).toEqual([]);

      // Qué hacer, sólo con teclado: el botón del aviso abre el selector.
      const elegir = noDisponible.getByRole("button", { name: "Elegir contexto" });
      await elegir.focus();
      await expect(elegir).toBeFocused();
      await page.keyboard.press("Enter");
      const dialogo = page.locator("dialog");
      await expect(dialogo).toBeVisible();
      // La revocada no se ofrece; la otra de la misma organización, sí.
      const laOtra = dialogo.getByRole("button", { name: `${NOMBRE_UNACH}, ${representante.etiqueta}`, exact: true });
      await expect(laOtra).toBeVisible();
      await expect(dialogo.getByRole("button", { name: `${NOMBRE_UNACH}, ${gestora.etiqueta}`, exact: true })).toHaveCount(0);
      await laOtra.focus();
      await page.keyboard.press("Enter");

      // Ahora sí la eligió ella: contexto activo, y el aviso se va solo.
      await expect(dialogo).toHaveCount(0);
      await expect(chip(page)).toContainText(representante.etiqueta);
      await expect(noDisponible).toHaveCount(0);
      expect(activaciones).toEqual([{ membershipId: representante.id, estado: 200 }]);
      expect(await contextoDelServidor(page)).toMatchObject({ membershipId: representante.id });
      // El botón que abrió el selector desapareció con el aviso: el foco no cae a <body>.
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
      await page.screenshot({ path: captura("revocada-tras-elegir.png") });
    } finally {
      // Es la que cumple la regla de la 0085: la base deja devolverle la vigencia.
      valor(
        `with tocadas as (update membership set status = 'active' where id = ${lit(gestora.id)} returning 1)
         select count(*)::text from tocadas`,
      );
    }
    expect(estadoDe(gestora.id)).toBe("active");
  });

  test("el aviso se cierra con teclado, la pantalla no elige por nadie y no empeora la accesibilidad", async ({
    page,
    context,
  }) => {
    await salirHabiendoUsado(page, context, gestora.id);
    valor(
      `with tocadas as (update membership set status = 'suspended' where id = ${lit(gestora.id)} returning 1)
       select count(*)::text from tocadas`,
    );
    expect(estadoDe(gestora.id)).toBe("suspended");

    try {
      const activaciones = apuntarActivaciones(page);
      await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
      const noDisponible = aviso(page, "Tu último contexto ya no está disponible");
      await expect(noDisponible).toBeVisible();
      const conAviso = await analizar(page);

      const cerrar = noDisponible.getByRole("button", { name: "Cerrar alerta" });
      await cerrar.focus();
      await page.keyboard.press("Enter");
      await expect(noDisponible).toHaveCount(0);
      expect(
        await page.evaluate(() => document.activeElement === document.body),
        "al cerrar el aviso el foco cayó a <body>",
      ).toBe(false);

      // Cerrarlo no elige nada: sigue sin contexto, y sigue pudiendo elegir.
      await expect(chipSinContexto(page)).toBeVisible();
      expect(activaciones).toEqual([]);

      const sinAviso = await analizar(page);
      expect(
        conAviso.length,
        `con el aviso hay más infracciones de accesibilidad que sin él.\n${comoTexto("con el aviso", conAviso)}\n${comoTexto("sin el aviso", sinAviso)}`,
      ).toBeLessThanOrEqual(sinAviso.length);
    } finally {
      valor(
        `with tocadas as (update membership set status = 'active' where id = ${lit(gestora.id)} returning 1)
         select count(*)::text from tocadas`,
      );
    }
    expect(estadoDe(gestora.id)).toBe("active");
  });
});

/*
 * H2 del CONTRA de #337. Abrir sola un contexto es cosa de la LLEGADA. Esta
 * pestaña llega con su contexto puesto; después, en otra sesión de la misma
 * persona —otro dispositivo— se usa la OTRA membresía, y a ésta le revocan la
 * suya. El servidor ofrece entonces un «último contexto» disponible, y la
 * primera entrega decía «Abriendo tu último contexto…» y pasaba sola a él, sin
 * decir que el suyo ya no estaba.
 */
test.describe("#337 · perder el contexto a mitad de sesión no abre otro por su cuenta", () => {
  test("llegó con un contexto, otra sesión suya usó OTRO y le revocan el suyo: avisa, y no la cambia sola", async ({
    page,
    context,
    browser,
  }) => {
    olvidar();
    // Esta pestaña llega CON contexto: gestora. El rol va dicho porque tiene dos
    // membresías en la misma organización (ver `SEMILLA.maria` en `sesion.ts`).
    await entrarComo(context, { ...quien, role: gestora.role });
    const activaciones = apuntarActivaciones(page);
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await expect(chip(page)).toContainText(gestora.etiqueta);
    expect(activaciones, "llegó con contexto: no había nada que abrir sola").toEqual([]);

    // OTRA sesión de la misma persona usa la representante. Navegador aparte:
    // sus cookies no pueden mezclarse con las de la pestaña que se mide.
    const otroDispositivo = await browser.newContext();
    try {
      await entrarComo(otroDispositivo, quien, { conContexto: false });
      const r = await otroDispositivo.request.post(`${URL_WEB}/api/v1/contexts/actions/activate`, {
        data: { membershipId: representante.id },
      });
      expect(r.status(), "la otra sesión no pudo usar la representante").toBe(200);
    } finally {
      await otroDispositivo.close();
    }

    // Y a ésta le revocan la membresía en la que está.
    valor(
      `with tocadas as (update membership set status = 'revoked' where id = ${lit(gestora.id)} returning 1)
       select count(*)::text from tocadas`,
    );
    expect(estadoDe(gestora.id), "la membresía no quedó revocada: el fixture no hizo nada").toBe("revoked");

    try {
      // Lo que el servidor le dice ahora a ESTA pestaña: sin contexto, y con un
      // «último» disponible que no es el que tenía abierto. Es lo que tentaba.
      const { sesion, marcadas } = await loQueDiceElServidor(page);
      expect(sesion.activeContext, "el servidor sigue dando el contexto revocado").toBeNull();
      expect(sesion.lastMembershipId).toBe(representante.id);
      expect(sesion.lastMembershipAvailable).toBe(true);
      expect(marcadas).toEqual([representante.id]);

      // La pestaña se entera al volver a ella: revalida la sesión.
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

      const perdido = aviso(page, "El contexto en el que estabas ya no está disponible");
      await expect(perdido).toBeVisible();
      await expect(perdido).toContainText("dejó de estar vigente");
      await expect(perdido).toContainText("no abrimos otro por ti");
      await expect(perdido).not.toContainText("Tu último contexto");
      await expect(chipSinContexto(page)).toBeVisible();
      await page.waitForLoadState("networkidle");

      expect(
        activaciones,
        "perdió su contexto a mitad de sesión y la aplicación la pasó sola al que usó en otra sesión",
      ).toEqual([]);
      expect(await contextoDelServidor(page)).toBeNull();
      // Y no lo anuncia: sin contexto, lo que hay en la pantalla es la de elegir.
      await expect(page.locator("main").getByText(ABRIENDO)).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Aún no tienes un contexto activo" })).toBeVisible();
      await page.screenshot({ path: captura("contexto-perdido-a-mitad-de-sesion.png") });
    } finally {
      valor(
        `with tocadas as (update membership set status = 'active' where id = ${lit(gestora.id)} returning 1)
         select count(*)::text from tocadas`,
      );
    }
    expect(estadoDe(gestora.id)).toBe("active");
  });
});
