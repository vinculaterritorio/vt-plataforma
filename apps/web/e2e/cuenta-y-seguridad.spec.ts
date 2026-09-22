/**
 * La cuenta propia y la postura de seguridad — las dos puertas que faltaban.
 *
 * ──────────────────────────────────────────────────── EL DEFECTO QUE FIJAN
 *
 * Medido el 14-09-2026 con las tres personas del corpus sobre el producto en
 * marcha: Rodrigo veía trece enlaces, María catorce y Carla diecisiete, y
 * NINGUNO era cuenta, sesión ni seguridad. Quien opera el SaaS no tenía dónde
 * ver con qué identidad entró ni cuándo caduca lo que tiene abierto.
 *
 * ───────────────────────────────── POR QUÉ ESTA SUITE NO SE SALTA NADA NUNCA
 *
 * Ni un `test.skip` condicional. Si Carla dejara de ser administradora de
 * plataforma, el caso que mide la puerta de plataforma FALLA con el motivo
 * escrito, no se salta: una prueba que se salta sola cuando el fixture cambia es
 * cobertura que desaparece el día que hace falta. Este repositorio ya se
 * encontró un `vs01-aceptacion.spec.ts` que era la puerta T-QA entera y hacía
 * `test.skip(true)` en su segunda línea.
 *
 * Entra con `entrarComo`, que acuña una sesión REAL con la herramienta de la
 * API. No se usa `fixtures/mock-session.ts`: manda una cookie que el almacén
 * rechaza por forma antes de mirar la tabla, así que responde 401 y el spec cree
 * estar midiendo la pantalla.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { analizar, comoTexto } from "./axe";
import { consultar, valor, lit } from "./oraculo";

/** La navegación lateral. La tira del móvil se llama distinto a propósito. */
const menu = (page: Page) => page.getByRole("navigation", { name: "Principal" });

/**
 * ¿Qué dice el servidor de esta sesión? Se pregunta al API por la misma cookie
 * que lleva el navegador, para no deducir del HTML lo que se puede leer del
 * origen.
 */
async function sesionDelServidor(page: Page) {
  const respuesta = await page.request.get("/api/v1/session");
  expect(
    respuesta.ok(),
    `GET /session respondió ${respuesta.status()}: la sesión acuñada no vale y ` +
      `todo lo que midiera este caso sería la pantalla de acceso.`,
  ).toBe(true);
  return (await respuesta.json()) as {
    displayName: string;
    platformAdmin?: boolean;
    activeContext: { organizationName: string; role: string } | null;
  };
}

test.describe("la cuenta propia", () => {
  test("Rodrigo tiene su cuenta en el menú y no la seguridad de la plataforma", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

    await expect(
      menu(page).getByRole("link", { name: "Cuenta y sesión" }),
    ).toBeVisible();
    await expect(
      menu(page).getByRole("link", { name: "Seguridad" }),
    ).toHaveCount(0);
    // Ni el grupo entero: un encabezado «Plataforma» sin nada debajo sería una
    // puerta que se ve y no se abre.
    await expect(
      menu(page).getByRole("heading", { name: "Plataforma" }),
    ).toHaveCount(0);
  });

  test("y si teclea la dirección de Seguridad, no ve la postura: ve de quién es la pantalla", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/admin/seguridad", { waitUntil: "networkidle" });

    // No es un 404 ni una pantalla en blanco: la pantalla existe y explica.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seguridad");
    await expect(
      page.getByText("Esta pantalla es de quien administra la plataforma"),
    ).toBeVisible();

    // Y NADA de la postura: ni un bloque, ni el nombre de una variable.
    await expect(page.locator("section[aria-labelledby^='seg-']")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Proveedor de identidad" }),
    ).toHaveCount(0);
  });

  test("/cuenta de Rodrigo dice su organización y la ETIQUETA del rol, no el id", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/cuenta", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Cuenta y sesión",
    );

    const servidor = await sesionDelServidor(page);
    expect(
      servidor.activeContext?.role,
      "el corpus cambió: Rodrigo ya no entra como representante empresarial, " +
        "así que este caso mediría otra cosa",
    ).toBe("representante_empresarial");

    const donde = page.locator("section[aria-labelledby='cuenta-donde']");
    await expect(donde).toContainText(servidor.activeContext!.organizationName);
    await expect(donde).toContainText("Representante empresarial");

    /*
     * Lo que se LEE, no lo que hay en el DOM: `textContent` de <body> incluye
     * el contenido de los <script>, y el payload de Next mete ahí cadenas que
     * nadie ve. Medir eso daría rojos que no le pasan a ninguna persona.
     */
    const visible = await page.evaluate(() => document.body.innerText);

    // El id snake_case es lo que se persiste; en pantalla es una fuga del
    // modelo de datos (data/roles.md §4.4 punto 3).
    expect(
      visible,
      "el rol se está enseñando con su id de catálogo en vez de con su etiqueta",
    ).not.toContain("representante_empresarial");

    // Y el identificador interno de la identidad no se enseña: no le sirve a
    // quien mira la pantalla y sí a quien mira por encima del hombro.
    expect(visible).not.toContain(SEMILLA.rodrigo.identityId);
  });

  /*
   * EL DERECHO DE ACCESO, EN UN NAVEGADOR DE VERDAD.
   *
   * Esto no se puede medir por HTTP, y ahí está el motivo de que exista: el enlace
   * apunta a `/api/v1/mis-datos-personales`, que NO es una ruta de la aplicación
   * de Next. Si se hubiera escrito con `<Link>` —lo natural, y lo que hace el resto
   * de la pantalla— el router del cliente interceptaría el clic y enseñaría el 404
   * de Next en vez de descargar nada. La suite de la API seguiría verde porque el
   * endpoint responde perfectamente; lo que estaría roto es el único camino por el
   * que una persona llega a él.
   *
   * Por eso se espera el evento `download` y se LEE el archivo.
   */
  test("Rodrigo puede llevarse sus datos, y el archivo es suyo", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/cuenta", { waitUntil: "networkidle" });

    const bloque = page.locator("section[aria-labelledby='cuenta-datos']");
    await expect(bloque).toBeVisible();

    // Lo que NO puede incluir se dice en la pantalla, no sólo dentro del archivo.
    await expect(bloque).toContainText("qué NO incluye");

    const antes = Number(
      valor(
        `SELECT count(*) FROM privacy_request WHERE vt_identity_id = ${lit(
          SEMILLA.rodrigo.identityId,
        )}`,
      ),
    );

    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      bloque.getByRole("link", { name: /Descargar mis datos/ }).click(),
    ]);

    // El nombre del archivo lo pone el servidor con Content-Disposition.
    expect(descarga.suggestedFilename()).toMatch(/^mis-datos-\d{4}-\d{2}-\d{2}\.json$/);

    /*
     * El contenido se lee por el FLUJO que da Playwright, no con `readFileSync`
     * sobre la ruta temporal. Las dos formas funcionan; la diferencia la puso la
     * puerta: leer un archivo cuyo nombre es una variable dispara
     * `security/detect-non-literal-fs-filename`, el lint de este paquete tiene el
     * tope de avisos en 5, y esta línea lo subía a 6.
     *
     * Y el rojo llegó disfrazado, que es la parte que merece quedar escrita: al
     * fallar el lint, turbo abortó `@vt/api:test` a media corrida, así que el paso
     * SIGUIENTE de la puerta —«la suite corrió contra ESTA base»— dijo
     * «audit_event sigue en 0: la suite no tocó esta base, corrió contra otra».
     * Eso apunta a un problema de bases que no existía: los tests simplemente no
     * llegaron a terminar. Dos rojos, una sola causa.
     *
     * Silenciar la regla era lo cómodo y lo peor: el aviso es correcto y este flujo
     * no necesita tocar el sistema de archivos para nada.
     */
    const flujo = await descarga.createReadStream();
    const trozos: Buffer[] = [];
    for await (const trozo of flujo) trozos.push(Buffer.from(trozo));
    const texto = Buffer.concat(trozos).toString("utf8");
    const datos = JSON.parse(texto) as {
      identidad: string;
      persona: { full_name: string } | null;
      pendientes: { sinIdentidadQueLasAlcance: string[] };
    };

    // Es de quien pidió, contrastado contra la base.
    expect(datos.identidad).toBe(SEMILLA.rodrigo.identityId);
    const nombre = valor(
      `SELECT p.full_name FROM person p JOIN vt_identity i ON i.person_id = p.id
        WHERE i.id = ${lit(SEMILLA.rodrigo.identityId)}`,
    );
    expect(datos.persona?.full_name).toBe(nombre);

    // Y el hueco viaja dentro: callarlo sería la peor respuesta posible.
    expect(datos.pendientes.sinIdentidadQueLasAlcance.length).toBeGreaterThan(0);

    // Queda registro, y es UNO más: la ley obliga a poder demostrarlo.
    const despues = Number(
      valor(
        `SELECT count(*) FROM privacy_request WHERE vt_identity_id = ${lit(
          SEMILLA.rodrigo.identityId,
        )}`,
      ),
    );
    expect(despues).toBe(antes + 1);
  });

  test("el ítem activo del menú se anuncia con aria-current, y /cuenta pasa axe", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/cuenta", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
      timeout: 15_000,
    });

    const actual = menu(page).locator("a[aria-current='page']");
    await expect(actual).toHaveCount(1);
    await expect(actual).toHaveText("Cuenta y sesión");

    const infracciones = await analizar(page);
    expect(
      infracciones.length,
      comoTexto("/cuenta", infracciones),
    ).toBe(0);
  });
});

test.describe("la postura de seguridad de la plataforma", () => {
  /**
   * Este bloque RECLAMA el puesto de administración de plataforma si está
   * vacío, y hasta hoy no lo soltaba.
   *
   * El puesto es estado GLOBAL --una tabla de una sola fila, sin organización--,
   * así que dejarlo tomado no se le nota a este archivo: se le nota a
   * `modulo-a-gd1a.spec.ts`, cuyo caso «nadie lo administra» necesita
   * exactamente lo contrario y lleva rojo desde entonces. El daño de ensuciar
   * estado global nunca cae sobre quien ensucia; es el argumento entero de
   * [contaminación entre suites].
   *
   * Se suelta SÓLO lo que este archivo tomó --la bandera-- y nunca con un
   * `delete from platform_admin` a secas: si mañana el corpus siembra a alguien,
   * borrarlo todo rompería a un tercero por el mismo mecanismo que esto arregla.
   */
  let puestoReclamadoAqui = false;

  test.afterAll(() => {
    if (!puestoReclamadoAqui) return;
    consultar(`delete from platform_admin where vt_identity_id = ${lit(SEMILLA.carla.identityId)}`);
  });

  test("Carla ve «Seguridad», el enlace navega y la pantalla trae la postura real", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "carla");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });

    const servidorAntes = await sesionDelServidor(page);
    if (!servidorAntes.platformAdmin) {
      // El corpus no siembra platform_admin: el puesto se reclama. Sin esto el
      // caso medía «Carla no es admin» en vez de la puerta de Seguridad.
      // La marca ANTES del POST: si entra y algo de abajo falla, la limpieza
      // tiene que correr igual. Mismo orden que en modulo-a-gd1a.
      puestoReclamadoAqui = true;
      const reclamo = await page.request.post("/api/v1/admin/platform/actions/claim");
      // Idempotente: 200 OK (reclamado ahora) o 409 (ya era admin en corrida anterior).
      // El 409 ocurre si la base no se limpió entre corridas.
      expect(
        [200, 409].includes(reclamo.status()),
        `POST claim → ${reclamo.status()}: esperaba 200 (reclamado) o 409 (ya admin). ` +
          `Sin administradora de plataforma este caso no mide la pantalla de Seguridad.`,
      ).toBe(true);
      /*
       * Y hay que VOLVER A PINTAR. El menú se armó arriba, en el `goto`, cuando
       * Carla todavía no tenía el puesto: reclamarlo por el API no repinta nada,
       * así que el enlace «Seguridad» seguía sin existir y el caso moría en la
       * aserción de abajo con «element(s) not found».
       *
       * No se veía porque en la suite completa alguien reclamaba el puesto ANTES
       * que este caso, y entonces el `if` no entraba: la rama del reclamo sólo se
       * ejecuta sobre una base donde nadie lo tiene, que es justo donde nadie la
       * miraba. Probar con el camino corto puesto no es probar el largo.
       */
      await page.reload({ waitUntil: "networkidle" });
    }

    const servidor = await sesionDelServidor(page);
    expect(
      servidor.platformAdmin,
      `Carla (${SEMILLA.carla.identityId}) no es administradora de plataforma en esta base. ` +
        `Este caso mide la puerta de plataforma y sin ella no mide nada, así que falla ` +
        `en vez de saltarse: inserta su identidad en platform_admin o cambia la persona ` +
        `de este spec a la que lo sea.`,
    ).toBe(true);

    const enlace = menu(page).getByRole("link", { name: "Seguridad" });
    await expect(enlace).toBeVisible();
    await enlace.click();
    await page.waitForURL("**/admin/seguridad");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Seguridad");
    // La pantalla REAL, no el mensaje de «esto no es tuyo» ni el degradado de
    // error: los cuatro bloques de postura más el de dónde se opera.
    await expect(page.locator("section[aria-labelledby='seg-mfa']")).toBeVisible();
    await expect(page.locator("section[aria-labelledby='seg-idp']")).toBeVisible();
    await expect(page.locator("section[aria-labelledby='seg-sesion']")).toBeVisible();
    await expect(page.locator("section[aria-labelledby='seg-dev']")).toBeVisible();
    /*
     * Y ningún aviso de error DENTRO del contenido.
     *
     * Acotado a `#contenido` y no a la página entera por un motivo medido: Next
     * pone su propio `role="alert"` —el anunciador de ruta, que dice el título
     * de la pantalla a quien usa lector de pantalla— y ése aparece siempre. Sin
     * el acotamiento, este caso fallaba con «Seguridad» como texto del supuesto
     * error.
     */
    await expect(page.locator("#contenido [role='alert']")).toHaveCount(0);
  });

  test("el registro de incidentes se LEE en la pantalla, y dice lo que falta decidir", async ({
    page,
    context,
  }) => {
    /*
     * Las tres rutas de `/admin/incidents` existían desde la migración 0043 y
     * NINGUNA pantalla las alcanzaba: medido el 19-09-2026, cero archivos del front
     * mencionaban `incidents`. Un registro que sólo se opera con `curl` no es un
     * registro: es una tabla.
     *
     * Y lo que la sección existe para decir --que hay un incidente abierto SIN
     * decidir si hay que notificarlo a la Agencia-- es exactamente el hueco que
     * `data/privacidad.md` §4 señalaba en el mapeo de la Ley 21.719.
     */
    const titulo = `VTQA-INC ${Date.now().toString(36)} acceso indebido de prueba`;
    consultar(
      `insert into security_incident
         (detected_at, severity, title, scope, impact, actions, reported_by)
       values (now(), 'alta', ${lit(titulo)}, 'alcance de la prueba de navegador',
               'impacto de la prueba de navegador', 'acciones de la prueba de navegador',
               '00000000-0000-4000-8000-000000000033')`,
    );

    try {
      await entrarComo(context, "carla");
      await page.goto("/admin/seguridad", { waitUntil: "networkidle" });

      const bloque = page.locator("section[aria-labelledby='seg-incidentes']");
      await expect(bloque, "la sección de incidentes no llegó a la pantalla").toBeVisible();
      await expect(bloque).toContainText(titulo);
      // Lo que hay que mirar, dicho con palabras y no con un código.
      await expect(bloque).toContainText(/sin decidir si hay que notificar/);

      /*
       * Y el plazo NO se pinta: está sin decidir (P-04), y enseñar una fecha
       * calculada afirmaría cuándo vence algo que nadie ha fijado.
       */
      await expect(bloque).toContainText(/no está fijado en este producto/);
    } finally {
      consultar(`delete from security_incident where title = ${lit(titulo)}`);
    }
  });

  test("nadie ve el segundo factor dado por activo", async ({ page, context }) => {
    await entrarComo(context, "carla");
    // Misma precarga que el caso anterior: sin platformAdmin la ruta redirige o
    // muestra vacío y el bloque MFA «no aparece» por fixture, no por producto.
    const ses = await sesionDelServidor(page);
    if (!ses.platformAdmin) {
      const reclamo = await page.request.post("/api/v1/admin/platform/actions/claim");
      // Idempotente: 200 OK (reclamado ahora) o 409 (ya era admin en corrida anterior)
      expect(
        [200, 409].includes(reclamo.status()),
        `POST claim → ${reclamo.status()}: esperaba 200 o 409`,
      ).toBe(true);
    }
    await page.goto("/admin/seguridad", { waitUntil: "networkidle" });

    const mfa = page.locator("section[aria-labelledby='seg-mfa']");
    // Si el bloque no está, este caso no puede medir nada: falla en vez de
    // pasar en vacío sobre una pantalla que no llegó a pintarse.
    await expect(
      mfa,
      "no salió el bloque del segundo factor: sin él esta comprobación no mide nada",
    ).toBeVisible({ timeout: 15_000 });

    /*
     * 1. El contrato NO tiene un estado que signifique «activo». Los tres
     *    posibles son no_aplicable, no_gestionable y no_verificable. Se lee del
     *    atributo y no de la prosa: el titular lo redacta el servidor y puede
     *    cambiar de palabras sin cambiar de significado.
     */
    await expect(mfa).toHaveAttribute(
      "data-estado",
      /^(no_aplicable|no_gestionable|no_verificable)$/,
    );

    /*
     * 2. Ni un control. Un interruptor de MFA en un panel que no administra el
     *    MFA es un mando desconectado, y la persona que lo mueva creerá haberlo
     *    activado.
     */
    expect(
      await mfa.locator("input, button, select, [role='switch'], [role='checkbox']").count(),
      "el bloque del segundo factor tiene un control: aquí no hay nada que encender",
    ).toBe(0);

    /*
     * 3. Ningún elemento de la PÁGINA es una etiqueta afirmativa suelta. Así es
     *    como un panel miente sin escribir una frase: un badge que pone
     *    «Activo» al lado del rótulo MFA. Se mira la página entera, no sólo el
     *    bloque, porque el badge podría estar en la cabecera.
     */
     const afirmativos = await page.evaluate(() => {
      const sospechosas = /^(activo|activa|activado|activada|habilitado|habilitada|s[íi]|on|enabled|ok)$/i;
      return [...document.querySelectorAll("body *")]
        .filter((el) => el.children.length === 0)
        .map((el) => (el.textContent ?? "").trim())
        .filter((t) => sospechosas.test(t));
    });
    expect(
      afirmativos,
      "hay una etiqueta afirmativa suelta en la pantalla: eso es cómo se lee «MFA activo»",
    ).toEqual([]);

    /*
     * 4. Y la limitación está escrita, no sólo ausente. Callarla dejaría que la
     *    ausencia se leyera como «no hace falta».
     */
    await expect(mfa).toContainText(
      /no (?:lo )?(?:administra|gestiona|puede|sabe)|proveedor de identidad/i,
    );
  });
});
