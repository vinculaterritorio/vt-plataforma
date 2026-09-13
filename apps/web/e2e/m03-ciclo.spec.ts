/**
 * El ciclo de vida del desafío, abierto en un navegador.
 *
 * M03 llegó el 06-09-2026 con el motor probado (47 pruebas contra PostgreSQL),
 * el API probado (41 por HTTP) y la ficha probada con 20 pruebas de componente.
 * Ninguna de las tres abre la página. Y ésa es exactamente la combinación que
 * ya engañó a este proyecto una vez: la pantalla de capacidades estuvo
 * completamente rota —500 en el navegador— con `tsc --noEmit` en verde y sus
 * siete pruebas de componente en verde. Una prueba de componente monta el
 * componente con datos inventados: sin API, sin sesión y sin RLS.
 *
 * Aquí se recorre el ciclo pulsando los botones, y cada paso se contrasta
 * contra la base con `oraculo.ts` —preguntarle al API si el API guardó lo que
 * dijo que guardaba es un oráculo circular—.
 *
 * ─── Por qué esta prueba se trae su propia gestora ──────────────────────────
 * La revisión de admisibilidad exige cuatro ojos:
 * `challenge_revision_no_es_autorrevision` (migración 0036) impide que la haga
 * quien creó el desafío, y va por IDENTIDAD. En el corpus sembrado la UnACh
 * tiene UNA sola persona, María, así que el recorrido feliz es imposible con el
 * corpus tal cual. Eso no es un defecto de esta prueba: es la decisión 4-bis de
 * `gobernanza/DECISIONES_PENDIENTES_2026-09-05.md`, y aquí queda demostrada por
 * los dos lados —María no puede admitir lo suyo; la segunda gestora sí—.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, type Forastera } from "./sesion";
import { consultar } from "./oraculo";

const ORG_UNACH = "00000000-0000-4000-8000-000000000001";
const MARIA = "00000000-0000-4000-8000-000000000031";
const MARCA = `m03e2e-${Date.now().toString(36)}`;

/** La segunda gestora de UnACh, creada por esta prueba y borrada al final. */
let segundaGestora: Forastera;

/**
 * Un INSERT que devuelve el id. Envuelto en un CTE a propósito: con
 * `INSERT … RETURNING`, psql imprime además la etiqueta «INSERT 0 1» y es ESA
 * la última línea, así que `respuesta.ultima` traía la etiqueta y no el id.
 * Medido: «invalid input syntax for type uuid: "INSERT 0 1"». Con el CTE la
 * orden de fuera es un SELECT y la salida es sólo el valor.
 */
function insertarDevolviendoId(sql: string, queEs: string): string {
  const r = consultar(`WITH nueva AS (${sql}) SELECT id FROM nueva`);
  expect(r.ok, `no se pudo crear ${queEs}: ${r.ultima}`).toBe(true);
  expect(r.ultima, `${queEs} no devolvió un id: ${r.todo}`).toMatch(/^[0-9a-f-]{36}$/);
  return r.ultima.trim();
}

/** Una columna de una fila de `challenge`, preguntada a la base. */
function enLaBase(id: string, columnas: string): string {
  const r = consultar(`SELECT ${columnas} FROM challenge WHERE id = '${id}'`);
  expect(r.ok, `el oráculo falló: ${r.ultima}`).toBe(true);
  return r.ultima.trim();
}

function nuevoDesafio(titulo: string): string {
  return insertarDevolviendoId(
    `INSERT INTO challenge (organization_id, created_by, title, objective, scope)
     VALUES ('${ORG_UNACH}', '${MARIA}', '${titulo}',
             'reducir pérdidas post-cosecha', 'packing de Chillán, temporada 2027')
     RETURNING id`,
    "el desafío",
  );
}

/** El aviso de error de la ficha, sea cual sea el bloque que lo pinte. */
const avisoDeError = (page: Page) => page.locator("main").getByRole("alert");

test.beforeAll(() => {
  const persona = insertarDevolviendoId(
    `INSERT INTO person (full_name) VALUES ('${MARCA} Segunda Gestora') RETURNING id`,
    "la persona",
  );
  const identidad = insertarDevolviendoId(
    `INSERT INTO vt_identity (person_id) VALUES ('${persona}') RETURNING id`,
    "la identidad",
  );
  insertarDevolviendoId(
    `INSERT INTO membership (vt_identity_id, organization_id, role)
     VALUES ('${identidad}', '${ORG_UNACH}', 'gestor_institucional') RETURNING id`,
    "la membresía",
  );

  segundaGestora = {
    identityId: identidad,
    organizationId: ORG_UNACH,
    nombre: "la segunda gestora de UnACh",
  };
});

test.afterAll(() => {
  // En este orden: los desafíos primero, que referencian a la identidad.
  consultar(`DELETE FROM challenge WHERE title LIKE '${MARCA}%'`);
  consultar(`DELETE FROM membership WHERE vt_identity_id = '${segundaGestora.identityId}'`);
  consultar(`DELETE FROM vt_identity WHERE id = '${segundaGestora.identityId}'`);
  consultar(`DELETE FROM person WHERE full_name LIKE '${MARCA}%'`);
});

test.describe("M03 · el ciclo del desafío, pulsando los botones", () => {
  test("la ficha de un borrador se abre y ofrece enviarlo a revisión", async ({ page, context }) => {
    const id = nuevoDesafio(`${MARCA} se abre`);
    await entrarComo(context, "maria");

    // El texto de «Failed to load resource» NO lleva la URL dentro: viene en
    // `location`. Sin esto el fallo dice «hay un 404» y no cuál, que es la
    // lección que `pantallas.spec.ts` ya pagó una vez.
    const errores: string[] = [];
    page.on("console", (m) => {
      const origen = m.location()?.url ?? "";
      const ruido = /favicon|React DevTools|\[HMR\]|Fast Refresh/i;
      if (m.type() === "error" && !ruido.test(m.text()) && !ruido.test(origen)) {
        errores.push(`${m.text()} ${origen}`.trim());
      }
    });
    const peticionesFallidas: string[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/v1") && r.status() >= 400) {
        peticionesFallidas.push(`${r.status()} ${r.request().method()} ${r.url()}`);
      }
    });

    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await expect(page.locator("h1").first()).toContainText(MARCA);
    await expect(page.getByRole("button", { name: /enviar a revisión/i })).toBeVisible();
    expect(peticionesFallidas, "el API respondió con error al abrir la ficha").toEqual([]);
    expect(errores, "errores en consola al abrir la ficha").toEqual([]);
  });

  test("enviar a revisión cambia el estado de verdad, y lo dice el historial", async ({
    page,
    context,
  }) => {
    const id = nuevoDesafio(`${MARCA} enviar`);
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: /enviar a revisión/i }).click();

    // Contra la base, no contra el API que acaba de responder.
    await expect.poll(() => enLaBase(id, "status"), { timeout: 15_000 }).toBe("submitted");
    await expect(page.getByText(/enviado a revisión de admisibilidad/i).first()).toBeVisible();
  });

  test("quien lo creó NO puede declararlo admisible, y la pantalla lo dice", async ({
    page,
    context,
  }) => {
    // El control vive en el motor y va por identidad. Lo que se mide aquí es
    // que el rechazo LLEGA a la pantalla: un 400 que se pierde por el camino
    // deja a quien pulsa mirando un botón que no hace nada.
    const id = nuevoDesafio(`${MARCA} autorrevisión`);
    consultar(`UPDATE challenge SET status='submitted' WHERE id='${id}'`);
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: /declarar admisible/i }).click();

    await expect(avisoDeError(page)).toContainText(/no la puede hacer quien creó el desafío/i);
    expect(enLaBase(id, "status"), "el estado cambió pese al rechazo").toBe("submitted");
  });

  test("la segunda gestora sí lo declara admisible", async ({ page, context }) => {
    // El otro lado. Sin esto, un botón roto para todo el mundo pasaría la
    // prueba de arriba.
    const id = nuevoDesafio(`${MARCA} admisible`);
    consultar(`UPDATE challenge SET status='submitted' WHERE id='${id}'`);
    await entrarComo(context, segundaGestora);
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: /declarar admisible/i }).click();

    await expect.poll(() => enLaBase(id, "status"), { timeout: 15_000 }).toBe("admissible");
    expect(enLaBase(id, "reviewed_by"), "admisible sin constancia de quién revisó").toBe(
      segundaGestora.identityId,
    );
  });

  test("enviar a matching publica Y levanta la visibilidad, que van juntas", async ({
    page,
    context,
  }) => {
    // RF-009. El CHECK `challenge_visibilidad_sigue_al_estado` no deja hacer una
    // sin la otra; lo que se comprueba aquí es que el botón hace las dos.
    const id = nuevoDesafio(`${MARCA} matching`);
    consultar(`UPDATE challenge SET status='submitted' WHERE id='${id}'`);
    consultar(
      `UPDATE challenge SET status='admissible', reviewed_by='${segundaGestora.identityId}',
              reviewed_at=now() WHERE id='${id}'`,
    );
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: /enviar a matching/i }).click();

    await expect
      .poll(() => enLaBase(id, "status || ' ' || visibility"), { timeout: 15_000 })
      .toBe("published ecosystem");
  });

  test("cerrar exige motivo, y una vez cerrado la ficha ya no ofrece acciones", async ({
    page,
    context,
  }) => {
    const id = nuevoDesafio(`${MARCA} cierre`);
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await page.getByLabel(/motivo del cierre/i).fill("el cliente retiró el encargo por temporada");
    await page.getByRole("button", { name: /cerrar desafío/i }).click();

    await expect.poll(() => enLaBase(id, "status"), { timeout: 15_000 }).toBe("closed");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: /enviar a revisión/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /cerrar desafío/i })).toHaveCount(0);
  });
});
