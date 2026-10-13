/**
 * La organización INVITADA a un desafío, en un navegador — 0089, #343.
 *
 * El defecto: una empresa publicaba un desafío e invitaba a una universidad, y
 * la universidad no se enteraba: 404 en la ficha, lista vacía y nada en «Mi
 * trabajo». Las pruebas de componente montan la ficha con datos inventados;
 * aquí se recorre con sesión, API y RLS de verdad, por los tres lados:
 *
 *  · la INVITADA (María, UnACh) lo ve en «Mi trabajo» y en «Desafíos», abre la
 *    ficha en sólo lectura y responde;
 *  · la que NO fue invitada (Carla, UBB) recibe el «no disponible» de siempre;
 *  · la DUEÑA (Rodrigo, Agrícola Las Vegas) conserva su ficha.
 *
 * Cada respuesta se contrasta contra la base con `oraculo.ts`: preguntarle al
 * API si guardó lo que dijo que guardaba es un oráculo circular.
 *
 * El corpus se siembra como superusuario por el mismo camino que recorre
 * `db/tests/m04-la-invitada-lee-y-responde.sql`: el desafío pasa por los
 * estados del grafo de la 0036 uno a uno, y el sello de la invitación —a quién,
 * a qué desafío y por qué capacidad— lo pone el disparador de la 0089, no esta
 * prueba.
 *
 * ESCRITA EL 09-10-2026 Y NO EJECUTADA: quien la escribió tenía prohibido
 * correr `pnpm e2e`. La primera corrida es la que dice si la siembra pasa los
 * disparadores tal como está escrita.
 *
 * REVISADA EL 13-10-2026, Y SIGUE SIN EJECUTARSE (las suites pesadas las corre
 * el supervisor, una a la vez). Lo que se contrastó leyendo, y sólo eso:
 *  · `entrarComo`, `SEMILLA.maria|rodrigo|carla`, `consultar`, `valor` y `lit`
 *    existen en `sesion.ts` y `oraculo.ts` con las firmas que aquí se usan;
 *  · la siembra repite, sentencia por sentencia, la de
 *    `db/tests/m04-la-invitada-lee-y-responde.sql` (desafío → submitted →
 *    admissible → published, candidato en lista corta, invitación sin nombrar a
 *    quién); el sello `submitted_at` lo pone el disparador de la 0082;
 *  · los textos que se esperan son los que la pantalla pinta hoy.
 * NO se contrastó contra un navegador: selectores, tiempos de espera y que el
 * `<dialog>` nativo se comporte como se espera siguen sin medir.
 *
 * SEGUNDA REVISIÓN, 13-10-2026 (C-1 del CONTRA). Este spec NO SE COLECCIONABA:
 * no estaba en `testMatch` de `playwright.config.ts` ni en NO_CORREN, así que
 * lo de arriba describía un fichero que Playwright no veía. Ya está en
 * `testMatch` (`playwright test --list`: 8 pruebas aquí, 312 en 35 ficheros).
 * Sigue sin ejecutarse. La siembra se releyó contra los disparadores, uno por
 * uno, con el oráculo tal como es —`postgres`, sin inquilino fijado—:
 *  · 0036 `challenge_ciclo_de_vida`: las tres aristas son del grafo
 *    (draft→submitted→admissible→published), una por sentencia; el envío lleva
 *    objetivo y alcance, y la admisibilidad su `reviewed_at` nuevo;
 *  · 0081 `challenge_quien_revisa_solo_decide`: sin inquilino devuelve la fila
 *    sin más (`inquilino IS NULL`), así que no exige `vt.identity_id`;
 *  · 0082 `challenge_sella_el_envio`: pone `submitted_at` en el envío; por eso
 *    la dueña verá a la Secretaría Técnica entre quienes lo leen;
 *  · 0085: sus disparadores son de `membership`, `need` y `organization`; aquí
 *    no se inserta ninguna de las tres;
 *  · 0089, sello: lee `match_candidate` y `capability`; el superusuario no pasa
 *    por RLS, así que las encuentra. Clave compuesta
 *    `(challenge_id, organization_id)` (C-4): candidato, desafío e invitación
 *    son los tres de Agrícola, así que entra.
 * Lo que la lectura NO puede dar: que `psql` acepte cada sentencia tal como
 * está escrita. Eso lo dice la primera corrida.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, lit, valor } from "./oraculo";

const MARCA = `m04inv-${Date.now().toString(36)}`;
const AGRICOLA = SEMILLA.rodrigo.organizationId;
const RODRIGO = SEMILLA.rodrigo.identityId;
const UNACH = SEMILLA.maria.organizationId;
const MARIA = SEMILLA.maria.identityId;

const MENSAJE = `${MARCA} nos interesa su laboratorio`;
const CAPACIDAD = `${MARCA} Laboratorio de poscosecha`;

/** Un INSERT que devuelve el id (mismo apaño que `m03-ciclo.spec.ts`). */
function insertar(sql: string, queEs: string): string {
  const r = consultar(`WITH nueva AS (${sql}) SELECT id FROM nueva`);
  expect(r.ok, `no se pudo crear ${queEs}: ${r.ultima}`).toBe(true);
  expect(r.ultima, `${queEs} no devolvió un id: ${r.todo}`).toMatch(/^[0-9a-f-]{36}$/);
  return r.ultima.trim();
}

function ejecutar(sql: string, queEs: string): void {
  const r = consultar(sql);
  expect(r.ok, `falló ${queEs}: ${r.ultima}`).toBe(true);
}

let capacidad: string;

/** Un desafío de Agrícola publicado, con UnACh invitada. Devuelve los dos ids. */
function desafioConInvitacion(titulo: string): { desafio: string; invitacion: string } {
  const desafio = insertar(
    `INSERT INTO challenge (organization_id, created_by, title, objective, scope)
     VALUES (${lit(AGRICOLA)}::uuid, ${lit(RODRIGO)}::uuid, ${lit(titulo)},
             'reducir la pérdida de fruta', 'packing de Chillán')
     RETURNING id`,
    "el desafío",
  );
  // El grafo de la 0036, un paso por sentencia. Revisa María: no es quien lo creó.
  ejecutar(`UPDATE challenge SET status='submitted', updated_at=now() WHERE id=${lit(desafio)}`, "el envío a revisión");
  ejecutar(
    `UPDATE challenge SET status='admissible', reviewed_by=${lit(MARIA)}::uuid, reviewed_at=now(), updated_at=now()
      WHERE id=${lit(desafio)}`,
    "la admisibilidad",
  );
  ejecutar(
    `UPDATE challenge SET status='published', visibility='ecosystem', sent_to_matching_at=now(), updated_at=now()
      WHERE id=${lit(desafio)}`,
    "el envío a matching",
  );
  const candidato = insertar(
    `INSERT INTO match_candidate (organization_id, challenge_id, capability_id, origin, rationale, status,
                                  shortlisted_by, shortlisted_at, created_by)
     VALUES (${lit(AGRICOLA)}::uuid, ${lit(desafio)}::uuid, ${lit(capacidad)}::uuid, 'manual',
             'Tienen cámara de frío experimental.', 'en_shortlist', ${lit(RODRIGO)}::uuid, now(), ${lit(RODRIGO)}::uuid)
     RETURNING id`,
    "el candidato",
  );
  // Como invita el API: sin nombrar a quién. El sello lo pone el motor.
  const invitacion = insertar(
    `INSERT INTO collaboration_invitation (organization_id, candidate_id, message, sent_by, expires_at)
     VALUES (${lit(AGRICOLA)}::uuid, ${lit(candidato)}::uuid, ${lit(MENSAJE)}, ${lit(RODRIGO)}::uuid,
             now() + interval '14 days')
     RETURNING id`,
    "la invitación",
  );
  expect(
    valor(`SELECT invited_organization_id FROM collaboration_invitation WHERE id=${lit(invitacion)}`),
    "la invitación no quedó sellada con la organización invitada",
  ).toBe(UNACH);
  return { desafio, invitacion };
}

const estadoDe = (invitacion: string) =>
  valor(`SELECT status FROM collaboration_invitation WHERE id=${lit(invitacion)}`);

/** Las respuestas ≥400 del API mientras dura lo que se le pase. */
function vigilarElApi(page: Page): string[] {
  const fallidas: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/api/v1") && r.status() >= 400) {
      fallidas.push(`${r.status()} ${r.request().method()} ${r.url()}`);
    }
  });
  return fallidas;
}

test.beforeAll(() => {
  capacidad = insertar(
    `INSERT INTO capability (organization_id, subject_type, title, visibility, created_by)
     VALUES (${lit(UNACH)}::uuid, 'organizacion', ${lit(CAPACIDAD)}, 'ecosistema', ${lit(MARIA)}::uuid)
     RETURNING id`,
    "la capacidad de UnACh",
  );
});

test.afterAll(() => {
  // De las hojas a la raíz.
  consultar(
    `DELETE FROM collaboration_invitation
      WHERE challenge_id IN (SELECT id FROM challenge WHERE title LIKE ${lit(`${MARCA}%`)})`,
  );
  consultar(
    `DELETE FROM match_candidate
      WHERE challenge_id IN (SELECT id FROM challenge WHERE title LIKE ${lit(`${MARCA}%`)})`,
  );
  consultar(`DELETE FROM challenge WHERE title LIKE ${lit(`${MARCA}%`)}`);
  consultar(`DELETE FROM capability WHERE title = ${lit(CAPACIDAD)}`);
});

test.describe("M04 · la organización invitada lee el desafío y responde (#343)", () => {
  test("la invitada lo encuentra en «Mi trabajo», con quién invita y el plazo, y llega a la ficha", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} en la bandeja`;
    const { desafio } = desafioConInvitacion(titulo);
    await entrarComo(context, "maria");
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });

    const pendiente = page.getByRole("listitem").filter({ hasText: titulo });
    await expect(pendiente).toContainText("Invitación a colaborar");
    await expect(pendiente).toContainText(/Te invita\s+Agrícola/);
    await expect(pendiente).toContainText(/Responder hasta el \d{4}-\d{2}-\d{2}/);

    const fallidas = vigilarElApi(page);
    await pendiente.getByRole("link", { name: titulo }).click();
    await expect(page).toHaveURL((url) => url.pathname === `/challenges/${desafio}`);
    await expect(page.locator("h1").first()).toContainText(titulo);
    await page.waitForLoadState("networkidle");
    // Ni la necesidad de origen, ni la clasificación, ni el historial: nada que
    // el servidor le niegue se le llega a pedir.
    expect(fallidas, "la ficha de la invitada pidió algo que el API le negó").toEqual([]);
  });

  test("la invitada lo ve en «Desafíos», aparte de los propios y dicho en texto", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} en la lista`;
    desafioConInvitacion(titulo);
    await entrarComo(context, "maria");
    await page.goto("/challenges", { waitUntil: "networkidle" });

    const tabla = page.getByRole("table", { name: "Desafíos a los que invitaron a tu organización" });
    const fila = tabla.getByRole("row").filter({ hasText: titulo });
    await expect(fila).toContainText(/Invitación de Agrícola/);
    await expect(fila).toContainText("No es de tu organización");
    await expect(fila).toContainText(/Por responder hasta el/);
  });

  test("la ficha de la invitada es sólo lectura: su invitación, y nada de la dueña", async ({
    page,
    context,
  }) => {
    const { desafio } = desafioConInvitacion(`${MARCA} solo lectura`);
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });

    const invitacion = page.getByRole("region", { name: "La invitación de tu organización" });
    await expect(invitacion).toContainText("Por responder");
    await expect(invitacion).toContainText(CAPACIDAD);
    await expect(invitacion).toContainText(MENSAJE);
    await expect(invitacion).toContainText("Quién verá tu respuesta:");
    // De la nota se dice la verdad: quien invita aún no tiene pantalla que la muestre.
    await expect(invitacion).toContainText("Quién leerá la nota:");
    await expect(invitacion).toContainText(/todavía no la muestra/);
    await expect(invitacion.getByLabel(/Nota \(opcional\)/)).toBeVisible();
    await expect(page.getByText("Sólo lectura.")).toBeVisible();

    for (const nombre of [/guardar borrador/i, /cerrar desafío/i, /enviar a/i, /formular proyecto/i, /declarar/i]) {
      await expect(page.getByRole("button", { name: nombre })).toHaveCount(0);
    }
    await expect(page.getByRole("heading", { name: "Quién puede ayudar" })).toHaveCount(0);
    await expect(page.getByLabel("Título")).toHaveAttribute("readonly", "");
  });

  test("quien NO fue invitada recibe el mismo «no disponible», sin insinuar nada", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} ajeno`;
    const { desafio } = desafioConInvitacion(titulo);
    await entrarComo(context, "carla");
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { level: 1, name: "Desafío no disponible" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText(titulo);
    await expect(page.locator("main")).not.toContainText(/invit/i);
  });

  test("la dueña conserva su ficha: matching, y ninguna invitación «recibida»", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} de la dueña`;
    const { desafio } = desafioConInvitacion(titulo);
    await entrarComo(context, "rodrigo");
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });

    await expect(page.locator("h1").first()).toContainText(titulo);
    await expect(page.getByRole("heading", { name: "Quién puede ayudar" })).toBeVisible();
    await expect(page.getByRole("region", { name: /invitación de tu organización/i })).toHaveCount(0);
    await expect(page.getByText("Sólo lectura.")).toHaveCount(0);

    // El criterio de la issue: la ficha dice QUIÉN lo ve —con la organización
    // invitada, que el servidor cuenta en `visibleTo`— y deja de decir
    // «Ecosistema», que es la etiqueta guardada y ninguna política consulta.
    const visibilidad = page.getByText(/^Visibilidad:/);
    await expect(visibilidad).toContainText(/1 organización invitada a colaborar/);
    await expect(visibilidad).not.toContainText(/Ecosistema/);
  });

  test("la dueña lo ve igual en «Desafíos»: quién puede verlo, no «Ecosistema»", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} visible para`;
    desafioConInvitacion(titulo);
    await entrarComo(context, "rodrigo");
    await page.goto("/challenges", { waitUntil: "networkidle" });

    const fila = page.getByRole("table", { name: "Desafíos", exact: true }).getByRole("row").filter({ hasText: titulo });
    await expect(fila).toContainText(/1 organización invitada a colaborar/);
    await expect(fila).not.toContainText(/Ecosistema/);
  });

  test("aceptar: un clic, queda en la base con su nota y la invitada sigue leyendo", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} aceptada`;
    const { desafio, invitacion } = desafioConInvitacion(titulo);
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });

    const bloque = page.getByRole("region", { name: "La invitación de tu organización" });
    await bloque.getByLabel(/Nota \(opcional\)/).fill("Podemos partir en noviembre.");
    await bloque.getByRole("button", { name: "Aceptar la invitación" }).click();

    await expect.poll(() => estadoDe(invitacion), { timeout: 15_000 }).toBe("aceptada");
    expect(valor(`SELECT response_note FROM collaboration_invitation WHERE id=${lit(invitacion)}`)).toBe(
      "Podemos partir en noviembre.",
    );
    // Acotado por su texto: `getByRole("status")` a secas falla en modo estricto
    // si el bloque llega a tener otra región de estado. Hoy no la tiene —la
    // insignia de la web es un <span> sin `role`—, y así no depende de eso.
    await expect(bloque.getByRole("status").filter({ hasText: /Invitación aceptada/ })).toBeVisible();
    await expect(bloque).toContainText("Aceptada");
    await expect(bloque.getByRole("button", { name: "Aceptar la invitación" })).toHaveCount(0);

    // Sigue leyendo: la ficha se abre otra vez.
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toContainText(titulo);
  });

  test("rechazar pide confirmación; confirmado, queda en la base y la invitada deja de leer", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} rechazada`;
    const { desafio, invitacion } = desafioConInvitacion(titulo);
    await entrarComo(context, "maria");
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });

    const bloque = page.getByRole("region", { name: "La invitación de tu organización" });
    await bloque.getByRole("button", { name: "Rechazar…" }).click();
    const dialogo = page.getByRole("dialog");
    await expect(dialogo).toContainText(/No se puede deshacer desde aquí/);

    // Cancelar no envía nada.
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    expect(estadoDe(invitacion)).toBe("enviada");

    await bloque.getByRole("button", { name: "Rechazar…" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sí, rechazar la invitación" }).click();

    await expect.poll(() => estadoDe(invitacion), { timeout: 15_000 }).toBe("rechazada");
    await expect(page.getByRole("heading", { level: 1, name: "Invitación rechazada" })).toBeVisible();
    await expect(page.locator("main")).toContainText(/dejó de leer este desafío/);

    // Y es verdad: al volver a pedirla, la ficha ya no está.
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "Desafío no disponible" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText(titulo);
  });
});
