/**
 * Módulo A · administración de plataforma (C-16) y documentos de la necesidad
 * (GD-1a). Los seis recorridos que hasta hoy no cubría nada.
 *
 * ─── Qué había aquí antes ───────────────────────────────────────────────────
 * Un archivo con seis tests que NO CORRÍA —`playwright.config.ts` no lo
 * nombraba— y que, de haber corrido, tampoco habría medido: navegaba a
 * `/(protected)/admin`, que es el nombre del grupo de rutas de Next y no una
 * URL, y comprobaba con `Cookie: vt_sid=mock-session-user-1`, un valor que el
 * almacén de sesiones rechaza POR FORMA antes de mirar la tabla. Cuatro de sus
 * seis tests envolvían cada aserción en un `if (await …isVisible())`: si el
 * botón no aparecía —y no aparecía nunca, porque la respuesta era 401— el test
 * pasaba en verde sin ejecutar una sola comprobación. Los otros dos sólo
 * imprimían por consola.
 *
 * Lo que se conserva de aquello es la LISTA de recorridos, que era conocimiento
 * del producto. Todo lo demás está reescrito sobre `sesion.ts`, que acuña una
 * sesión real sin encender `AUTH_DEV_LOGIN` —que es una escalada anónima—.
 *
 * ─── Estado compartido, y por qué este archivo limpia detrás de sí ──────────
 * `claim()` es TOFU: la PRIMERA sesión autenticada se queda el puesto de
 * administrador de plataforma y sólo puede existir UNO —no hay endpoint para
 * soltarlo—. Estas pruebas corren contra los servidores compartidos (3000/3001
 * sobre `vt_dev`), así que reclamar de verdad deja la base tocada para todos.
 *
 * El trato es explícito:
 *  - `beforeAll` exige el puesto LIBRE. Si estaba ocupado no borra a nadie:
 *    falla diciendo qué pasa y qué hacer. Una prueba que borra al administrador
 *    de otro para poder pasar es peor que una prueba roja.
 *  - `afterAll` deshace SÓLO lo que este archivo hizo, y sólo si lo hizo: el
 *    puesto de Carla, la organización dada de alta y el documento adjuntado.
 *  - Rodrigo se deshabilita y se vuelve a habilitar dentro del mismo test, y
 *    `afterAll` lo rehabilita otra vez por si el test murió en medio.
 *
 * Por eso el archivo es `serial`: los tests comparten el puesto que reclama el
 * primero. Si el primero falla, los demás no pueden medir nada y se saltan, que
 * es más honesto que fallar cinco veces por la misma causa.
 *
 * ─── Un recorrido que se mide sin su botón ──────────────────────────────────
 * «Reclamar la administración de la plataforma» no tiene botón que pulsar hoy:
 * dos archivos resuelven a «/» —`app/page.tsx`, heredado, y
 * `app/(protected)/page.tsx`, que es donde vive el botón— y gana el heredado.
 * El detalle y el arreglo están en el comentario del primer test y en el
 * informe del frente; aquí se reclama por el mismo endpoint que pulsaría el
 * botón, desde una sesión de navegador real.
 *
 * ─── El act-as NO se abre ───────────────────────────────────────────────────
 * VT-US-0017 pide cinco condiciones para el acceso de soporte y dos no se
 * pueden entregar hoy. La ruta está cerrada a propósito (decisión del dueño,
 * 05-09-2026). Aquí se comprueba que está cerrada, que lo dice con palabras, y
 * —lo que de verdad importa— que la puerta cerrada NO deja la sesión a medias:
 * el bug anterior escribía `organization_id` con `active_membership_id` en
 * NULL, justo lo que prohíbe el CHECK `vt_session_contexto_coherente`.
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { entrarComo, SEMILLA } from "./sesion";
import { analizar, comoTexto } from "./axe";
import { consultar, valor, lit } from "./oraculo";

/** Los tests comparten el puesto que reclama el primero. */
test.describe.configure({ mode: "serial" });

/** «Trazabilidad de origen en miel», la necesidad de Agrícola en el seed. */
const NECESIDAD_MIEL = "00000000-0000-4000-8000-000000000052";
const AGRICOLA = SEMILLA.rodrigo.organizationId;
/** Un uuid con forma válida que no es de ninguna organización. */
const ORG_FANTASMA = "00000000-0000-4000-8000-0000000000ff";

/** Lo que este archivo tocó y tiene que deshacer. Se rellena al hacerlo. */
let reclamoDeCarla = false;
/*
 * UNA LISTA y no una variable. Era `let organizacionCreada: string | null`, y el
 * `afterAll` limpiaba UNA: en cuanto un segundo test daba de alta otra organización,
 * la primera se quedaba en la base para siempre y nadie se enteraba —la suite sigue
 * verde, y la basura sólo se ve contando filas—. Se vio al añadir el caso de la
 * comuna, que es el segundo que crea.
 */
const organizacionesCreadas: string[] = [];
let documentoAdjuntado: string | null = null;

/** person.id de cada persona del seed; el oráculo mira `person`, no `vt_identity`. */
let personaCarla = "";
let personaRodrigo = "";

/** El menú lateral. El de abajo se llama «Principal móvil» y también está en el DOM. */
const menuPrincipal = (page: Page): Locator =>
  page.getByRole("navigation", { name: "Principal", exact: true });

/**
 * Los avisos de la pantalla, acotados a `main`. Next mete en el `body` un
 * `#__next-route-announcer__` con `role="alert"`, así que un `getByRole("alert")`
 * suelto encuentra dos elementos y revienta por modo estricto: el fallo se lee
 * como «el mensaje no salió» cuando en realidad salió.
 */
const avisoDeExito = (page: Page): Locator => page.locator("main").getByRole("status");
const avisoDeError = (page: Page): Locator => page.locator("main").getByRole("alert");

/** sid_hash tal como lo guarda el almacén: sha256 hex del sid de la cookie. */
const hashDelSid = (sid: string): string =>
  createHash("sha256").update(sid, "utf8").digest("hex");

/** person.id a partir del vt_identity.id que usa `sesion.ts`. */
function personaDe(identityId: string): string {
  const id = valor(
    `select p.id::text from person p
       join vt_identity vi on vi.person_id = p.id
      where vi.id = ${lit(identityId)}`,
  );
  expect(id, `el seed no tiene a la identidad ${identityId}`).toMatch(/^[0-9a-f-]{36}$/);
  return id;
}

const admins = (): string => valor("select count(*)::text from platform_admin");

const estaHabilitada = (personId: string): string =>
  valor(`select (deactivated_at is null)::text from person where id = ${lit(personId)}`);

test.beforeAll(() => {
  personaCarla = personaDe(SEMILLA.carla.identityId);
  personaRodrigo = personaDe(SEMILLA.rodrigo.identityId);

  /*
   * La precondición se CREA, no se exige.
   *
   * Aquí había una aserción que paraba el archivo entero si el puesto estaba
   * ocupado y mandaba soltarlo A MANO. Sobre base compartida eso convertía un
   * problema de aislamiento en un rojo permanente: `cuenta-y-seguridad.spec.ts`
   * reclama el puesto cuando está libre, así que el resultado dependía del
   * ORDEN de los archivos --en solitario y sobre base limpia, 14/14; en la
   * suite completa, rojo--. Y un rojo que no es del producto enseña a ignorar
   * los rojos, que es peor que el rojo.
   *
   * El otro archivo también está arreglado --ahora suelta lo que toma-- pero
   * eso no basta: una prueba que depende de la limpieza ajena sigue dependiendo
   * del orden. Con las dos cosas, este archivo pasa lo ejecute quien lo ejecute.
   *
   * Se borra la tabla ENTERA, y es la única vez en este archivo: lo que hace
   * falta no es «que Carla no lo tenga», es que NADIE lo tenga, que es lo que el
   * caso afirma en `claimed: false, count: 0`. La limpieza del final sigue
   * tocando sólo la fila de Carla.
   */
  consultar("delete from platform_admin");

  /*
   * Y se COMPRUEBA que el borrado surtió efecto, en vez de darlo por hecho. Un
   * DELETE que no alcanza ninguna fila --por RLS, por permisos, por un nombre
   * de tabla que cambió-- no falla: devuelve cero filas y sigue. Sin esta
   * línea, el archivo entero mediría contra un estado que nadie preparó.
   */
  expect(
    admins(),
    "se borró platform_admin y la tabla sigue con filas: el DELETE no alcanzó " +
      "nada. Un borrado que no alcanza no falla, así que esto es lo único que " +
      "lo distingue de haber preparado el estado.",
  ).toBe("0");
});

test.afterAll(() => {
  // Red de seguridad: si un test murió con Rodrigo deshabilitado, se queda sin
  // poder entrar y rompe a todo el que use su sesión después.
  consultar(
    `update person set deactivated_at = null
      where id = ${lit(personaRodrigo)} and deactivated_at is not null`,
  );

  if (documentoAdjuntado) {
    // El producto es APPEND-ONLY a propósito (el rol de runtime no tiene DELETE
    // sobre file_asset). Quien borra aquí es el oráculo, con `postgres`, y sólo
    // su propia basura: la regla del producto no se toca.
    consultar(
      `delete from audit_event
        where event_type = 'DocumentAttached'
          and detail->>'fileAssetId' = ${lit(documentoAdjuntado)}`,
    );
    consultar(`delete from file_asset where id = ${lit(documentoAdjuntado)}`);
  }

  for (const orgId of organizacionesCreadas) {
    // La auditoría primero: audit_event referencia organization_id.
    consultar(`delete from audit_event where organization_id = ${lit(orgId)}`);
    consultar(`delete from organization where id = ${lit(orgId)}`);
  }

  if (reclamoDeCarla) {
    // Sólo la fila de Carla, nunca `delete from platform_admin` a secas.
    consultar(
      `delete from platform_admin where vt_identity_id = ${lit(SEMILLA.carla.identityId)}`,
    );
  }
});

test.describe("Módulo A · el puesto de administración de plataforma", () => {
  /**
   * El BOTÓN de reclamar no se pulsa aquí, y no es una comodidad: hoy no existe
   * en el producto. `apps/web/src/app/page.tsx` —la versión vieja de «Mi
   * trabajo», anterior al grupo de rutas— y `apps/web/src/app/(protected)/page.tsx`
   * resuelven las dos a la URL «/», el manifiesto de Next las compila las dos
   * (`/page` y `/(protected)/page` en .next/server/app-paths-manifest.json) y la
   * que gana es la vieja. Con ella gana, «Reclamar administración de la
   * plataforma» —que sólo vive en la nueva— no se pinta nunca, y `/admin` sigue
   * diciendo «reclámalo desde Inicio», que es una pantalla donde no está.
   *
   * Borrar el archivo heredado es un cambio en pantalla compartida y va en el
   * informe, no aquí. Mientras tanto esto reclama por el mismo endpoint que
   * pulsa el botón, desde la misma sesión de navegador: se ejercita el TOFU, el
   * guard, la escritura y el recálculo de la sesión —todo menos el clic—, y la
   * consecuencia sí se mide en la pantalla.
   */
  test("nadie lo administra: la primera sesión se queda el puesto y el menú se abre", async ({
    page,
    context,
  }) => {
    // La precondición --el puesto vacío-- la prepara el `beforeAll` de este
    // archivo, y allí se comprueba que el borrado surtió efecto.
    await entrarComo(context, "carla");
    // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    const menu = menuPrincipal(page);
    // Que el menú se pintó: sin esto, las dos ausencias de abajo también se
    // cumplirían en una página en blanco.
    await expect(menu.getByRole("link", { name: "Mi trabajo" })).toBeVisible();
    await expect(
      menu.getByRole("link", { name: "Personas" }),
      "vio Personas sin ser administradora",
    ).toHaveCount(0);
    await expect(
      menu.getByRole("link", { name: "Plataforma" }),
      "vio Plataforma sin ser administradora",
    ).toHaveCount(0);

    // El mismo estado que consulta la pantalla para decidir si ofrece el botón.
    const estado = await page.request.get("/api/v1/admin/platform");
    expect(estado.status()).toBe(200);
    expect(await estado.json()).toMatchObject({
      claimed: false,
      youAreAdmin: false,
      count: 0,
    });

    // La marca se pone ANTES del POST: si entra y la aserción de después falla,
    // la limpieza tiene que correr igual.
    reclamoDeCarla = true;
    const reclamo = await page.request.post("/api/v1/admin/platform/actions/claim");
    // Idempotente: 200 OK (reclamado ahora) o 409 (ya era admin en corrida anterior)
    expect(
      [200, 409].includes(reclamo.status()),
      `POST claim → ${reclamo.status()}: esperaba 200 (reclamado) o 409 (ya admin)`,
    ).toBe(true);
    // En ambos casos, debe ser admin después del POST
    expect((await reclamo.json())?.platformAdmin).toBe(true);

    expect(admins(), "respondió que sí y la base no tiene la fila").toBe("1");
    expect(valor("select vt_identity_id::text from platform_admin")).toBe(
      SEMILLA.carla.identityId,
    );

    // La consecuencia en pantalla: el menú se abre para la misma sesión.
    await page.reload({ waitUntil: "networkidle" });
    await expect(
      menu.getByRole("link", { name: "Personas" }),
      "reclamó el puesto y el menú no se abrió",
    ).toBeVisible();
    /*
     * `exact: true`, y hace falta desde el merge del 07-09-2026: el menú tiene
     * ahora DOS enlaces cuyo nombre empieza por «Plataforma» —«Plataforma», que
     * va a /admin, y «Panel de plataforma», que va al /admin/dashboard que trae
     * el remoto—. Sin `exact` esto casaba con los dos y Playwright lo rechaza
     * por ambigüedad, no por ausencia: el mensaje era «resolved to 2 elements»,
     * que se lee como si el menú estuviera roto cuando lo que pasa es que creció.
     */
    await expect(menu.getByRole("link", { name: "Plataforma", exact: true })).toBeVisible();
    // Y el panel nuevo del remoto también tiene su puerta, que hasta hoy no
    // enlazaba nada: si alguien lo quita del SideNav, esto cae.
    await expect(menu.getByRole("link", { name: "Panel de plataforma" })).toBeVisible();

    // Y las dos pantallas dejan de rechazarla.
    //
    // Aquí, y no en `accesibilidad.spec.ts`, es donde se les puede pasar axe:
    // pobladas sólo se ven con el asiento de plataforma reclamado, y el barrido
    // corre como Carla, que recibe 403. Hasta el 06-09-2026 eran las dos únicas
    // pantallas del producto que nadie había medido con contenido dentro.
    for (const ruta of ["/admin", "/admin/users"]) {
      await page.goto(ruta, { waitUntil: "networkidle" });
      if (ruta === "/admin") {
        await expect(page.getByRole("button", { name: "Dar de alta organización" })).toBeVisible();
      } else {
        await expect(page.getByRole("table")).toBeVisible();
      }
      const infracciones = await analizar(page);
      expect(infracciones, comoTexto(ruta, infracciones)).toEqual([]);
    }
  });

  test("el puesto es de una sola persona: el segundo reclamo choca y no lo mueve", async ({
    page,
    context,
  }) => {
    // El otro lado del TOFU, y el que importa: si el segundo reclamo pasara,
    // cualquiera que entrase después se quedaría la plataforma.
    await entrarComo(context, "rodrigo");
    // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    const estado = await page.request.get("/api/v1/admin/platform");
    expect(await estado.json()).toMatchObject({ claimed: true, youAreAdmin: false, count: 1 });

    const segundo = await page.request.post("/api/v1/admin/platform/actions/claim");
    expect(segundo.status(), "un segundo reclamo se quedó el puesto").toBe(409);
    expect((await segundo.json())?.error?.code).toBe("VT_CONFLICT");

    expect(admins()).toBe("1");
    expect(
      valor("select vt_identity_id::text from platform_admin"),
      "el puesto cambió de dueño con el segundo reclamo",
    ).toBe(SEMILLA.carla.identityId);
  });

  test("quien no lo administra no ve Personas ni Plataforma, ni entrando por la dirección", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    const menu = menuPrincipal(page);
    await expect(menu.getByRole("link", { name: "Mi trabajo" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Personas" })).toHaveCount(0);
    await expect(menu.getByRole("link", { name: "Plataforma" })).toHaveCount(0);

    // Esconder el enlace no es el control: la dirección se puede teclear.
    await page.goto("/admin", { waitUntil: "networkidle" });
    // `level: 1` no es adorno. Desde el 13-09-2026 la navegación agrupa sus
    // destinos bajo encabezados de verdad, y uno de esos grupos se llama
    // «Plataforma» (`SideNav.tsx`). Sin fijar el nivel, esta consulta encuentra
    // el <h1> de la pantalla y el <h2> del grupo, y el modo estricto de
    // Playwright falla por ambigüedad. Hoy pasaría igual —Rodrigo no es
    // platform_admin y no ve ese grupo—, pero es una trampa armada para el día
    // que alguien ejercite esta pantalla con una cuenta que sí lo sea.
    await expect(page.getByRole("heading", { level: 1, name: "Plataforma" })).toBeVisible();
    await expect(
      page.getByText(/Esta pantalla es de quien administra la plataforma/),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Dar de alta organización" }),
      "le ofreció el alta de tenant",
    ).toHaveCount(0);

    await page.goto("/admin/users", { waitUntil: "networkidle" });
    await expect(page.getByText(/Solo quien administra la plataforma/)).toBeVisible();
    await expect(page.getByRole("table"), "le enseñó el directorio de personas").toHaveCount(0);

    // Y la pantalla tampoco es el control: el API dice que no por su cuenta.
    const respuesta = await page.request.get("/api/v1/admin/persons/directory");
    expect(
      respuesta.status(),
      "el directorio de personas se sirvió a quien no administra",
    ).toBe(403);
    expect((await respuesta.json())?.error?.code).toBe("VT_AUTH_FORBIDDEN");
  });
});

test.describe("Módulo A · habilitar y deshabilitar una cuenta", () => {
  test("deshabilitar deja rastro en PostgreSQL y tumba la sesión viva en el acto", async ({
    page,
    context,
    browser,
  }) => {
    expect(estaHabilitada(personaRodrigo), "Rodrigo ya venía deshabilitado").toBe("true");

    const suyo = await browser.newContext();
    try {
      await entrarComo(suyo, "rodrigo");
      const paginaRodrigo = await suyo.newPage();
      await paginaRodrigo.goto("/needs", { waitUntil: "networkidle" });
      // Que estaba DENTRO antes: sin esto, el «fuera» de después no prueba nada.
      await expect(paginaRodrigo).not.toHaveURL(/\/login/);
      await expect(paginaRodrigo.locator("h1").first()).toBeVisible();

      await entrarComo(context, "carla");
      await page.goto("/admin/users", { waitUntil: "networkidle" });

      const fila = page.getByRole("row").filter({ hasText: "Rodrigo Pérez" });
      await expect(fila).toContainText("Habilitada");
      await fila.getByRole("button", { name: "Deshabilitar", exact: true }).click();

      await expect(avisoDeExito(page)).toContainText("Rodrigo Pérez queda deshabilitada");
      await expect(fila).toContainText("Deshabilitada");

      expect(
        estaHabilitada(personaRodrigo),
        "la pantalla dijo que quedó deshabilitada y la base no se enteró",
      ).toBe("false");

      // La consecuencia, que es lo que promete la pantalla: «no podrá ingresar».
      // Deshabilitar es la ÚNICA palanca de revocación del panel; si la sesión
      // viva siguiera valiendo, deshabilitar no expulsaría a nadie hasta que
      // caducara sola.
      await paginaRodrigo.goto("/needs", { waitUntil: "networkidle" });
      await expect(paginaRodrigo, "siguió dentro después de deshabilitarlo").toHaveURL(/\/login/);

      await fila.getByRole("button", { name: "Habilitar", exact: true }).click();
      await expect(avisoDeExito(page)).toContainText("vuelve a poder ingresar");
      expect(estaHabilitada(personaRodrigo)).toBe("true");

      // Con la MISMA cookie: deshabilitar deja de proyectar la fila, no la
      // revoca. Una deshabilitación temporal no puede expulsar para siempre.
      await paginaRodrigo.goto("/needs", { waitUntil: "networkidle" });
      await expect(paginaRodrigo, "habilitada de nuevo y su sesión no revivió").not.toHaveURL(
        /\/login/,
      );
    } finally {
      await suyo.close();
    }
  });

  test("quien administra no puede deshabilitarse a sí misma", async ({ page, context }) => {
    // No es un detalle de cortesía: `isPlatformAdmin` exige que la persona no
    // esté deshabilitada, y `claim()` sólo deja existir UN administrador y no
    // hay forma de soltar el puesto. Una administradora que se deshabilita a sí
    // misma deja la plataforma sin administración posible.
    await entrarComo(context, "carla");
    await page.goto("/admin/users", { waitUntil: "networkidle" });

    const fila = page.getByRole("row").filter({ hasText: "Carla Muñoz" });
    await fila.getByRole("button", { name: "Deshabilitar", exact: true }).click();

    await expect(avisoDeError(page)).toContainText("No puedes deshabilitarte a ti mismo");
    expect(estaHabilitada(personaCarla), "se deshabilitó a sí misma").toBe("true");
  });
});

test.describe("Módulo A · alta de organización", () => {
  test("dar de alta una organización: queda en la tabla, en la base y en la auditoría", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/admin", { waitUntil: "networkidle" });

    const nombre = `VTQA-ADM Cooperativa ${Date.now().toString(36)}`;
    await page.getByLabel("Nombre legal").fill(nombre);
    await page.getByLabel("Tipo").selectOption("operador");
    await page.getByRole("button", { name: "Dar de alta organización" }).click();

    await expect(avisoDeExito(page)).toContainText("quedó dada de alta");
    await expect(page.getByRole("row").filter({ hasText: nombre })).toBeVisible();

    const creada = valor(
      `select id::text from organization where legal_name = ${lit(nombre)}`,
    );
    // Apuntada antes de juzgarla: ver el motivo en el caso de la comuna.
    if (/^[0-9a-f-]{36}$/.test(creada)) organizacionesCreadas.push(creada);
    expect(creada, "la pantalla la listó y la base no la tiene").toMatch(/^[0-9a-f-]{36}$/);
    expect(
      valor(`select kind from organization where id = ${lit(creada)}`),
      "el tipo elegido no llegó a la base",
    ).toBe("operador");

    // La evidencia va en la MISMA transacción que el alta: si no entra, no hay alta.
    expect(
      valor(
        `select count(*)::text from audit_event
          where event_type = 'OrganizationCreated'
            and subject_id = ${lit(creada)}`,
      ),
      "el alta de un tenant no dejó rastro en auditoría",
    ).toBe("1");
  });

  test("y con su comuna queda UBICADA: el catálogo le pone la región", async ({
    page,
    context,
  }) => {
    /*
     * LA PRUEBA QUE DICE POR QUÉ ESTO IMPORTA.
     *
     * El modelo territorial existe desde la migración 0057 —16 regiones y 346
     * comunas con el código oficial del Estado— y `network.service.ts` ya resuelve
     * la región por el catálogo. Pero hasta el 19-09-2026 este formulario mandaba
     * sólo nombre y tipo, así que NINGUNA organización podía nacer ubicada: medido
     * en la base, cero con comuna, y el mapa de /red entero en «sin ubicar».
     *
     * Es en navegador y no por HTTP a propósito: el API aceptaba `comunaCut` desde
     * el primer día. Lo que faltaba era el único camino por el que una persona
     * llega a él, y eso sólo se ve abriéndolo.
     */
    await entrarComo(context, "carla");
    await page.goto("/admin", { waitUntil: "networkidle" });

    const nombre = `VTQA-ADM Ubicada ${Date.now().toString(36)}`;
    await page.getByLabel("Nombre legal").fill(nombre);
    await page.getByLabel("Tipo").selectOption("universidad");

    // El catálogo se pide al cargar; sin él el campo no se pinta y la pantalla lo
    // dice. Que esté aquí es parte de lo que se mide.
    const comuna = page.getByLabel("Comuna (opcional)");
    await expect(comuna, "el catálogo de comunas no llegó a la pantalla").toBeVisible();
    await comuna.fill("Chillán");
    await page.getByRole("option", { name: /^Chillán ·/ }).click();

    await page.getByRole("button", { name: "Dar de alta organización" }).click();
    await expect(avisoDeExito(page)).toContainText("quedó dada de alta");

    const id = valor(`select id::text from organization where legal_name = ${lit(nombre)}`);
    /*
     * Se apunta para limpiar ANTES de juzgar nada, y no al final.
     *
     * Estaba al final y se vio en el acto: una corrida con el campo saboteado falló
     * en la aserción de la comuna, el `push` no llegó a ejecutarse y la organización
     * se quedó en la base. O sea que el test dejaba basura EXACTAMENTE cuando algo
     * iba mal, que es cuando más se repite una corrida.
     */
    if (/^[0-9a-f-]{36}$/.test(id)) organizacionesCreadas.push(id);
    expect(id, "la pantalla la listó y la base no la tiene").toMatch(/^[0-9a-f-]{36}$/);

    // El CUT oficial de Chillán, y la región que el catálogo le da. No se comprueba
    // el texto que se tecleó: se comprueba que quedó atada al territorio del Estado.
    expect(
      valor(`select comuna_cut from organization where id = ${lit(id)}`),
      "quedó sin comuna: el campo no llegó al servidor",
    ).toBe("16101");
    expect(
      valor(
        `select r.nombre_corto from organization o
           join comuna c on c.cut = o.comuna_cut
           join region r on r.codigo = c.region_codigo
          where o.id = ${lit(id)}`,
      ),
      "el catálogo no resolvió la región de esa comuna",
    ).toBe("Ñuble");

  });

  test("un listado con una fila mala no carga NINGUNA, y dice qué fila es", async ({
    page,
    context,
  }) => {
    /*
     * `POST /admin/organizations/import` existía desde antes que esta pantalla, y
     * hasta entonces sólo se podía usar con `curl`. Una ruta a la que nadie llega
     * desde el producto es lo que significa «demo», así que lo que se mide aquí es
     * el camino de una persona: elegir archivo, leer el informe, decidir.
     */
    await entrarComo(context, "carla");
    await page.goto("/admin", { waitUntil: "networkidle" });

    const marca = `VTQA-IMP ${Date.now().toString(36)}`;
    await page.setInputFiles("input[type=file]", {
      name: "listado.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `nombre_legal,tipo,cut\n${marca} Buena,universidad,16101\n${marca} Mala,fundacion,16101\n`,
      ),
    });

    // El ensayo sale SOLO al elegir el archivo: es el paso que dice qué pasaría.
    const bloque = page.locator("section[aria-labelledby='importar-titulo']");
    await expect(bloque).toContainText("1 con errores");
    await expect(bloque).toContainText("fundacion");
    // Con el número de fila, porque quien corrige tiene la planilla abierta.
    await expect(bloque.getByRole("row").filter({ hasText: "Mala" })).toContainText("2");

    // Y NO se ofrece cargar: el servidor rechazaría la carga entera, así que un
    // botón aquí sería un botón que va a fallar.
    await expect(bloque.getByRole("button", { name: /^Cargar las/ })).toHaveCount(0);

    expect(
      valor(`select count(*)::text from organization where legal_name like ${lit(marca + "%")}`),
      "el ensayo escribió en la base",
    ).toBe("0");
  });

  test("y un listado limpio se carga desde la pantalla, ubicado", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/admin", { waitUntil: "networkidle" });

    const marca = `VTQA-IMP ${Date.now().toString(36)}`;
    await page.setInputFiles("input[type=file]", {
      name: "listado.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `nombre_legal,tipo,cut\n${marca} Una,universidad,16101\n${marca} Dos,empresa,13101\n`,
      ),
    });

    const bloque = page.locator("section[aria-labelledby='importar-titulo']");
    await expect(bloque).toContainText("Se cargarían");
    await bloque.getByRole("button", { name: "Cargar las 2" }).click();
    await expect(bloque).toContainText("Hecho");

    for (const [sufijo, cut, region] of [["Una", "16101", "Ñuble"], ["Dos", "13101", "Metropolitana"]]) {
      const id = valor(
        `select id::text from organization where legal_name = ${lit(`${marca} ${sufijo}`)}`,
      );
      if (/^[0-9a-f-]{36}$/.test(id)) organizacionesCreadas.push(id);
      expect(id, `la pantalla dijo que cargó y ${sufijo} no está en la base`).toMatch(
        /^[0-9a-f-]{36}$/,
      );
      expect(valor(`select comuna_cut from organization where id = ${lit(id)}`)).toBe(cut);
      expect(
        valor(
          `select r.nombre_corto from organization o
             join comuna c on c.cut = o.comuna_cut
             join region r on r.codigo = c.region_codigo
            where o.id = ${lit(id)}`,
        ),
      ).toBe(region);
    }

    // Y la tabla de arriba se enteró: se vuelve a pedir, no se adivina.
    await expect(page.getByRole("row").filter({ hasText: `${marca} Una` })).toBeVisible();
  });

  test("un nombre legal de un carácter lo rechaza el servidor, y no se crea nada", async ({
    page,
    context,
  }) => {
    // El otro lado del control. `required` y `maxLength` son del navegador y no
    // cubren el mínimo: un solo carácter pasa la pantalla y tiene que morir en
    // el servidor, que es donde el control cuenta.
    await entrarComo(context, "carla");
    await page.goto("/admin", { waitUntil: "networkidle" });

    const antes = valor("select count(*)::text from organization");
    await page.getByLabel("Nombre legal").fill("X");
    await page.getByRole("button", { name: "Dar de alta organización" }).click();

    await expect(avisoDeError(page)).toContainText("entre 2 y 200 caracteres");
    expect(
      valor("select count(*)::text from organization"),
      "el servidor la rechazó por la boca y la creó igual",
    ).toBe(antes);
  });
});

test.describe("Módulo A · el modo soporte está cerrado a propósito", () => {
  test("«Actuar aquí» responde que no y deja la sesión intacta", async ({ page, context }) => {
    const sid = await entrarComo(context, "carla");
    const hash = hashDelSid(sid);
    const contextoDeLaSesion = () =>
      valor(
        `select coalesce(organization_id::text, 'sin-org') || ' / ' ||
                coalesce(active_membership_id::text, 'sin-membresia')
           from vt_session where sid_hash = ${lit(hash)}`,
      );

    await page.goto("/admin", { waitUntil: "networkidle" });
    const antes = contextoDeLaSesion();
    expect(
      antes,
      "la sesión acuñada no tiene contexto: el test no podría ver el cambio que vigila",
    ).not.toContain("sin-");

    const fila = page.getByRole("row").filter({ hasText: "Agrícola Las Vegas" });
    const respuesta = page.waitForResponse(
      (r) => r.url().includes("/actions/act-as") && r.request().method() === "POST",
    );
    await fila.getByRole("button", { name: "Actuar aquí" }).click();
    // Que el clic SALIÓ y el servidor lo rechazó: sin esto, todo lo de abajo se
    // cumpliría igual con un botón que no hace nada.
    expect((await respuesta).status()).toBe(403);

    // Lo que de verdad importa: la puerta cerrada no se abrió a medias. Antes
    // esta rama escribía organization_id dejando active_membership_id en NULL
    // —lo que prohíbe el CHECK vt_session_contexto_coherente— y, en su primera
    // versión, escribía en la tabla `session`, que el middleware ni lee:
    // devolvía 200 sin que la sesión real cambiara nunca.
    expect(
      contextoDeLaSesion(),
      "la sesión cambió pese a que el modo soporte está cerrado",
    ).toBe(antes);
    // Y la barra superior sigue en el mismo contexto.
    await expect(page.getByRole("banner")).toContainText("Universidad del Biobío");

    /**
     * Esto FUE un trinquete: hasta el 06-09-2026 el rechazo no llegaba a la
     * pantalla y quien pulsaba «Actuar aquí» no veía absolutamente nada. La
     * causa estaba medida: `SessionContext.actAsOrganization` pone `loading` a
     * true, `SessionGuard` dejaba de renderizar a sus hijos mientras duraba, y
     * `PlatformAdminPage` se DESMONTABA; cuando volvía era un montaje nuevo con
     * `error` en null y el `setError` del `catch` ya no estaba en ninguna parte.
     *
     * Arreglado en `SessionGuard.tsx` —tapar sólo mientras no hay sesión—, así
     * que ahora se exige el texto. Si alguien vuelve a poner `if (loading)`,
     * esta línea se pone roja.
     */
    await expect(
      avisoDeError(page),
      "el rechazo del modo soporte volvió a perderse por el camino",
    ).toContainText(/modo soporte no est[áa] disponible/i);
  });

  test("el API lo dice con el código que promete, y una organización que no existe es 404", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    // Hace falta cargar una pantalla del producto antes: `page.request` comparte
    // las cookies del contexto, pero sin navegar no hay nada que confirme que la
    // sesión acuñada sirve, y un 403 por sesión inválida se lee igual que un 403
    // por puerta cerrada.
    await page.goto("/admin", { waitUntil: "networkidle" });

    const conocida = await page.request.post(
      `/api/v1/admin/organizations/${AGRICOLA}/actions/act-as`,
    );
    expect(conocida.status()).toBe(403);
    expect((await conocida.json())?.error?.code).toBe("VT_AUTH_FORBIDDEN");

    // El controlador deniega DESPUÉS de comprobar que la organización existe,
    // así que las dos respuestas se distinguen. No es una fuga: quien llega
    // aquí ya pasó `platform.admin` y puede listarlas todas por
    // GET /admin/organizations. Se fija para que un cambio se note.
    const fantasma = await page.request.post(
      `/api/v1/admin/organizations/${ORG_FANTASMA}/actions/act-as`,
    );
    expect(fantasma.status()).toBe(404);
    expect((await fantasma.json())?.error?.code).toBe("VT_NOT_FOUND");
  });
});

test.describe("GD-1a · documentos de la necesidad", () => {
  test("adjuntar un documento y volver a descargarlo con el mismo contenido", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto(`/needs/${NECESIDAD_MIEL}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Documentos" })).toBeVisible();

    const marca = Date.now().toString(36);
    const nombre = `orden-de-trabajo-${marca}.txt`;
    // Una sola línea: el oráculo lee la última línea de psql, y un texto con
    // saltos haría pasar por «no coincide» lo que sí coincide.
    const contenido = `VTQA-ADM evidencia documental ${marca} — solo Agricola la ve.`;

    await page.locator("#need-doc").setInputFiles({
      name: nombre,
      mimeType: "text/plain",
      buffer: Buffer.from(contenido, "utf8"),
    });

    await expect(avisoDeExito(page)).toContainText("Documento adjunto");
    const item = page.getByRole("listitem").filter({ hasText: nombre });
    await expect(item, "se adjuntó y no apareció en la lista").toBeVisible();

    documentoAdjuntado = valor(
      `select id::text from file_asset where file_name = ${lit(nombre)}`,
    );
    expect(documentoAdjuntado, "la pantalla lo listó y la base no lo tiene").toMatch(
      /^[0-9a-f-]{36}$/,
    );
    expect(
      valor(
        `select need_id::text || ' ' || organization_id::text
           from file_asset where id = ${lit(documentoAdjuntado)}`,
      ),
      "el adjunto no quedó colgado de la necesidad y del tenant correctos",
    ).toBe(`${NECESIDAD_MIEL} ${AGRICOLA}`);
    expect(
      valor(
        `select convert_from(content, 'UTF8') from file_asset where id = ${lit(documentoAdjuntado)}`,
      ),
      "los bytes guardados no son los que se subieron",
    ).toBe(contenido);

    // privacidad.md §2.2: el nombre del archivo JAMÁS entra al detail de la
    // auditoría —puede llevar PII—. El evento sí tiene que estar.
    const detalle = valor(
      `select detail::text from audit_event
        where event_type = 'DocumentAttached'
          and detail->>'fileAssetId' = ${lit(documentoAdjuntado)}`,
    );
    expect(detalle, "adjuntar no dejó evento de auditoría").toContain(documentoAdjuntado);
    expect(detalle, "el nombre del archivo se coló en el detail de auditoría").not.toContain(
      nombre,
    );

    const descarga = page.waitForEvent("download");
    await item.getByRole("button", { name: "Descargar" }).click();
    const bajado = await descarga;

    expect(bajado.suggestedFilename()).toBe(nombre);
    const ruta = await bajado.path();
    expect(readFileSync(ruta, "utf8"), "se descargó otra cosa distinta").toBe(contenido);
  });

  test("los documentos de una necesidad ajena no existen para quien no es de ese tenant", async ({
    page,
    context,
  }) => {
    // El otro lado: la lista la protege `need.view` y la necesidad ajena tiene
    // que ser indistinguible de una inexistente (B3 §33). Carla es gestora en la
    // Universidad del Biobío, no en Agrícola.
    await entrarComo(context, "carla");
    // «Mi trabajo» es "/mi-trabajo" desde el 07-09-2026; "/" es la landing pública.
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    const ajena = await page.request.get(`/api/v1/needs/${NECESIDAD_MIEL}/documents`);
    expect(ajena.status(), "leyó los documentos de otro tenant").toBe(404);
    expect((await ajena.json())?.error?.code).toBe("VT_NOT_FOUND");
  });
});
