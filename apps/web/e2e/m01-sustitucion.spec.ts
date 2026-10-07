/**
 * La sustitución, pulsando los botones — VT-M01-RF-009 (P0), VT-US-0014.
 *
 * El servicio ya tiene sus siete pruebas contra PostgreSQL y el motor su suite
 * de ataque con once bloques. Ninguna de las dos abre la página, y aquí lo que
 * se mide es lo único que falta: que el acto se pueda EJECUTAR desde el
 * producto, que el motivo sea obligatorio también para los ojos de quien pulsa,
 * y que lo que la pantalla dice que pasó sea lo que la base guardó —contrastado
 * con `oraculo.ts`, porque preguntarle al API si el API guardó es circular—.
 *
 * La prueba se trae su propio saliente y su propio sucesor. Sustituir a María
 * sería sustituir a la persona con la que la prueba está dentro.
 */
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, valor, lit } from "./oraculo";

const ORG_UNACH = SEMILLA.maria.organizationId;
const MARCA = `sust-${Date.now().toString(36)}`;
const SALIENTE = `${MARCA} Saliente`;
const SUCESORA = `${MARCA} Sucesora`;

function crearPersona(nombre: string, conMembresia: boolean) {
  const persona = valor(
    `WITH nueva AS (INSERT INTO person (full_name) VALUES (${lit(nombre)}) RETURNING id) SELECT id FROM nueva`,
  );
  const identidad = valor(
    `WITH nueva AS (INSERT INTO vt_identity (person_id) VALUES ('${persona}') RETURNING id) SELECT id FROM nueva`,
  );
  if (!conMembresia) return { persona, identidad, membresia: "" };
  const membresia = valor(
    `WITH nueva AS (
       INSERT INTO membership (vt_identity_id, organization_id, role, status)
       VALUES ('${identidad}', '${ORG_UNACH}', 'gestor_institucional', 'active') RETURNING id
     ) SELECT id FROM nueva`,
  );
  return { persona, identidad, membresia };
}

/** Dónde está el foco, dicho de forma que se pueda leer en un fallo (#324). */
function foco(page: Page) {
  return page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    const main = document.querySelector("main#contenido");
    return {
      etiqueta: !a || a === document.body ? "BODY" : a.tagName,
      nombre: a?.getAttribute("aria-label") ?? a?.textContent?.trim().slice(0, 60) ?? "",
      enDialogo: Boolean(a?.closest("dialog")),
      enMain: Boolean(a && main && (a === main || main.contains(a))),
      conectado: Boolean(a?.isConnected),
    };
  });
}

/** Apunta cada sitio por el que pasa el foco a partir de ahora. */
async function grabarFoco(page: Page) {
  await page.evaluate(() => {
    const paso: string[] = [];
    (window as unknown as { __foco: string[] }).__foco = paso;
    const apuntar = () => {
      const a = document.activeElement as HTMLElement | null;
      const rol = a?.getAttribute("role");
      const que =
        !a || a === document.body
          ? // Con el diálogo todavía abierto no es el desmontaje: es otra cosa.
            "BODY" + (document.querySelector("dialog[open]") ? " (con el diálogo abierto)" : "")
          : a.tagName + (rol ? "[" + rol + "]" : "") + (a.closest("dialog") ? " (en el diálogo)" : "");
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
}
const recorridoDelFoco = (page: Page) =>
  page.evaluate(() => (window as unknown as { __foco: string[] }).__foco);

// A test-results salvo con VT_E2E_GUARDAR_EVIDENCIA=1: la suite no debe ensuciar el árbol.
const EVIDENCIA_324 =
  process.env.VT_E2E_GUARDAR_EVIDENCIA === "1"
    ? path.join(__dirname, "..", "..", "..", "gobernanza", "evidencia", "issue-324")
    : path.join(__dirname, "..", "test-results", "evidencia-issue-324");

let saliente: ReturnType<typeof crearPersona>;
let sucesora: ReturnType<typeof crearPersona>;

test.beforeAll(() => {
  saliente = crearPersona(SALIENTE, true);
  sucesora = crearPersona(SUCESORA, false);
});

test.afterAll(() => {
  consultar(`DELETE FROM membership_substitution WHERE reason LIKE ${lit(MARCA + "%")}`);
  consultar(
    `UPDATE vt_session SET active_membership_id = NULL, organization_id = NULL
      WHERE vt_identity_id IN ('${saliente.identidad}', '${sucesora.identidad}')`,
  );
  consultar(
    `DELETE FROM membership WHERE vt_identity_id IN ('${saliente.identidad}', '${sucesora.identidad}')`,
  );
  consultar(
    `DELETE FROM audit_event WHERE subject_type = 'membership' AND subject_id = '${saliente.membresia}'`,
  );
  consultar(
    `DELETE FROM vt_identity WHERE id IN ('${saliente.identidad}', '${sucesora.identidad}')`,
  );
  consultar(`DELETE FROM person WHERE id IN ('${saliente.persona}', '${sucesora.persona}')`);
});

test.describe.serial("M01 · sustituir a quien ocupa un puesto", () => {
  test("sin motivo escrito el botón no deja confirmar", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/memberships");

    await page.getByRole("button", { name: `Sustituir a ${SALIENTE}` }).click();
    await expect(page.getByRole("heading", { name: `Sustituir a ${SALIENTE}` })).toBeVisible();

    await page.getByLabel("¿Quién sucede?").fill(MARCA);
    await page.getByRole("option", { name: SUCESORA }).click();

    // Elegida la sucesora y SIN motivo: el acto sigue sin poder ejecutarse.
    await expect(page.getByRole("button", { name: /^Confirmar:/ })).toBeDisabled();

    // Y nada cambió por abrir el formulario.
    expect(valor(`SELECT status FROM membership WHERE id = '${saliente.membresia}'`)).toBe("active");
  });

  /*
   * EL FOCO AL CERRAR SIN SUSTITUIR (#324). `SubstituteMembership` se monta
   * con `{sustituyendo && …}`: al cancelar, el <dialog> sale del documento
   * TODAVÍA ABIERTO. Antes de b7a12a6 nadie llamaba a `close()` y el foco, que
   * estaba dentro, caía a <body>. Quien abrió —«Sustituir a …»— sigue en la
   * tabla, así que el foco tiene que volver a él.
   */
  test("cancelar devuelve el foco al botón «Sustituir» que abrió, no a <body>", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/memberships", { waitUntil: "networkidle" });

    const abrir = page.getByRole("button", { name: `Sustituir a ${SALIENTE}` });
    await abrir.focus();
    await page.keyboard.press("Enter");
    const dialogo = page.locator("dialog[open]").filter({ hasText: `Sustituir a ${SALIENTE}` });
    await expect(dialogo).toBeVisible();
    expect((await foco(page)).enDialogo, "al abrir, el foco no entró al diálogo").toBe(true);

    await grabarFoco(page);
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo).toHaveCount(0);

    const donde = await foco(page);
    expect(donde.etiqueta, `el foco quedó en ${donde.etiqueta} «${donde.nombre}»`).not.toBe("BODY");
    await expect(abrir).toBeFocused();
    expect((await recorridoDelFoco(page)).filter((p) => p.startsWith("BODY")), "el foco pasó por <body>").toEqual([]);
    expect(valor(`SELECT status FROM membership WHERE id = '${saliente.membresia}'`)).toBe("active");
  });

  test("Escape hace lo mismo: el foco vuelve al botón «Sustituir»", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/memberships", { waitUntil: "networkidle" });

    const abrir = page.getByRole("button", { name: `Sustituir a ${SALIENTE}` });
    await abrir.focus();
    await page.keyboard.press("Enter");
    const dialogo = page.locator("dialog[open]").filter({ hasText: `Sustituir a ${SALIENTE}` });
    await expect(dialogo).toBeVisible();
    expect((await foco(page)).enDialogo, "al abrir, el foco no entró al diálogo").toBe(true);

    await grabarFoco(page);
    await page.keyboard.press("Escape");
    await expect(dialogo).toHaveCount(0);

    const donde = await foco(page);
    expect(donde.etiqueta, `el foco quedó en ${donde.etiqueta} «${donde.nombre}»`).not.toBe("BODY");
    await expect(abrir).toBeFocused();
    expect((await recorridoDelFoco(page)).filter((p) => p.startsWith("BODY")), "el foco pasó por <body>").toEqual([]);
  });

  test("con motivo, el traspaso ocurre y la base lo confirma", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/memberships");

    await page.getByRole("button", { name: `Sustituir a ${SALIENTE}` }).click();
    await page.getByLabel("¿Quién sucede?").fill(MARCA);
    await page.getByRole("option", { name: SUCESORA }).click();
    await page.getByLabel("Motivo del traspaso").fill(`${MARCA}: se marcha al sector privado`);
    await grabarFoco(page);
    // Cuántas veces sale el traspaso hacia el API (#338): tiene que ser una.
    const traspasos: string[] = [];
    page.on("request", (r) => {
      const ruta = new URL(r.url()).pathname;
      if (r.method() === "POST" && ruta.endsWith("/actions/replace")) traspasos.push(ruta);
    });
    await page.getByRole("button", { name: /^Confirmar:/ }).click();
    // Pulsar de más mientras guarda: el botón conserva el foco y no se activa otra vez.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");

    await expect(page.locator("main").getByText(SUCESORA).first()).toBeVisible();
    expect(traspasos, "el traspaso salió más de una vez: " + traspasos.join(", ")).toHaveLength(1);

    /*
     * EL FOCO TRAS SUSTITUIR CON ÉXITO (#324). Aquí quien abrió DESAPARECE: la
     * fila del saliente pasa a revocada y ya no ofrece «Sustituir». El foco no
     * tiene botón al que volver, así que tiene que quedar DENTRO de
     * `main#contenido` —en el aviso de lo que pasó (#289) o en el propio
     * <main>—, en un nodo que siga en el documento. Nunca en <body>.
     */
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(page.locator("main").getByText(/ocupa el puesto de/)).toBeVisible();
    await expect
      .poll(async () => (await foco(page)).etiqueta, { message: "el foco se quedó en <body> tras sustituir" })
      .not.toBe("BODY");
    const donde = await foco(page);
    const recorrido = await recorridoDelFoco(page);
    await page.screenshot({ path: path.join(EVIDENCIA_324, "memberships-sustituir-con-exito-foco.png") });
    console.log(
      "[foco] /memberships tras sustituir: " + donde.etiqueta + " «" + donde.nombre + "» · recorrido: " + recorrido.join(" → "),
    );
    expect(donde.conectado, "el foco quedó en un nodo que ya no está en el documento").toBe(true);
    expect(donde.enMain, `el foco no quedó en main#contenido: ${donde.etiqueta} «${donde.nombre}»`).toBe(true);
    expect(
      recorrido[recorrido.length - 1],
      `el foco terminó en <body> (recorrido: ${recorrido.join(" → ")})`,
    ).not.toBe("BODY");
    /*
     * Ni un fotograma con el foco en <body>: ni al DESMONTARSE el diálogo
     * (#324) ni MIENTRAS SE GUARDA (#338). Lo segundo estuvo escrito y sin
     * afirmar: el botón pulsado pasaba a `loading`, que en el `Button` de
     * `@vt/ui` era un `disabled` nativo, y un control que se deshabilita con
     * el foco puesto lo suelta («BODY (con el diálogo abierto)»). Ya no lo es.
     */
    expect(
      recorrido.filter((p) => p.startsWith("BODY")),
      `el foco pasó por <body>: ${recorrido.join(" → ")}`,
    ).toEqual([]);

    // El oráculo. Criterios 1, 2 y 3 en tres consultas.
    expect(
      valor(`SELECT status FROM membership WHERE id = '${saliente.membresia}'`),
      "el saliente sigue en su puesto",
    ).toBe("revoked");
    expect(
      valor(
        `SELECT status FROM membership
          WHERE vt_identity_id = '${sucesora.identidad}' AND organization_id = '${ORG_UNACH}'
            AND role = 'gestor_institucional'`,
      ),
      "la sucesora no quedó puesta",
    ).toBe("active");

    // Criterio 5: el acto, con su motivo y sus dos membresías.
    expect(
      valor(
        `SELECT reason FROM membership_substitution
          WHERE outgoing_membership_id = '${saliente.membresia}'`,
      ),
    ).toContain("sector privado");

    /*
     * Y AHORA SE VE. `GET /admin/memberships/substitutions` existía desde M01 y
     * ninguna pantalla lo alcanzaba, con el efecto más incómodo posible: esta
     * pantalla SABÍA sustituir --lo acaba de hacer tres líneas arriba-- y no sabía
     * enseñar lo que sustituyó. El movimiento que más conviene poder auditar era el
     * único sin rastro visible.
     */
    await page.reload({ waitUntil: "networkidle" });
    const historial = page.locator("main").getByRole("heading", { name: "Sustituciones" });
    await expect(historial, "el historial de sustituciones no llegó a la pantalla").toBeVisible();
    await expect(page.locator("main")).toContainText("sector privado");
  });

  test("y la pantalla dice quién se ha llevado el catálogo", async ({ page, context }) => {
    /*
     * `GET /audit/exports` existía con su política y la pregunta --«¿quién se ha
     * llevado el catálogo?»-- no se podía hacer desde ninguna pantalla. Es el par
     * que le faltaba al botón de descargar: un permiso de exportación sin manera de
     * ver quién lo ha usado es media auditoría.
     */
    await entrarComo(context, "maria");

    // Se exporta de verdad, por la misma puerta que usa el botón de la pantalla.
    const descarga = await page.request.get("/api/v1/exports/needs.csv");
    expect(descarga.status(), await descarga.text()).toBe(200);

    await page.goto("/memberships", { waitUntil: "networkidle" });
    const bloque = page.locator("main").getByRole("heading", { name: "Descargas del catálogo" });
    await expect(bloque, "el bloque de descargas no llegó a la pantalla").toBeVisible();

    // Lo que responde «se llevaron mucho o poco», que es para lo que se mira.
    await expect(page.locator("main")).toContainText(/filas/);
  });

  test("y el puesto ya traspasado no ofrece sustituir al saliente otra vez", async ({
    page,
    context,
  }) => {
    await entrarComo(context, "maria");
    await page.goto("/memberships");
    // Revocada, la fila ofrece «Reactivar», no «Sustituir».
    await expect(page.getByRole("button", { name: `Sustituir a ${SALIENTE}` })).toHaveCount(0);
  });
});
