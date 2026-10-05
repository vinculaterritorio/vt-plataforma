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
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { entrarComo } from "./sesion";
import { analizar, comoTexto } from "./axe";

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
    await entrarComo(context, "maria");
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

test("quien no puede administrar membresías no ve el botón que abre", async ({ context, page }) => {
  // El otro lado de `canManageMemberships`, desde fuera. Rodrigo es
  // representante_empresarial: la pantalla tiene que decírselo, no ofrecerle un
  // diálogo que el API le va a rechazar.
  await entrarComo(context, "rodrigo");
  await page.goto("/memberships", { waitUntil: "networkidle" });

  // El texto dice AHORA en qué organización, y no es cosmético: el 09-09-2026
  // decía «pídeselo a un gestor de X» a alguien que era gestor de X en otra de
  // sus membresías. Se comprueba con la organización dentro para que el mensaje
  // no pueda volver a quedarse en un «tu rol» sin sujeto.
  await expect(
    page.getByText(/tu rol en .+ no permite administrar membresías/i),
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
    page.getByText(/ninguno de tus contextos permite administrar membresías/i),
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
   * industria no puede administrar membresías en la UnACh, pero SÍ es gestora
   * institucional de esa misma universidad y gestora regional en Ñuble. La
   * pantalla le decía «pídeselo a un gestor de la Universidad Adventista», que
   * era mandarla a pedírselo a sí misma.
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

  test.beforeEach(async ({ page, baseURL }) => {
    membresias = [];
    asignaciones = [];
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
        await new Promise((r) => setTimeout(r, 300));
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
            : a.tagName + (a.id ? "#" + a.id : "") + (a.closest("dialog") ? " (en el diálogo)" : "");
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

    await dialogo.getByRole("button", { name: "Asignar", exact: true }).click();
    await expect(dialogo).toHaveCount(0);
    // Se guardó de verdad (contra el API de mentira) y la pantalla lo dice.
    expect(asignaciones).toHaveLength(1);
    await expect(page.getByRole("status").filter({ hasText: "queda en Organización de prueba" })).toBeVisible();
    // La fila ya se repintó con la membresía nueva.
    await expect(page.getByRole("button", { name: "Añadir organización" }).first()).toBeVisible();

    const foco = await dondeEstaElFoco(page);
    const recorrido = await page.evaluate(() => (window as unknown as { __foco: string[] }).__foco);
    const destino = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return { esMain: a?.id === "contenido" && a.tagName === "MAIN", conectado: Boolean(a?.isConnected) };
    });
    const dir = path.join(__dirname, "..", "..", "..", "gobernanza", "evidencia", "issue-324");
    mkdirSync(dir, { recursive: true });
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
     * Al DESMONTARSE el diálogo, ni un fotograma con el foco en <body>.
     *
     * NO SE AFIRMA, Y QUEDA MEDIDO: «BODY (con el diálogo abierto)» puede
     * aparecer. Mientras se guarda, «Asignar» se deshabilita con el foco
     * puesto y el navegador se lo quita; es del botón, no del desmontaje del
     * diálogo (#324), y que se vea o no depende de cuánto tarde la respuesta.
     */
    expect(
      recorrido.filter((p) => p === "BODY"),
      "con el diálogo ya desmontado el foco se pintó en <body>: " + recorrido.join(" → "),
    ).toEqual([]);
  });
});
