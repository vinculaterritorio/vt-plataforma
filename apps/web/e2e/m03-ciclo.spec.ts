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
 *
 * ─── #350: la autora ya no llega al rechazo, y el rechazo es otro ───────────
 * Hasta el 13-10-2026 este fichero pulsaba «Declarar admisible» como la autora
 * y esperaba leer el rechazo del motor. Eso medía un defecto: a quien creó el
 * desafío se le ofrecían los tres botones, y el de «inadmisible» ni siquiera
 * era rechazado —la rama no escribía `reviewed_by` y el CHECK no la veía—.
 * Ahora el servidor dice en la ficha quién puede decidir
 * (`puedeDecidirAdmisibilidad`) y niega los tres resultados con 403 antes de
 * escribir. El caso se parte en dos, porque son dos cosas:
 *
 *   (a) la PANTALLA: la autora no tiene los controles y lee por qué;
 *   (b) el API, sin pantalla: con su sesión, 403 en los TRES resultados, y la
 *       base sigue igual. Sin (b), esconder los botones bastaría para pasar.
 *
 * María sirve para los dos contextos: creó el desafío en la UnACh y es además
 * gestora regional de la Secretaría Técnica de Ñuble, que es quien lo revisa
 * desde fuera (0081). La regla va por IDENTIDAD, no por organización.
 */
import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, type Forastera } from "./sesion";
import { consultar } from "./oraculo";

const ORG_UNACH = "00000000-0000-4000-8000-000000000001";
/** Secretaría Técnica Ñuble: `operador`, misma comuna que la UnACh en el seed. */
const ORG_ST_NUBLE = "00000000-0000-4000-8000-000000000002";
const MARIA = "00000000-0000-4000-8000-000000000031";
const MARCA = `m03e2e-${Date.now().toString(36)}`;

/** La segunda gestora de UnACh, creada por esta prueba y borrada al final. */
let segundaGestora: Forastera;
/**
 * Otra gestora regional de la Secretaría Técnica, también de esta prueba: en el
 * seed la única es María, que es la autora. Sin ella no hay lado positivo desde
 * fuera, y «nadie puede» pasaría por «la autora no puede».
 */
let otraRegional: Forastera;

/** El motivo que el servidor le da a la autora, por su principio. */
const MOTIVO_AUTORA = /quien registró la necesidad o el desafío no decide su admisibilidad/i;

const LOS_TRES_BOTONES = [/declarar admisible/i, /pedir antecedentes/i, /declarar inadmisible/i];

/** Ni el campo de la nota ni ninguno de los tres botones de la decisión. */
async function esperaSinControlesDeDecision(page: Page): Promise<void> {
  for (const nombre of LOS_TRES_BOTONES) {
    await expect(page.getByRole("button", { name: nombre })).toHaveCount(0);
  }
  await expect(page.getByLabel(/qué falta, o por qué no es admisible/i)).toHaveCount(0);
}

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

/** Una persona nueva con una membresía, de esta prueba; devuelve su identidad. */
function nuevaPersonaCon(nombre: string, organizacion: string, rol: string): string {
  const persona = insertarDevolviendoId(
    `INSERT INTO person (full_name) VALUES ('${MARCA} ${nombre}') RETURNING id`,
    "la persona",
  );
  const identidad = insertarDevolviendoId(
    `INSERT INTO vt_identity (person_id) VALUES ('${persona}') RETURNING id`,
    "la identidad",
  );
  insertarDevolviendoId(
    `INSERT INTO membership (vt_identity_id, organization_id, role)
     VALUES ('${identidad}', '${organizacion}', '${rol}') RETURNING id`,
    "la membresía",
  );
  return identidad;
}

test.beforeAll(() => {
  segundaGestora = {
    identityId: nuevaPersonaCon("Segunda Gestora", ORG_UNACH, "gestor_institucional"),
    organizationId: ORG_UNACH,
    nombre: "la segunda gestora de UnACh",
  };
  otraRegional = {
    identityId: nuevaPersonaCon("Otra Regional", ORG_ST_NUBLE, "gestor_regional"),
    organizationId: ORG_ST_NUBLE,
    role: "gestor_regional",
    nombre: "la otra gestora regional de la Secretaría Técnica",
  };
});

/**
 * Un borrado de la limpieza, AFIRMADO (H5 del CONTRA de #350). Antes la
 * limpieza llamaba a `consultar` y tiraba la respuesta: las personas sembradas
 * tienen sesiones (`vt_session`) y eventos (`audit_event.actor_identity`) que
 * las referencian, el DELETE de `membership` y el de `vt_identity` fallaban por
 * la clave foránea, nadie lo veía y las filas se quedaban en la base.
 */
function borrar(sql: string, queEs: string): void {
  const r = consultar(sql);
  expect(r.ok, `la limpieza no pudo borrar ${queEs}: ${r.ultima}`).toBe(true);
}

/** Cuántas filas quedan; la limpieza termina afirmando que ninguna. */
function quedan(sql: string, queEs: string): void {
  const r = consultar(sql);
  expect(r.ok, `el oráculo falló al contar ${queEs}: ${r.ultima}`).toBe(true);
  expect(r.ultima.trim(), `quedaron ${queEs} de esta prueba`).toBe("0");
}

test.afterAll(() => {
  const DESAFIOS = `SELECT id FROM challenge WHERE title LIKE '${MARCA}%'`;
  // Las forasteras que llegaron a existir: si el `beforeAll` falló a medias,
  // la que no se creó no se intenta borrar.
  const sembradas = [segundaGestora, otraRegional].filter(Boolean).map((f) => `'${f.identityId}'`);
  const DE_LAS_SEMBRADAS = sembradas.length > 0 ? `IN (${sembradas.join(", ")})` : "IS NULL AND false";

  /*
   * El orden lo dictan las claves foráneas, de la hoja a la raíz:
   *   1. la bitácora de los desafíos de esta prueba (por sujeto), y la que
   *      dejaron las sembradas como actoras en cualquier otro sujeto;
   *   2. los desafíos, que referencian a la identidad (created_by, reviewed_by,
   *      closed_by);
   *   3. las sesiones de las sembradas, que referencian a la identidad Y a la
   *      membresía: van antes que las dos;
   *   4. membresía → identidad → persona.
   */
  borrar(
    `DELETE FROM audit_event WHERE subject_type = 'challenge' AND subject_id IN (${DESAFIOS})`,
    "la bitácora de los desafíos",
  );
  borrar(`DELETE FROM audit_event WHERE actor_identity ${DE_LAS_SEMBRADAS}`, "la bitácora de las sembradas");
  borrar(`DELETE FROM challenge WHERE title LIKE '${MARCA}%'`, "los desafíos");
  borrar(`DELETE FROM vt_session WHERE vt_identity_id ${DE_LAS_SEMBRADAS}`, "las sesiones de las sembradas");
  borrar(`DELETE FROM membership WHERE vt_identity_id ${DE_LAS_SEMBRADAS}`, "las membresías de las sembradas");
  borrar(`DELETE FROM vt_identity WHERE id ${DE_LAS_SEMBRADAS}`, "las identidades de las sembradas");
  borrar(`DELETE FROM person WHERE full_name LIKE '${MARCA}%'`, "las personas");

  // Y que «funcionó» no sea sólo «no dio error»: no queda nada.
  quedan(`SELECT count(*) FROM challenge WHERE title LIKE '${MARCA}%'`, "desafíos");
  quedan(`SELECT count(*) FROM person WHERE full_name LIKE '${MARCA}%'`, "personas");
  quedan(`SELECT count(*) FROM vt_identity WHERE id ${DE_LAS_SEMBRADAS}`, "identidades");
  quedan(`SELECT count(*) FROM membership WHERE vt_identity_id ${DE_LAS_SEMBRADAS}`, "membresías");
  quedan(`SELECT count(*) FROM vt_session WHERE vt_identity_id ${DE_LAS_SEMBRADAS}`, "sesiones");
  quedan(`SELECT count(*) FROM audit_event WHERE actor_identity ${DE_LAS_SEMBRADAS}`, "eventos de bitácora");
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

  test("(a) pantalla · la autora, como Secretaría Técnica, NO tiene los botones y lee por qué", async ({
    page,
    context,
  }) => {
    // #350. María creó el desafío en la UnACh y lo abre como gestora regional
    // de la Secretaría Técnica, que es quien lo revisa. Su rol revisa; ella no
    // puede, porque lo creó. La pantalla no le ofrece la decisión y se lo dice
    // con el texto del servidor, en un aviso y no en un error: no hizo nada mal.
    const id = nuevoDesafio(`${MARCA} autora en la ST`);
    consultar(`UPDATE challenge SET status='submitted' WHERE id='${id}'`);
    await entrarComo(context, "mariaRegional");
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    // Lo lee: si no, «no hay botones» lo cumpliría un 404.
    await expect(page.locator("h1").first()).toContainText(MARCA);
    await esperaSinControlesDeDecision(page);
    await expect(
      page.locator("main").getByRole("status").filter({ hasText: MOTIVO_AUTORA }),
    ).toBeVisible();
    await expect(avisoDeError(page)).toHaveCount(0);
    // Ni arriba se le promete lo que abajo se le explica que no es suyo.
    await expect(page.locator("main")).not.toContainText(/aquí decides su admisibilidad/i);
    expect(enLaBase(id, "status")).toBe("submitted");
  });

  test("(a) pantalla · y en su propia organización, como gestora, tampoco", async ({
    page,
    context,
  }) => {
    // El caso que este fichero medía antes pulsando el botón: María, gestora
    // institucional de la UnACh, sobre lo que ella misma creó.
    const id = nuevoDesafio(`${MARCA} autora en casa`);
    consultar(`UPDATE challenge SET status='submitted' WHERE id='${id}'`);
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await expect(page.locator("h1").first()).toContainText(MARCA);
    await esperaSinControlesDeDecision(page);
    const aviso = page.locator("main").getByRole("status").filter({ hasText: MOTIVO_AUTORA });
    await expect(aviso).toBeVisible();
    // Un solo aviso, el de «en revisión», con el motivo dentro.
    await expect(aviso).toContainText(/en revisión por la secretaría técnica/i);
    expect(enLaBase(id, "status")).toBe("submitted");
  });

  test("(b) API · con la sesión de la autora, 403 en los TRES resultados y la base no se mueve", async ({
    page,
    context,
  }) => {
    // Sin pantalla: que no haya botones no puede ser lo único que la detenga.
    // «inadmisible» es el que importa —hasta #350 respondía 200 y cerraba el
    // desafío, que es terminal—, y por eso van los tres y no sólo «admisible».
    const id = nuevoDesafio(`${MARCA} autora por el API`);
    consultar(`UPDATE challenge SET status='submitted' WHERE id='${id}'`);
    const NOTA = "Falta el volumen anual de fruta de la temporada.";
    const cuerpos = [
      { outcome: "admisible" },
      { outcome: "antecedentes", note: NOTA },
      { outcome: "inadmisible", note: NOTA },
    ];

    // Por los dos contextos de María: la regla va por identidad.
    for (const quien of ["mariaRegional", "maria"] as const) {
      await context.clearCookies();
      await entrarComo(context, quien);
      for (const cuerpo of cuerpos) {
        const respuesta = await page.request.post(`/api/v1/challenges/${id}/actions/review`, {
          data: cuerpo,
          headers: { "Idempotency-Key": randomUUID() },
        });
        const queFue = `${quien} · ${cuerpo.outcome}: ${await respuesta.text()}`;
        expect(respuesta.status(), queFue).toBe(403);
        const error = (await respuesta.json())?.error;
        expect(error?.code, queFue).toBe("VT_AUTH_FORBIDDEN");
        expect(String(error?.message ?? ""), queFue).toMatch(MOTIVO_AUTORA);
        // Contra la base, después de CADA intento: ni estado, ni constancia de
        // revisión, ni motivo de cierre, ni solicitud de antecedentes.
        expect(
          enLaBase(
            id,
            "status || '|' || coalesce(reviewed_by::text, '') || '|' || coalesce(closure_reason, '') || '|' || coalesce(info_request, '')",
          ),
          queFue,
        ).toBe("submitted|||");
      }
    }
  });

  test("otra gestora regional de la Secretaría Técnica sí lo declara admisible", async ({
    page,
    context,
  }) => {
    // El lado positivo desde fuera: otra persona, mismo rol y misma
    // organización que la autora en (a). Si tampoco pudiera, (a) no mediría la
    // regla de autoría sino una revisión rota para todos.
    const id = nuevoDesafio(`${MARCA} admisible desde la ST`);
    consultar(`UPDATE challenge SET status='submitted' WHERE id='${id}'`);
    await entrarComo(context, otraRegional);
    await page.goto(`/challenges/${id}`, { waitUntil: "networkidle" });

    await expect(page.locator("h1").first()).toContainText(MARCA);
    for (const nombre of LOS_TRES_BOTONES) {
      await expect(page.getByRole("button", { name: nombre })).toBeVisible();
    }
    await expect(page.locator("main")).not.toContainText(MOTIVO_AUTORA);

    await page.getByRole("button", { name: /declarar admisible/i }).click();

    await expect.poll(() => enLaBase(id, "status"), { timeout: 15_000 }).toBe("admissible");
    expect(enLaBase(id, "reviewed_by"), "admisible sin constancia de quién revisó").toBe(
      otraRegional.identityId,
    );
    // Decidido: la ficha deja de ofrecer la decisión.
    await esperaSinControlesDeDecision(page);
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
