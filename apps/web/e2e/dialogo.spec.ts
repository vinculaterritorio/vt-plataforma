/**
 * El diálogo modal, medido donde el modal existe de verdad.
 *
 * `packages/ui/src/components/dialog/dialog.test.tsx` tuvo siete pruebas en
 * `it.skip` desde el commit `7aadfd4`, cuyo mensaje sólo dice «desactivar Dialog
 * tests» y no da el motivo. El motivo, medido volviéndolas a encender en una
 * copia: jsdom no implementa `HTMLDialogElement.showModal` ni `.close`, y las
 * siete morían con «dialog.showModal is not a function». Desde el 02-10-2026
 * ese fichero mide sólo el contrato del componente (qué llama y qué atributos
 * pone), con espías que no emulan un modal; lo de abajo sigue siendo de aquí.
 *
 * La salida fácil habría sido un polyfill en el arranque de vitest. Eso las
 * pone verdes midiendo un modal de mentira: el foco que entra al abrir, el
 * fondo inerte, el `::backdrop` que recibe el clic y el foco que vuelve al
 * cerrar son EXACTAMENTE lo que jsdom no puede emular. Siete verdes que no
 * miran nada son peores que siete saltadas, porque las saltadas al menos se
 * ven en el recuento.
 *
 * Así que se miden aquí, en un navegador de verdad, sobre el único diálogo que
 * el producto monta hoy: el de otorgar membresía de `/memberships`. Cada prueba
 * de abajo dice qué defecto caza; las que no cazan ninguno no están.
 *
 * La sesión se acuña por fuera (`sesion.ts`): no se enciende `AUTH_DEV_LOGIN`.
 *
 * QUIÉN LO ABRE, DESDE #342. Lo abría María, gestora institucional de la
 * UnACh. Desde la decisión del dueño del 07-10-2026 (L-196) otorgar membresías
 * es sólo de la administración de la plataforma con membresía en la
 * organización, así que el diálogo lo abre una administradora sembrada por
 * este archivo (`administracion.ts`). María pasa a ser una de las contracaras
 * de abajo: entra a la misma pantalla y el botón que abre no está.
 */
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { analizar, comoTexto } from "./axe";
import { sembrarAdministradora, retirarSembradas, type Administradora } from "./administracion";

/** Quien abre el diálogo: plataforma, con membresía en la UnACh como contexto. */
let administradora: Administradora;

test.beforeAll(() => {
  administradora = sembrarAdministradora(
    `dlg-${Date.now().toString(36)} Administradora`,
    SEMILLA.maria.organizationId,
    "gestor_institucional",
  );
});

test.afterAll(() => {
  retirarSembradas(administradora);
});

/** El botón que abre. Su nombre accesible viene del `aria-label`, no del texto. */
const NOMBRE_DISPARADOR = "Abrir diálogo para otorgar membresía";

async function abrirElDialogo(page: Page) {
  const disparador = page.getByRole("button", { name: NOMBRE_DISPARADOR });
  await expect(disparador, "no salió el botón que abre el diálogo").toBeVisible({
    timeout: 15_000,
  });
  await disparador.click();
  // Por SU título y no `locator("dialog")` a secas: desde que `/memberships`
  // monta también el de confirmar la revocación (cerrado, pero en el DOM), el
  // selector genérico casaba con dos y el modo estricto lo rechazaba —medido en
  // #234: cinco rojos que no decían nada del modal—.
  const dialogo = page.locator('dialog[aria-labelledby="grant-membership-title"]');
  await expect(dialogo).toBeVisible();
  return { disparador, dialogo };
}

/** Dónde está el foco: dentro del diálogo, o fuera y en qué. */
function dondeEstaElFoco(page: Page) {
  return page.evaluate(() => {
    const activo = document.activeElement as HTMLElement | null;
    return {
      dentro: Boolean(activo?.closest("dialog")),
      etiqueta: activo?.tagName ?? "ninguno",
      nombre: activo?.getAttribute("aria-label") ?? activo?.textContent?.trim().slice(0, 40) ?? "",
    };
  });
}

test.describe("el diálogo modal", () => {
  test.beforeEach(async ({ context, page }) => {
    await entrarComo(context, administradora.sesion);
    await page.goto("/memberships", { waitUntil: "networkidle" });
  });

  test("se abre y el foco entra dentro", async ({ page }) => {
    // Si el foco se queda fuera, quien navega con teclado abre el diálogo y
    // sigue tabulando por la página de detrás sin enterarse de que se abrió.
    await abrirElDialogo(page);
    const foco = await dondeEstaElFoco(page);
    expect(foco.dentro, `el foco se quedó fuera, en ${foco.etiqueta} «${foco.nombre}»`).toBe(true);
  });

  test("el fondo queda inerte: tabulando no se cae en nada del fondo", async ({ page }) => {
    // Ésta es la razón de usar `showModal()` y no el atributo `open`. Con `open`
    // el diálogo se ve igual, se prueba igual con jsdom, y el tabulador se
    // pasea por los enlaces de detrás.
    //
    // Medido: cada cuatro pulsaciones el foco pasa por BODY. Eso NO es una
    // fuga —es el punto donde el navegador sale de la página hacia su propia
    // barra— y BODY no es enfocable. Lo que sería un defecto es aterrizar en un
    // enlace, un botón o un campo del fondo, y eso es lo que se cuenta.
    await abrirElDialogo(page);
    const fugas: string[] = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const foco = await dondeEstaElFoco(page);
      if (!foco.dentro && foco.etiqueta !== "BODY") {
        fugas.push(`tras ${i + 1} tabuladores: ${foco.etiqueta} «${foco.nombre}»`);
      }
    }
    expect(fugas, "el foco se escapó a un elemento del fondo").toEqual([]);
  });

  test("el fondo queda inerte: un enlace de detrás no navega", async ({ page }) => {
    // La mitad que no admite interpretación. Con el modal abierto, el clic lo
    // recibe el `::backdrop`; si el diálogo se abriera sin `showModal()`, este
    // clic se llevaría a quien mira a otra pantalla con el formulario a medias.
    const { dialogo } = await abrirElDialogo(page);
    const antes = page.url();

    await page
      .getByRole("link", { name: /necesidades/i })
      .first()
      .click({ force: true, timeout: 3_000 })
      .catch(() => {
        /* que el clic no llegue es exactamente lo correcto */
      });

    // Las dos juntas, y ninguna sola: que el diálogo se cierre prueba que el
    // clic SÍ se entregó en esas coordenadas —lo recibió el `::backdrop`— y que
    // la URL no cambie prueba que no llegó al enlace que había debajo. Sólo con
    // la segunda, un clic que no se hubiera entregado pasaría igual.
    await expect(dialogo, "el clic no llegó a entregarse: el diálogo sigue abierto").toBeHidden();
    expect(page.url(), "el enlace del fondo navegó con el modal abierto").toBe(antes);
  });

  test("Escape cierra", async ({ page }) => {
    const { dialogo } = await abrirElDialogo(page);
    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
  });

  test("el clic en el fondo cierra", async ({ page }) => {
    const { dialogo } = await abrirElDialogo(page);
    // La esquina: fuera del rectángulo del diálogo en los dos ejes.
    await page.mouse.click(5, 5);
    await expect(dialogo).toBeHidden();
  });

  test("el clic DENTRO no cierra", async ({ page }) => {
    // El otro lado del anterior. Sin esto, un componente que cerrara con
    // cualquier clic —incluido el del campo de búsqueda— pasaría la prueba de
    // arriba y sería inservible.
    const { dialogo } = await abrirElDialogo(page);
    await dialogo.getByText(/otorgar membresía en/i).click();
    await expect(dialogo).toBeVisible();
  });

  test("el botón de cerrar se alcanza con el teclado y cierra", async ({ page }) => {
    const { dialogo } = await abrirElDialogo(page);
    const cerrar = dialogo.getByRole("button", { name: "Cerrar diálogo" });
    await cerrar.focus();
    await page.keyboard.press("Enter");
    await expect(dialogo).toBeHidden();
  });

  test("tiene nombre accesible y descripción, y los dos apuntan a algo", async ({ page }) => {
    // `aria-labelledby` apuntando a un id que no existe deja el diálogo sin
    // nombre y el atributo puesto: se ve correcto en el código y un lector de
    // pantalla anuncia «diálogo» a secas.
    const { dialogo } = await abrirElDialogo(page);
    const resuelto = await dialogo.evaluate((d) => {
      const texto = (attr: string) => {
        const id = d.getAttribute(attr);
        if (!id) return null;
        return document.getElementById(id)?.textContent?.trim() ?? "";
      };
      return { nombre: texto("aria-labelledby"), descripcion: texto("aria-describedby") };
    });
    expect(resuelto.nombre, "aria-labelledby no resuelve a ningún texto").toBeTruthy();
    expect(resuelto.descripcion, "aria-describedby no resuelve a ningún texto").toBeTruthy();
  });

  test("axe no encuentra ninguna infracción con el diálogo abierto", async ({ page }) => {
    // El barrido de `accesibilidad.spec.ts` mide las pantallas con todos los
    // diálogos cerrados, así que hasta hoy el contenido de este formulario
    // —seis campos— no lo había mirado nadie.
    await abrirElDialogo(page);
    const infracciones = await analizar(page);
    expect(infracciones, comoTexto("/memberships con el diálogo abierto", infracciones)).toEqual([]);
  });

  test("al cerrar, el foco vuelve al botón que lo abrió", async ({ page }) => {
    // Sin esto el foco vuelve al principio del documento y quien cerró el
    // diálogo tiene que recorrer la página entera para volver a donde estaba.
    const { dialogo } = await abrirElDialogo(page);
    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    const foco = await dondeEstaElFoco(page);
    expect(foco.nombre, `el foco quedó en ${foco.etiqueta} «${foco.nombre}»`).toBe(
      NOMBRE_DISPARADOR,
    );
  });
});

test("la gestora de la organización ve la lista y NO el botón que abre: la pantalla dice quién administra", async ({
  context,
  page,
}) => {
  /*
   * La contracara que nació con #342. Hasta el 07-10-2026 María ERA quien abría
   * este diálogo, y las diez pruebas de arriba entraban con ella. Ahora ve
   * quiénes integran su organización, en sólo lectura.
   */
  await entrarComo(context, "maria");
  await page.goto("/memberships", { waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { level: 1, name: "Membresías" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("row").filter({ hasText: "María Fuentes" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: NOMBRE_DISPARADOR })).toHaveCount(0);
  await expect(page.locator('dialog[aria-labelledby="grant-membership-title"]')).toHaveCount(0);
  await expect(page.locator("main")).toContainText("Las membresías las administra la plataforma");
  await expect(page.locator("main")).toContainText("pídeselo a la administración de VinculaTerritorio");
});

test("quien no puede ni ver las membresías no ve el botón que abre", async ({ context, page }) => {
  // Rodrigo es representante_empresarial: la pantalla tiene que decírselo, no
  // ofrecerle un diálogo que el API le va a rechazar. Desde #342 lo que su rol
  // no permite es VER —administrar no lo permite ningún rol de organización—.
  await entrarComo(context, "rodrigo");
  await page.goto("/memberships", { waitUntil: "networkidle" });

  // El texto dice AHORA en qué organización, y no es cosmético: el 09-09-2026
  // decía «pídeselo a un gestor de X» a alguien que era gestor de X en otra de
  // sus membresías. Se comprueba con la organización dentro para que el mensaje
  // no pueda volver a quedarse en un «tu rol» sin sujeto.
  await expect(
    page.getByText(/tu rol en .+ no permite ver las membresías/i),
    "el aviso no dice en qué organización no puede",
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: NOMBRE_DISPARADOR })).toHaveCount(0);

  /*
   * Y LA SALIDA. Rodrigo tiene una sola membresía, así que para él no hay otro
   * contexto que sirva — y eso también hay que decirlo: cerrar la puerta con
   * claridad ahorra la búsqueda. Lo que NO puede salir es «no se pudo
   * comprobar», que es el estado de cuando `/contexts` falla; si apareciera
   * aquí, el aviso estaría tapando un error de red con una respuesta.
   */
  await expect(
    page.getByText(/ninguno de tus contextos permite ver membresías/i),
    "no dice si alguno de sus contextos serviría",
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.getByText(/no se pudo comprobar/i),
    "el aviso salió en su estado de «no lo sé» con la consulta funcionando",
  ).toHaveCount(0);
});

test("y quien SÍ puede desde otro contexto ve el camino, no un callejón", async ({
  context,
  page,
}) => {
  /*
   * El caso que destapó todo esto, fijado desde fuera. María en su membresía de
   * industria no puede ver las membresías de la UnACh, pero SÍ es gestora
   * institucional de esa misma universidad y gestora regional en Ñuble. La
   * pantalla le decía «pídeselo a un gestor de la Universidad Adventista», que
   * era mandarla a pedírselo a sí misma. Desde #342 el camino que se le enseña
   * es para VER la lista: administrarla no se lo da ninguno de sus contextos, y
   * la pantalla no se lo promete.
   *
   * Se entra como `mariaIndustria` y no como `maria` a propósito: el rol se pide
   * por su nombre porque el orden de la consulta no lo garantizaba.
   */
  await entrarComo(context, "mariaIndustria");
  await page.goto("/memberships", { waitUntil: "networkidle" });

  await expect(page.getByRole("button", { name: NOMBRE_DISPARADOR })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /gestor institucional en/i }),
    "no ofrece el contexto suyo que sí puede",
  ).toBeVisible({ timeout: 15_000 });

  // Lo que ese contexto le permite es ver, y se dice con ese verbo.
  await expect(page.locator("main")).toContainText(/ver membresías/i);
  await expect(
    page.locator("main"),
    "promete administrar a quien ningún contexto se lo permite",
  ).not.toContainText(/administrar membresías/i);

  // El rol se nombra en castellano: el identificador del catálogo no se enseña.
  await expect(
    page.getByText(/gestor_institucional/),
    "enseñó el identificador crudo de la base a una persona",
  ).toHaveCount(0);
});

/*
 * Un diálogo que se DESMONTA abierto (foco al desmontar un Dialog).
 *
 * `/memberships` deja su diálogo montado y le cambia `open`: al pasar a
 * `false` el componente llama a `close()` y el NAVEGADOR devuelve el foco a
 * quien lo abrió. Pero `/admin/users` (y `SubstituteMembership`) lo montan con
 * `{condición && <Dialog open …>}`: al cerrar, el `<dialog>` desaparece del
 * documento todavía abierto, nadie llama a `close()` y el foco, que estaba
 * dentro, no tiene adónde volver. Medido en Chromium el 05-10-2026: caía a
 * <body>.
 *
 * jsdom no puede medirlo —no hay modal ni inercia—; aquí sí.
 */
test.describe("un diálogo que se desmonta abierto (/admin/users)", () => {
  const TITULO = 'dialog[aria-labelledby="titulo-asignar"]';

  async function abrirAsignacion(page: Page) {
    const abrir = page.getByRole("button", { name: /^(Asignar|Añadir) organización$/ }).first();
    await expect(abrir).toBeVisible({ timeout: 15_000 });
    await abrir.focus();
    await page.keyboard.press("Enter");
    const dialogo = page.locator(TITULO);
    await expect(dialogo).toBeVisible();
    expect((await dondeEstaElFoco(page)).dentro, "al abrir, el foco no entró al diálogo").toBe(true);
    return { abrir, dialogo };
  }

  /*
   * Sólo se mide el FOCO, así que el API se sirve desde aquí, como en
   * `admin-users-ancho.spec.ts`: una sesión de administración de plataforma y
   * una persona. La cookie es de relleno —el middleware sólo mira que exista— y
   * ninguna petición llega al API: no depende del asiento de plataforma, que
   * otro spec otorga y retira.
   */
  /** Las membresías que el API «tiene» de la persona: asignar con éxito añade una. */
  let membresias: Array<Record<string, unknown>> = [];
  /** Las asignaciones que llegaron al API de mentira, con su cuerpo. */
  let asignaciones: Array<{ ruta: string; cuerpo: unknown }> = [];
  /** Si no es null, la respuesta de asignar espera a que la prueba la suelte. */
  let retenida: Promise<void> | null = null;

  test.beforeEach(async ({ page, baseURL }) => {
    membresias = [];
    asignaciones = [];
    retenida = null;
    await page.context().addCookies([{ name: "vt_sid", value: "relleno-de-foco", url: baseURL! }]);
    await page.route("**/api/v1/**", async (route) => {
      const ruta = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "");
      const json = (body: unknown) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      if (route.request().method() === "POST" && ruta.endsWith("/actions/assign-organization")) {
        const cuerpo = route.request().postDataJSON() as { organizationId: string; role: string };
        asignaciones.push({ ruta, cuerpo });
        // Guardar tarda lo que tarda una red de verdad: varios fotogramas con
        // el botón en «Asignando…». Con respuesta instantánea, lo que pasa
        // mientras se guarda se ve unas corridas sí y otras no.
        await (retenida ?? new Promise((r) => setTimeout(r, 300)));
        membresias = [
          {
            membershipId: "m-nueva",
            organizationId: cuerpo.organizationId,
            organizationName: "Organización de prueba",
            role: cuerpo.role,
            status: "active",
          },
        ];
        return json({
          resultado: "creada",
          membershipId: "m-nueva",
          organizationId: cuerpo.organizationId,
          organizationName: "Organización de prueba",
          role: cuerpo.role,
        });
      }
      if (ruta === "/session") {
        return json({
          identityId: "00000000-0000-4000-8000-000000000999",
          displayName: "Administración de plataforma",
          activeContext: null,
          availableContexts: 0,
          contextState: "NO_MEMBERSHIPS",
          platformAdmin: true,
          actingOrganization: null,
        });
      }
      if (ruta === "/admin/persons/directory") {
        return json([
          {
            personId: "p-1",
            vtIdentityId: "00000000-0000-4000-8000-000000000901",
            fullName: "Persona sin organización",
            email: "persona@ejemplo.cl",
            deactivated: false,
            memberships: membresias,
          },
        ]);
      }
      // #333: el catálogo del diálogo sale de la lista de PLATAFORMA, que trae
      // el tipo de cada organización; de él depende qué rol se ofrece.
      if (ruta === "/admin/organizations") {
        return json([
          { organizationId: "org-1", organizationName: "Organización de prueba", kind: "universidad" },
        ]);
      }
      if (ruta.startsWith("/organizations")) return json([{ id: "org-1", legalName: "Organización de prueba" }]);
      return json([]);
    });
    await page.goto("/admin/users", { waitUntil: "networkidle" });
  });

  test("«Cancelar» devuelve el foco al botón que lo abrió, no a <body>", async ({ page }) => {
    const { abrir, dialogo } = await abrirAsignacion(page);
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo).toHaveCount(0);
    const foco = await dondeEstaElFoco(page);
    expect(foco.etiqueta, `el foco quedó en ${foco.etiqueta} «${foco.nombre}»`).not.toBe("BODY");
    await expect(abrir).toBeFocused();
  });

  test("Escape hace lo mismo", async ({ page }) => {
    const { abrir, dialogo } = await abrirAsignacion(page);
    await page.keyboard.press("Escape");
    await expect(dialogo).toHaveCount(0);
    const foco = await dondeEstaElFoco(page);
    expect(foco.etiqueta, `el foco quedó en ${foco.etiqueta} «${foco.nombre}»`).not.toBe("BODY");
    await expect(abrir).toBeFocused();
  });

  /*
   * ASIGNAR CON ÉXITO (#324). Cancelar y Escape cierran sin que la pantalla
   * cambie; guardar no: el diálogo se desmonta, la lista se vuelve a pedir y la
   * fila se repinta —el botón que abrió pasa de «Asignar organización» a
   * «Añadir organización»—. El foco tiene que acabar en quien abrió si sigue en
   * el documento, o en `main#contenido`; nunca en <body>.
   *
   * Se apunta CADA sitio por el que pasa el foco, no sólo el último: un paso
   * por <body> que luego se corrige solo también deja a un lector de pantalla
   * anunciando el principio del documento.
   */
  test("«Asignar» con éxito: el foco vuelve a quien abrió (o a main#contenido), nunca a <body>", async ({
    page,
  }) => {
    const { abrir, dialogo } = await abrirAsignacion(page);
    await dialogo.getByLabel("Organización").selectOption({ label: "Organización de prueba" });
    await dialogo.getByLabel("Rol con el que entra").selectOption({ index: 1 });

    // Desde aquí, cada cambio de foco queda apuntado.
    await page.evaluate(() => {
      const paso: string[] = [];
      (window as unknown as { __foco: string[] }).__foco = paso;
      const apuntar = () => {
        const a = document.activeElement as HTMLElement | null;
        const que =
          !a || a === document.body
            ? // Con el diálogo todavía abierto no es el desmontaje: es otra cosa.
              "BODY" + (document.querySelector("dialog[open]") ? " (con el diálogo abierto)" : "")
            : a.tagName +
              (a.id ? "#" + a.id : "") +
              // De un botón, cuál: «Asignar» y quien abrió son los dos BUTTON.
              (a.tagName === "BUTTON" ? " «" + (a.textContent ?? "").trim().slice(0, 24) + "»" : "") +
              (a.closest("dialog") ? " (en el diálogo)" : "");
        if (paso[paso.length - 1] !== que) paso.push(que);
      };
      // Dónde llega el foco (`focusin`) y dónde está en cada FOTOGRAMA: lo que
      // se pinta. Entre un `focusout` y su `focusin` el activo es <body> siempre,
      // en cualquier navegador: eso no es una caída, y por eso no se mira ahí.
      document.addEventListener("focusin", apuntar, true);
      const cadaFotograma = () => {
        apuntar();
        requestAnimationFrame(cadaFotograma);
      };
      requestAnimationFrame(cadaFotograma);
      apuntar();
    });

    /*
     * Con el TECLADO, y pulsando de más (#338): Enter, y mientras «Asignando…»
     * sigue en pantalla, otro Enter y un Espacio. El botón conserva el foco
     * mientras guarda —por eso las pulsaciones le llegan— y se niega a
     * activarse otra vez: la asignación sale UNA vez.
     */
    let soltar = () => {};
    retenida = new Promise<void>((r) => (soltar = r));
    await dialogo.getByRole("button", { name: "Asignar", exact: true }).focus();
    await page.keyboard.press("Enter");
    // La petición ya salió y su respuesta está retenida: el botón está guardando.
    await expect.poll(() => asignaciones.length).toBe(1);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    // Un par de fotogramas con el botón guardando, para que el recorrido los vea.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    soltar();
    await expect(dialogo).toHaveCount(0);
    // Se guardó de verdad (contra el API de mentira), una sola vez, y la pantalla lo dice.
    expect(asignaciones, "pulsar de más mientras guarda no puede asignar dos veces").toHaveLength(1);
    await expect(page.getByRole("status").filter({ hasText: "queda en Organización de prueba" })).toBeVisible();
    // La fila ya se repintó con la membresía nueva.
    await expect(page.getByRole("button", { name: "Añadir organización" }).first()).toBeVisible();

    const foco = await dondeEstaElFoco(page);
    const recorrido = await page.evaluate(() => (window as unknown as { __foco: string[] }).__foco);
    const destino = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return { esMain: a?.id === "contenido" && a.tagName === "MAIN", conectado: Boolean(a?.isConnected) };
    });
    // A test-results salvo con VT_E2E_GUARDAR_EVIDENCIA=1: la suite no debe ensuciar el árbol.
    const dir =
      process.env.VT_E2E_GUARDAR_EVIDENCIA === "1"
      ? path.join(__dirname, "..", "..", "..", "gobernanza", "evidencia", "issue-324")
      : path.join(__dirname, "..", "test-results", "evidencia-issue-324");
    await page.screenshot({ path: path.join(dir, "admin-users-asignar-con-exito-foco.png") });
    console.log(
      "[foco] /admin/users tras asignar: " + foco.etiqueta + " «" + foco.nombre + "» · recorrido: " + recorrido.join(" → "),
    );

    expect(foco.etiqueta, "el foco quedó en <body> tras guardar (recorrido: " + recorrido.join(" → ") + ")").not.toBe(
      "BODY",
    );
    expect(destino.conectado, "el foco quedó en un nodo que ya no está en el documento").toBe(true);
    const enQuienAbrio = await abrir.evaluate((el) => el === document.activeElement);
    expect(
      enQuienAbrio || destino.esMain,
      "el foco no está ni en quien abrió ni en main#contenido: " + foco.etiqueta + " «" + foco.nombre + "»",
    ).toBe(true);
    /*
     * Ni un fotograma con el foco en <body>: ni al DESMONTARSE el diálogo
     * (#324) ni MIENTRAS SE GUARDA (#338). Lo segundo estuvo escrito y sin
     * afirmar: «Asignar» se deshabilitaba con el foco puesto y el navegador se
     * lo quitaba («BODY (con el diálogo abierto)»). El `Button` en `loading`
     * ya no es un `disabled` nativo, así que ahora se afirma.
     */
    expect(
      recorrido.filter((p) => p.startsWith("BODY")),
      "el foco pasó por <body>: " + recorrido.join(" → "),
    ).toEqual([]);
  });
});

/**
 * El botón que guarda, medido donde el foco existe de verdad (#338).
 *
 * El `Button` de `@vt/ui` en `loading` era un `disabled` nativo, y un control
 * que se deshabilita con el foco puesto lo suelta: en cada guardado el foco
 * pasaba por <body>. jsdom no lo reproduce —no le quita el foco a un control
 * deshabilitado—, así que `button.test.tsx` afirma la causa y aquí se mide el
 * efecto, en Chromium:
 *
 *   · mientras guarda, el foco no pasa por <body>, ni desde el campo ni desde
 *     el botón;
 *   · la escritura sale UNA vez por mucho que se insista: Enter repetido desde
 *     el campo (el envío implícito del formulario), Enter y Espacio sobre el
 *     botón, y doble clic;
 *   · el botón que guarda se ve como el deshabilitado —mismos colores y mismo
 *     cursor, en los dos temas— y conserva su anillo de foco.
 *
 * Sobre el alta de `/admin/organizations`: un `<form>` con su botón
 * `type="submit"`. Sólo se miden el foco y cuántas veces sale la petición, así
 * que el API se sirve desde aquí, como en el bloque de `/admin/users` de arriba: la cookie es de
 * relleno y ninguna petición llega al API.
 *
 * Vive en este fichero y no en uno propio porque `playwright.config.ts` sólo
 * colecciona los specs de su lista.
 */
const NOMBRE = "Organización de la prueba del botón";

/** Apunta cada sitio por el que pasa el foco a partir de ahora. */
async function grabarFocoDelBoton(page: Page) {
  await page.evaluate(() => {
    const paso: string[] = [];
    (window as unknown as { __foco: string[] }).__foco = paso;
    const apuntar = () => {
      const a = document.activeElement as HTMLElement | null;
      const que =
        !a || a === document.body
          ? "BODY"
          : a.tagName +
            (a.id ? "#" + a.id : "") +
            (a.tagName === "BUTTON" ? " «" + (a.textContent ?? "").trim().slice(0, 28) + "»" : "");
      if (paso[paso.length - 1] !== que) paso.push(que);
    };
    // Dónde llega el foco (`focusin`) y dónde está en cada FOTOGRAMA.
    document.addEventListener("focusin", apuntar, true);
    const cadaFotograma = () => {
      apuntar();
      requestAnimationFrame(cadaFotograma);
    };
    requestAnimationFrame(cadaFotograma);
    apuntar();
  });
}
const recorridoDelFoco = (page: Page) =>
  page.evaluate(() => (window as unknown as { __foco: string[] }).__foco);

const dosFotogramas = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

test.describe("el botón que guarda (/admin/organizations)", () => {
  /** Las altas que llegaron al API de mentira. */
  let altas: unknown[] = [];
  /** La respuesta del alta espera a que la prueba la suelte. */
  let soltar = () => {};

  test.beforeEach(async ({ page, baseURL }) => {
    altas = [];
    const retenida = new Promise<void>((r) => (soltar = r));
    await page.context().addCookies([{ name: "vt_sid", value: "relleno-de-foco", url: baseURL! }]);
    await page.route("**/api/v1/**", async (route) => {
      const ruta = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "");
      const json = (body: unknown) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      if (route.request().method() === "POST" && ruta === "/admin/organizations") {
        altas.push(route.request().postDataJSON());
        await retenida;
        return json({ organizationId: "org-nueva", organizationName: NOMBRE, kind: "universidad" });
      }
      if (ruta === "/session") {
        return json({
          identityId: "00000000-0000-4000-8000-000000000999",
          displayName: "Administración de plataforma",
          activeContext: null,
          availableContexts: 0,
          contextState: "NO_MEMBERSHIPS",
          platformAdmin: true,
          actingOrganization: null,
        });
      }
      return json([]);
    });
    await page.goto("/admin/organizations", { waitUntil: "networkidle" });
  });

  test("guardando conserva el foco, no envía dos veces y se ve como el deshabilitado", async ({ page }) => {
    const boton = page.getByRole("button", { name: "Dar de alta organización" });
    const nombre = page.getByRole("textbox", { name: /Nombre legal/ });
    await expect(boton).toBeVisible({ timeout: 15_000 });

    /** Lo que se pinta del botón: colores, cursor y alto. */
    const aspecto = () =>
      boton.evaluate((el) => {
        const e = getComputedStyle(el);
        return {
          fondo: e.backgroundColor,
          texto: e.color,
          borde: e.borderTopColor,
          cursor: e.cursor,
          alto: e.height,
        };
      });
    const ponerTema = async (tema: "light" | "dark") => {
      await page.evaluate((t) => document.documentElement.setAttribute("data-vt-theme", t), tema);
      // Los colores del botón transicionan en `--vt-motion-fast`.
      await page.waitForTimeout(300);
    };

    // Sin nombre, el botón es un `disabled` NATIVO: el patrón con el que comparar.
    await expect(boton).toBeDisabled();
    expect(await boton.getAttribute("aria-disabled")).toBeNull();
    await ponerTema("dark");
    const deshabilitadoOscuro = await aspecto();
    await ponerTema("light");
    const deshabilitadoClaro = await aspecto();
    expect(deshabilitadoClaro.cursor).toBe("not-allowed");

    await nombre.fill(NOMBRE);
    await expect(boton).toBeEnabled();
    await grabarFocoDelBoton(page);

    // ── Enter desde el CAMPO: el envío implícito del formulario ──
    await nombre.press("Enter");
    await expect.poll(() => altas.length, { message: "el alta no salió" }).toBe(1);
    await expect(boton).toHaveAttribute("aria-busy", "true");
    // Y otra vez, y otra, con el guardado en curso.
    await nombre.press("Enter");
    await nombre.press("Enter");
    await dosFotogramas(page);
    expect(altas, "Enter repetido desde el campo envió el formulario otra vez").toHaveLength(1);
    await expect(nombre, "el campo perdió el foco mientras se guardaba").toBeFocused();

    // ── Sobre el BOTÓN, que sigue admitiendo foco: Enter, Espacio y doble clic ──
    await page.keyboard.press("Tab");
    await boton.focus();
    await expect(boton).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await boton.dblclick({ force: true });
    await dosFotogramas(page);
    expect(altas, "el botón se activó otra vez mientras guardaba").toHaveLength(1);
    await expect(boton, "el botón soltó el foco mientras guardaba").toBeFocused();

    // Lo que anuncia: ocupado y no disponible, sin ser un `disabled` nativo.
    await expect(boton).toHaveAttribute("aria-disabled", "true");
    expect(await boton.evaluate((el) => (el as HTMLButtonElement).disabled)).toBe(false);
    await expect(boton).toHaveAccessibleName("Dar de alta organización");

    // Se ve como el deshabilitado, en los dos temas…
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    expect(await aspecto(), "guardando no se ve como deshabilitado (claro)").toEqual(deshabilitadoClaro);
    await ponerTema("dark");
    expect(await aspecto(), "guardando no se ve como deshabilitado (oscuro)").toEqual(deshabilitadoOscuro);
    await ponerTema("light");
    // …y con el foco puesto por teclado conserva su anillo.
    await nombre.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await boton.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const anillo = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement;
      const e = getComputedStyle(a);
      return { etiqueta: a.tagName, estilo: e.outlineStyle, ancho: parseFloat(e.outlineWidth) };
    });
    expect(anillo.estilo, `el control con el foco (${anillo.etiqueta}) no pinta anillo`).not.toBe("none");
    expect(anillo.ancho).toBeGreaterThan(0);
    await boton.focus();

    // ── Termina de guardar ──
    soltar();
    await expect(page.getByRole("status").filter({ hasText: "quedó dada de alta" })).toBeVisible();
    expect(altas, "al terminar habían salido más altas de la cuenta").toHaveLength(1);

    const recorrido = await recorridoDelFoco(page);
    console.log("[foco] /admin/organizations al dar de alta · recorrido: " + recorrido.join(" → "));
    expect(
      recorrido.filter((p) => p.startsWith("BODY")),
      "el foco pasó por <body>: " + recorrido.join(" → "),
    ).toEqual([]);
    const final = await page.evaluate(() => {
      const a = document.activeElement;
      return !a || a === document.body ? "BODY" : a.tagName;
    });
    expect(final, "al terminar el foco quedó en <body>").not.toBe("BODY");
  });
});
