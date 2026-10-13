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
 * `testMatch`, y `playwright test --list` lista sus pruebas (8 ese día; 9 desde
 * la del plazo, H-02). Sigue sin ejecutarse. La siembra se releyó contra los disparadores, uno por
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
 *
 * TERCERA REVISIÓN, 13-10-2026 (concilio, P7; W-1 y Q-1 del CONTRA). Tres
 * pruebas nuevas, al final, ESCRITAS Y NO EJECUTADAS (`playwright test --list`
 * las colecciona; correrlas es del supervisor):
 *  · P7: la dueña PUBLICA E INVITA POR LA PANTALLA —busca la capacidad, la propone, la
 *    pasa a la lista corta e invita—, la invitada entra por «Mi trabajo», lee
 *    y acepta, y la dueña lee la respuesta con su atribución. Se siembran el
 *    desafío admisible y la capacidad; la pantalla publica. El candidato y la invitación NO.
 *  · W-1: con la ficha de la dueña abierta, la invitada responde; al anotar
 *    encima, el 409 pone la lista al día sin recargar la página.
 *  · Q-1: la nota con que quien invita registra un rechazo no la lee la
 *    invitada, que es lo que dice el texto junto al campo.
 * La limpieza dejó de ser de mejor esfuerzo: borra también el rastro en la
 * bitácora, cuenta lo que queda y LANZA si no es cero.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar, lit, valor } from "./oraculo";
import { analizar, comoTexto } from "./axe";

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

/**
 * Cómo escribe la pantalla un día, y sólo un día: «20 de octubre de 2026»
 * (`lib/fechaLegible.ts`). Las expresiones de más abajo que lo esperan dentro
 * de una frase van escritas enteras y literales, no compuestas con ésta: el
 * lint del paquete tiene su tope de avisos agotado, y una expresión regular
 * armada en tiempo de ejecución sería el sexto.
 */
const UN_DIA_LEGIBLE = /^\d{1,2} de [a-záéíóúñ]+ de \d{4}$/;

/** El plazo por defecto de una invitación sembrada: dos semanas, como el del API. */
const EN_DOS_SEMANAS = "now() + interval '14 days'";

/**
 * Dentro de dos semanas, a las 22:30 de CHILE. A esa hora el instante cae, en
 * UTC, en el día siguiente (Chile va en UTC-3 o UTC-4): es la franja en que una
 * pantalla que pinte el instante en UTC —o en la zona de otro navegador— dice
 * un día distinto del que el API manda en `plazo`. SQL escrito aquí: no entra
 * ningún valor de fuera.
 */
const A_LAS_22_30_DE_CHILE =
  "((date_trunc('day', now() AT TIME ZONE 'America/Santiago') + interval '14 days 22 hours 30 minutes')" +
  " AT TIME ZONE 'America/Santiago')";

/** Los desafíos que sembró este fichero: con ellos se limpia y se cuenta el rastro. */
const sembrados: string[] = [];

/**
 * Un desafío de Agrícola sin candidato ni invitación. Por defecto publicado;
 * P7 lo deja admisible para medir la publicación desde la pantalla.
 */
function desafioPublicado(titulo: string, publicar = true): string {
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
  if (publicar) ejecutar(
    `UPDATE challenge SET status='published', visibility='ecosystem', sent_to_matching_at=now(), updated_at=now()
      WHERE id=${lit(desafio)}`,
    "el envío a matching",
  );
  sembrados.push(desafio);
  return desafio;
}

/** Un desafío de Agrícola publicado, con UnACh invitada. Devuelve los dos ids. */
function desafioConInvitacion(
  titulo: string,
  vence: string = EN_DOS_SEMANAS,
): { desafio: string; invitacion: string } {
  const desafio = desafioPublicado(titulo);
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
             ${vence})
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

/** El evento, no sólo la fila: firma la invitada en su propia bitácora. */
function respuestaAuditada(desafio: string, respuesta: 'aceptada' | 'rechazada'): void {
  const eventos = valor(
    `SELECT coalesce(json_agg(json_build_object(
       'organization', organization_id, 'actor', actor_identity,
       'subjectType', subject_type, 'detail', detail)), '[]'::json)::text
       FROM audit_event
      WHERE event_type='CollaborationInvitationAnswered' AND subject_id=${lit(desafio)}::uuid`,
  );
  expect(JSON.parse(eventos), 'actor, organización y lado del evento de respuesta').toEqual([{
    organization: UNACH,
    actor: MARIA,
    subjectType: 'challenge',
    detail: { subjectId: desafio, disposition: respuesta, capabilityId: capacidad, respondedBy: 'invited' },
  }]);
}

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

/** Un uuid que no es de nadie: para que un `IN (…)` no quede vacío. */
const NINGUNO = "00000000-0000-0000-0000-000000000000";

/**
 * Lo que este fichero dejó en la base, tabla por tabla; cadena vacía si nada.
 * Mira por los ids que sembró Y por la marca del título: una fila que se
 * hubiera creado sin apuntarse en `sembrados` también cuenta.
 */
function rastro(): string {
  const ids = [NINGUNO, ...sembrados].map(lit).join(", ");
  const marca = lit(`${MARCA}%`);
  return valor(
    `select coalesce(nullif(string_agg(tabla || '=' || n, ', ' order by tabla), ''), 'nada') from (
       select 'challenge' as tabla, count(*) as n from challenge where id in (${ids}) or title like ${marca}
       union all select 'match_candidate', count(*) from match_candidate where challenge_id in (${ids})
       union all select 'collaboration_invitation', count(*) from collaboration_invitation
                  where challenge_id in (${ids}) or message like ${marca}
       union all select 'audit_event', count(*) from audit_event
                  where subject_id::text in (${ids}, ${lit(capacidad || NINGUNO)})
       union all select 'capability', count(*) from capability where title like ${marca}
     ) q where n > 0`,
  );
}

/**
 * LIMPIEZA SIN RASTRO (concilio del 13-10-2026, P7). Hasta ese día eran cuatro
 * `DELETE` por `consultar`, que no lanza: si uno fallaba nadie se enteraba, y
 * lo que NUNCA se borraba era la bitácora. Cada propuesta, cada paso a la lista
 * corta, cada invitación y cada respuesta hechas por la pantalla dejan un
 * evento (`audit_event`, con el desafío en `subject_id`), y se quedaban ahí.
 *
 * Mismo molde que `retirarSinRastro` de `administracion.ts`: todo en UN
 * `psql -c`, que el servidor ejecuta como una sola transacción —o se va entero
 * o no se toca nada—, con `valor`, que lanza con el error de la base; después
 * se CUENTA lo que quedó y se lanza si no es cero.
 *
 * Borra filas de `audit_event`, y sólo éstas: las que hablan de los desafíos,
 * los candidatos, las invitaciones y la capacidad que creó este fichero, en la
 * base de la suite, que nace y muere con cada corrida. No es la bitácora de
 * nadie. Las sesiones de María, Rodrigo y Carla son de la semilla y no se tocan.
 *
 * El orden lo fijan las claves foráneas (leídas del catálogo de una base con la
 * 0089 el 13-10-2026): la invitación cuelga del candidato, del desafío y de la
 * capacidad; el candidato, del desafío y de la capacidad. Ningún disparador de
 * estas tablas actúa al borrar.
 */
test.afterAll(() => {
  const ids = [NINGUNO, ...sembrados].map(lit).join(", ");
  const marca = lit(`${MARCA}%`);
  valor(
    `delete from audit_event
      where subject_id::text in (
              select id::text from challenge where id in (${ids}) or title like ${marca}
              union all select id::text from match_candidate where challenge_id in (${ids})
              union all select id::text from collaboration_invitation where challenge_id in (${ids})
              union all select id::text from capability where title like ${marca});
     delete from collaboration_invitation where challenge_id in (${ids}) or message like ${marca};
     delete from match_candidate where challenge_id in (${ids});
     delete from challenge where id in (${ids}) or title like ${marca};
     delete from capability where title like ${marca};
     select 'retirado';`,
  );
  const quedan = rastro();
  if (quedan !== "nada") {
    throw new Error(`m04-invitada dejó filas en la base (marca ${MARCA}): ${quedan}`);
  }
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
    // H-02: el plazo escrito para leerse; la fecha de máquina va en `datetime`.
    await expect(pendiente).toContainText(/Responder hasta el \d{1,2} de [a-záéíóúñ]+ de \d{4}/);
    await expect(pendiente.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}$/);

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
    await expect(fila).toContainText(/Por responder hasta el \d{1,2} de [a-záéíóúñ]+ de \d{4}/);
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
    // De la nota se dice la verdad (Q-1 del CONTRA, 13-10-2026): la lee la
    // organización que invitó —cruza de organización—, aunque su pantalla del
    // desafío todavía no la muestra. Y el campo lleva ese texto como descripción.
    const quienLeeLaNota = invitacion.getByText("Quién leerá la nota:").locator("xpath=..");
    await expect(quienLeeLaNota).toContainText(/Quién leerá la nota:\s+Agrícola.*, que te invitó/);
    await expect(quienLeeLaNota).toContainText(/su pantalla del desafío todavía no la muestra/);
    await expect(quienLeeLaNota).not.toContainText(/sólo las personas de/);
    const campoDeLaNota = invitacion.getByLabel(/Nota \(opcional\)/);
    await expect(campoDeLaNota).toBeVisible();
    const idDelTexto = await quienLeeLaNota.getAttribute("id");
    expect(idDelTexto, "el texto de quién leerá la nota no tiene id").toBeTruthy();
    expect(
      ((await campoDeLaNota.getAttribute("aria-describedby")) ?? "").split(/\s+/),
      "el campo de la nota no lleva como descripción el texto de quién la leerá",
    ).toContain(idDelTexto);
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

/**
 * H-02 de ui-ux (#343). El plazo de una invitación dice el MISMO día en las
 * tres pantallas, y es el de Chile, mire quien mire.
 *
 * Aquí va con el API de verdad, que es lo que las pruebas de componente no
 * tienen: `plazo` de /work-queue lo calcula el servidor (el día en
 * America/Santiago) y `expiresAt` lo formatea el navegador. Si uno de los dos
 * usa otra zona, las pantallas se contradicen.
 *
 * El NAVEGADOR va en Tokio a propósito. La máquina de quien desarrolla está en
 * Chile, y ahí una pantalla que usara la zona del navegador diría lo mismo que
 * una que fija la del negocio: la prueba pasaría sin medir nada.
 */
test.describe("M04 · el plazo de la invitación dice el mismo día en las tres pantallas (H-02, #343)", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("vence a las 22:30 de Chile: «Mi trabajo», «Desafíos» y la ficha dicen ese día, con el navegador en Tokio", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} mismo dia`;
    const { desafio, invitacion } = desafioConInvitacion(titulo, A_LAS_22_30_DE_CHILE);

    // El oráculo: qué día es ese instante en Chile, y qué día es en UTC.
    const deLaInvitacion = `FROM collaboration_invitation WHERE id=${lit(invitacion)}`;
    const diaDeChile = valor(`SELECT to_char(expires_at AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD') ${deLaInvitacion}`);
    const diaUtc = valor(`SELECT to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') ${deLaInvitacion}`);
    expect(
      valor(`SELECT to_char(expires_at AT TIME ZONE 'America/Santiago', 'HH24:MI') ${deLaInvitacion}`),
      "la siembra no dejó la invitación venciendo a las 22:30 de Chile",
    ).toBe("22:30");
    expect(diaUtc, "a las 22:30 de Chile el día UTC tiene que ser ya el siguiente: si no, esto no mide nada").not.toBe(
      diaDeChile,
    );

    await entrarComo(context, "maria");

    // 1. «Mi trabajo»: el valor de máquina es el día de Chile, y el texto se lee.
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    const enLaBandeja = page.getByRole("listitem").filter({ hasText: titulo }).locator("time");
    await expect(enLaBandeja).toHaveAttribute("datetime", diaDeChile);
    const elDia = ((await enLaBandeja.textContent()) ?? "").trim();
    expect(elDia, "la bandeja no escribe el plazo para leerse").toMatch(UN_DIA_LEGIBLE);

    // 2. «Desafíos»: las mismas palabras.
    await page.goto("/challenges", { waitUntil: "networkidle" });
    const enElListado = page
      .getByRole("table", { name: "Desafíos a los que invitaron a tu organización" })
      .getByRole("row")
      .filter({ hasText: titulo })
      .locator("time");
    await expect(enElListado).toHaveText(elDia);

    // 3. La ficha: el mismo día, y la hora de Chile, no la de Tokio.
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
    const enLaFicha = page
      .getByRole("region", { name: "La invitación de tu organización" })
      .locator("time")
      .first();
    await expect(enLaFicha).toHaveText(`${elDia}, 22:30`);
    await expect(page.getByRole("region", { name: "La invitación de tu organización" })).toContainText(
      "(hora de Chile)",
    );
  });
});

/**
 * H-01 y H-06 de ui-ux (#343), medidos donde se pueden medir: en un navegador
 * a 390 px. jsdom no maqueta, así que las pruebas de componente sólo fijan de
 * qué regla sale el alto y en qué orden va el marcado; aquí se miden las cajas.
 */
test.describe("M04 · la invitada a 390 px: objetivos táctiles y orden de lectura (H-01, H-06, #343)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("el enlace del pendiente y los botones miden 44 px, y el objetivo va antes que la respuesta", async ({
    page,
    context,
  }) => {
    const titulo = `${MARCA} a 390`;
    const { desafio } = desafioConInvitacion(titulo);
    await entrarComo(context, "maria");

    // H-01. El título del pendiente es un destino táctil autónomo.
    await page.goto("/mi-trabajo", { waitUntil: "networkidle" });
    const enlace = page.getByRole("listitem").filter({ hasText: titulo }).getByRole("link", { name: titulo });
    const cajaDelEnlace = await enlace.boundingBox();
    expect(cajaDelEnlace, "el enlace del pendiente no está en pantalla").not.toBeNull();
    expect(Math.round(cajaDelEnlace!.height), "el enlace del pendiente mide menos de 44 px").toBeGreaterThanOrEqual(44);

    // H-06. En la ficha se lee a qué se invita antes de llegar a la respuesta.
    await page.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
    const respuesta = page.getByRole("region", { name: "La invitación de tu organización" });
    const cajaObjetivo = await page.getByLabel("Objetivo").boundingBox();
    const cajaAlcance = await page.getByLabel("Alcance").boundingBox();
    const cajaRespuesta = await respuesta.boundingBox();
    expect(cajaObjetivo, "no se ve el objetivo").not.toBeNull();
    expect(cajaAlcance, "no se ve el alcance").not.toBeNull();
    expect(cajaRespuesta, "no se ve el bloque de la invitación").not.toBeNull();
    expect(cajaObjetivo!.y, "el objetivo va por debajo de la respuesta").toBeLessThan(cajaRespuesta!.y);
    expect(
      cajaAlcance!.y + cajaAlcance!.height,
      "el alcance termina por debajo de donde empieza la respuesta",
    ).toBeLessThanOrEqual(cajaRespuesta!.y);

    // Y los dos botones de responder, a 44 px y sin desbordar el ancho.
    for (const nombre of ["Aceptar la invitación", "Rechazar…"]) {
      const caja = await respuesta.getByRole("button", { name: nombre }).boundingBox();
      expect(caja, `no se ve «${nombre}»`).not.toBeNull();
      expect(Math.round(caja!.height), `«${nombre}» mide menos de 44 px`).toBeGreaterThanOrEqual(44);
      expect(caja!.x + caja!.width, `«${nombre}» se sale de los 390 px`).toBeLessThanOrEqual(390);
    }
  });
});

/** Ninguna infracción `critical` ni `serious` de axe en la página, tal como está. */
async function sinInfraccionesGraves(page: Page, donde: string): Promise<void> {
  const infracciones = await analizar(page);
  expect(
    infracciones
      .filter((v) => v.impact === "critical" || v.impact === "serious")
      .map((v) => `${v.impact} · ${v.id}`),
    comoTexto(donde, infracciones),
  ).toEqual([]);
}

/** La fila de un candidato en «Quién puede ayudar», por la capacidad que lleva. */
const filaDelCandidato = (page: Page) => page.locator('[data-testid^="cand-"]').filter({ hasText: CAPACIDAD });

/**
 * P7 del concilio del 13-10-2026 (#343). Las demás pruebas de este fichero
 * SIEMBRAN el candidato y la invitación por SQL: prueban lo que ve la invitada,
 * pero no que la invitación que crea la pantalla de la dueña sea la misma cosa.
 * Aquí la invitación la crea el API, llamado por la pantalla, con la sesión de
 * la dueña; lo único sembrado es el desafío admisible y la capacidad de la
 * universidad. La dueña publica con «Enviar a matching»; necesidad,
 * conversión, envío y admisibilidad pertenecen a otra cadena de criterios.
 *
 * Dos personas, dos contextos de navegador: cada una con su sesión, como en la
 * vida real, y la ficha de la dueña sigue abierta mientras la invitada responde.
 */
test.describe("M04 · la dueña invita por la pantalla, la invitada responde y la dueña lo lee (P7, #343)", () => {
  test("de punta a punta: buscar, proponer, lista corta e invitar por la pantalla; la invitada entra, lee y acepta; la dueña ve de qué lado vino la respuesta", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const titulo = `${MARCA} por pantalla`;
    const FUNDAMENTO = "Tienen laboratorio de poscosecha y cámara de frío experimental.";
    const NOTA = `${MARCA} podemos partir en noviembre, con dos personas del laboratorio`;
    const desafio = desafioPublicado(titulo, false);
    const deEsteDesafio = `FROM collaboration_invitation WHERE challenge_id=${lit(desafio)}`;

    // De partida no hay candidato ni invitación: lo que aparezca lo creó la pantalla.
    expect(valor(`SELECT count(*)::text FROM match_candidate WHERE challenge_id=${lit(desafio)}`)).toBe("0");
    expect(valor(`SELECT count(*)::text ${deEsteDesafio}`)).toBe("0");

    const ctxDuena = await browser.newContext();
    const ctxInvitada = await browser.newContext();
    try {
      // ── 1. La DUEÑA invita por la pantalla ────────────────────────────────
      await entrarComo(ctxDuena, "rodrigo");
      const duena = await ctxDuena.newPage();
      await duena.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      await duena.getByRole('button', { name: /enviar a matching/i }).click();
      await expect.poll(
        () => valor(`SELECT status || ' ' || visibility FROM challenge WHERE id=${lit(desafio)}`),
        { timeout: 15_000 },
      ).toBe('published ecosystem');
      await expect(duena.getByRole("heading", { name: "Quién puede ayudar" })).toBeVisible();

      // Buscar. Por id: «Buscar capacidades para este desafío» nombra también
      // al formulario, y `getByLabel` resolvería a dos elementos. Intro envía.
      await duena.locator("#match-buscar").fill(CAPACIDAD);
      await duena.locator("#match-buscar").press("Enter");

      // Proponer, con su fundamento. Proponer NO invita.
      const compatible = duena.getByRole("listitem").filter({ hasText: CAPACIDAD });
      await compatible.getByRole("button", { name: "Proponer como candidata" }).click();
      await compatible.getByLabel("Por qué esta capacidad sirve").fill(FUNDAMENTO);
      await compatible.getByRole("button", { name: "Proponer", exact: true }).click();

      const candidato = filaDelCandidato(duena);
      await expect(candidato).toContainText(FUNDAMENTO);
      expect(valor(`SELECT count(*)::text ${deEsteDesafio}`), "proponer no debe invitar a nadie").toBe("0");

      // Lista corta, y sólo entonces invitar: dos decisiones, dos clics (RF-004).
      await candidato.getByRole("button", { name: "Pasar a lista corta" }).click();
      await candidato.getByRole("button", { name: "Invitar a colaborar" }).click();
      await expect(duena.getByRole("status").filter({ hasText: "Invitación enviada." })).toBeVisible();
      await expect(candidato).toContainText("invitación enviada");
      // Sin respuesta no hay lado que decir.
      await expect(candidato).not.toContainText(/respondida por|anotada por/);

      // El oráculo: la creó el API con la sesión de Rodrigo, y el motor la selló.
      await expect.poll(() => valor(`SELECT count(*)::text ${deEsteDesafio}`), { timeout: 15_000 }).toBe("1");
      const invitacion = valor(`SELECT id::text ${deEsteDesafio}`);
      expect(
        valor(
          `SELECT status || '|' || sent_by::text || '|' || organization_id::text || '|' ||
                  invited_organization_id::text || '|' || capability_id::text || '|' ||
                  coalesce(responded_side, 'sin respuesta') ${deEsteDesafio}`,
        ),
        "la invitación no quedó como la deja el API cuando la dueña invita desde su pantalla",
      ).toBe(`enviada|${RODRIGO}|${AGRICOLA}|${UNACH}|${capacidad}|sin respuesta`);
      await sinInfraccionesGraves(duena, "ficha de la dueña, con la invitación enviada");

      // ── 2. La INVITADA entra, lee y responde ──────────────────────────────
      await entrarComo(ctxInvitada, "maria");
      const invitada = await ctxInvitada.newPage();
      // Por donde le llega: «Mi trabajo».
      await invitada.goto("/mi-trabajo", { waitUntil: "networkidle" });
      const pendiente = invitada.getByRole("listitem").filter({ hasText: titulo });
      await expect(pendiente).toContainText("Invitación a colaborar");
      await expect(pendiente).toContainText(/Te invita\s+Agrícola/);
      await pendiente.getByRole("link", { name: titulo }).click();
      await expect(invitada).toHaveURL((url) => url.pathname === `/challenges/${desafio}`);

      // Lee el desafío: a qué la invitan, antes de responder.
      await expect(invitada.locator("h1").first()).toContainText(titulo);
      await expect(invitada.getByLabel("Objetivo")).toHaveValue("reducir la pérdida de fruta");
      await expect(invitada.getByLabel("Alcance")).toHaveValue("packing de Chillán");
      await expect(invitada.getByText("Sólo lectura.")).toBeVisible();

      const bloque = invitada.getByRole("region", { name: "La invitación de tu organización" });
      await expect(bloque).toContainText("Por responder");
      await expect(bloque).toContainText(CAPACIDAD);
      // Pendiente: de quién respondió no se dice nada.
      await expect(bloque.getByText("Quién respondió", { exact: true })).toHaveCount(0);

      // Q-1: junto al campo de la nota, quién la leerá —la organización que
      // invitó—, y el campo lo lleva como descripción.
      const campoDeLaNota = bloque.getByLabel(/Nota \(opcional\)/);
      const quienLeeLaNota = bloque.getByText("Quién leerá la nota:").locator("xpath=..");
      await expect(quienLeeLaNota).toContainText(/Quién leerá la nota:\s+Agrícola.*, que te invitó/);
      const idDelTexto = await quienLeeLaNota.getAttribute("id");
      expect(idDelTexto, "el texto de quién leerá la nota no tiene id").toBeTruthy();
      expect(((await campoDeLaNota.getAttribute("aria-describedby")) ?? "").split(/\s+/)).toContain(idDelTexto);
      await sinInfraccionesGraves(invitada, "ficha de la invitada, con la invitación por responder");

      await campoDeLaNota.fill(NOTA);
      await bloque.getByRole("button", { name: "Aceptar la invitación" }).click();

      // El oráculo: aceptada, del lado de la invitada, firmada por María.
      await expect.poll(() => estadoDe(invitacion), { timeout: 15_000 }).toBe("aceptada");
      expect(
        valor(`SELECT responded_side || '|' || responded_by::text || '|' || response_note ${deEsteDesafio}`),
        "la respuesta no quedó del lado de la invitada, con su persona y su nota",
      ).toBe(`invitada|${MARIA}|${NOTA}`);
      respuestaAuditada(desafio, 'aceptada');

      // A la invitada se le dice que la respondió SU organización. Sin nombrar a María.
      await expect(bloque.getByRole("status").filter({ hasText: /Invitación aceptada/ })).toBeVisible();
      await expect(bloque.getByText("Quién respondió", { exact: true }).locator("xpath=..")).toContainText(
        "Tu organización",
      );
      await expect(bloque).toContainText(/La aceptó .+, y Agrícola.+ lo ve así en su desafío/);
      await expect(bloque).toContainText("Nota de tu organización");
      await expect(bloque).toContainText(NOTA);
      await expect(bloque).not.toContainText(/registró quien invita/);
      await expect(bloque.getByRole("button", { name: "Aceptar la invitación" })).toHaveCount(0);
      await sinInfraccionesGraves(invitada, "ficha de la invitada, con la invitación aceptada");

      // ── 3. La DUEÑA ve la respuesta, con su atribución ────────────────────
      await duena.reload({ waitUntil: "networkidle" });
      const respondido = filaDelCandidato(duena);
      await expect(respondido).toContainText("invitación aceptada, respondida por la organización invitada");
      await expect(respondido).not.toContainText(/anotada por quien invita/);
      // Con la respuesta dada la fila no ofrece nada: ni anotar encima ni reinvitar.
      await expect(respondido.getByRole("button")).toHaveCount(0);
      await sinInfraccionesGraves(duena, "ficha de la dueña, con la respuesta de la invitada");

      /*
       * Lo que el texto junto al campo le dijo a la invitada: que su nota «sale
       * en la descarga de los datos» de quien invitó. Se mide si Rodrigo puede
       * pedir esa descarga; si su rol no puede, queda dicho que no se midió.
       */
      const descarga = await ctxDuena.request.get("/api/v1/mi-organizacion/datos");
      if (descarga.ok()) {
        expect(await descarga.text(), "la descarga de quien invita no trae la nota de la invitada").toContain(NOTA);
      } else {
        test.info().annotations.push({
          type: "NO MEDIDO",
          description: `la descarga de datos de quien invita respondió ${descarga.status()}: no se comprobó que traiga la nota`,
        });
      }
    } finally {
      await ctxDuena.close();
      await ctxInvitada.close();
    }
  });

  /*
   * W-1 del CONTRA, con el API de verdad. La dueña tiene la ficha abierta; la
   * invitada responde por su cuenta; la dueña, que sigue viendo «enviada»,
   * anota encima. El servidor contesta 409 y no pisa nada (C-2). Hasta el
   * 13-10-2026 la pantalla pintaba la frase —«vuelve a cargar los candidatos»—
   * y dejaba la fila como estaba.
   */
  test("W-1: con la ficha de la dueña abierta, la invitada responde; al anotar encima, la lista se pone al día sola y nada se pisa", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const titulo = `${MARCA} lista al dia`;
    const { desafio, invitacion } = desafioConInvitacion(titulo);
    const deLaInvitacion = `FROM collaboration_invitation WHERE id=${lit(invitacion)}`;

    const ctxDuena = await browser.newContext();
    const ctxInvitada = await browser.newContext();
    try {
      await entrarComo(ctxDuena, "rodrigo");
      const duena = await ctxDuena.newPage();
      await duena.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const fila = filaDelCandidato(duena);
      await expect(fila).toContainText("invitación enviada");
      await expect(fila.getByRole("button", { name: "Registrar que aceptó" })).toBeVisible();

      // Mientras tanto, la invitada rechaza desde su ficha.
      await entrarComo(ctxInvitada, "maria");
      const invitada = await ctxInvitada.newPage();
      await invitada.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const bloque = invitada.getByRole("region", { name: "La invitación de tu organización" });
      await bloque.getByRole("button", { name: "Rechazar…" }).click();
      await invitada.getByRole("dialog").getByRole("button", { name: "Sí, rechazar la invitación" }).click();
      await expect.poll(() => estadoDe(invitacion), { timeout: 15_000 }).toBe("rechazada");
      respuestaAuditada(desafio, 'rechazada');

      // La dueña, con la lista vieja, anota que aceptó.
      const conflicto = duena.waitForResponse((r) =>
        new URL(r.url()).pathname === `/api/v1/collaboration-invitations/${invitacion}/actions/respond` &&
        r.request().method() === 'POST',
      );
      await fila.getByRole("button", { name: "Registrar que aceptó" }).click();
      expect((await conflicto).status(), 'la respuesta concurrente debe ser HTTP 409').toBe(409);

      // La frase del servidor, tal cual…
      await expect(duena.getByRole("alert").filter({ hasText: /ya no está pendiente/ })).toBeVisible();
      // …y la fila al día SIN recargar la página: rechazada, y por la invitada.
      await expect(fila).toContainText("invitación rechazada, respondida por la organización invitada");
      await expect(fila.getByRole("button", { name: /Registrar que/ })).toHaveCount(0);
      await expect(duena.getByRole("status").filter({ hasText: "Registrada la aceptación." })).toHaveCount(0);

      // Y en la base no se pisó nada: sigue rechazada, del lado de la invitada.
      expect(
        valor(`SELECT status || '|' || responded_side || '|' || responded_by::text ${deLaInvitacion}`),
        "la anotación de quien invita pisó la respuesta de la invitada",
      ).toBe(`rechazada|invitada|${MARIA}`);
      respuestaAuditada(desafio, 'rechazada');
    } finally {
      await ctxDuena.close();
      await ctxInvitada.close();
    }
  });

  /*
   * Q-1 del CONTRA, el otro sitio donde se escribe una nota: quien invita, al
   * registrar un rechazo. El texto junto al campo dice que la organización
   * invitada NO la leerá. Eso se LEYÓ de la política de la 0089 (la invitada
   * lee su invitación sólo mientras está vigente) y aquí se mide: si un día la
   * invitada pasa a leer esa nota, esta prueba se pone roja y el texto cambia.
   */
  test("Q-1: la nota con que quien invita registra un rechazo dice quién la leerá, y la invitada no la lee", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const titulo = `${MARCA} nota de quien invita`;
    const NOTA_DE_QUIEN_INVITA = `${MARCA} dijeron por teléfono que este semestre no pueden`;
    const { desafio, invitacion } = desafioConInvitacion(titulo);
    const deLaInvitacion = `FROM collaboration_invitation WHERE id=${lit(invitacion)}`;

    const ctxDuena = await browser.newContext();
    const ctxInvitada = await browser.newContext();
    try {
      await entrarComo(ctxDuena, "rodrigo");
      const duena = await ctxDuena.newPage();
      await duena.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      const fila = filaDelCandidato(duena);
      await fila.getByRole("button", { name: "Registrar que rechazó" }).click();

      // Junto al campo, en texto, y como descripción del campo.
      const campo = fila.getByLabel(/Qué dijeron al rechazar/);
      const quien = fila.getByText("Quién leerá esta nota:").locator("xpath=..");
      await expect(quien).toBeVisible();
      await expect(quien).toContainText(/las personas de tu organización/);
      await expect(quien).toContainText(/no la leerá: con el rechazo registrado deja de ver esta invitación/);
      const idDelTexto = await quien.getAttribute("id");
      expect(idDelTexto, "el texto de quién leerá la nota no tiene id").toBeTruthy();
      expect(((await campo.getAttribute("aria-describedby")) ?? "").split(/\s+/)).toContain(idDelTexto);
      await sinInfraccionesGraves(duena, "ficha de la dueña, con el campo de la nota del rechazo abierto");

      await campo.fill(NOTA_DE_QUIEN_INVITA);
      await fila.getByRole("button", { name: "Registrar el rechazo" }).click();
      await expect.poll(() => estadoDe(invitacion), { timeout: 15_000 }).toBe("rechazada");
      expect(valor(`SELECT responded_side || '|' || response_note ${deLaInvitacion}`)).toBe(
        `quien_invita|${NOTA_DE_QUIEN_INVITA}`,
      );
      // A quien invita se le recuerda que lo anotó ella, no la otra parte.
      await expect(fila).toContainText("invitación rechazada, anotada por quien invita");

      // La invitada no la lee: ni por la ficha, ni por su lista, ni por el API.
      await entrarComo(ctxInvitada, "maria");
      const ficha = await ctxInvitada.request.get(`/api/v1/challenges/${desafio}`);
      expect(ficha.status(), "la invitada sigue leyendo un desafío cuya invitación figura rechazada").toBe(404);
      const lista = await ctxInvitada.request.get("/api/v1/challenges?scope=invited");
      expect(lista.ok(), `la lista de la invitada respondió ${lista.status()}`).toBe(true);
      const cuerpoDeLaLista = await lista.text();
      expect(cuerpoDeLaLista).not.toContain(NOTA_DE_QUIEN_INVITA);
      expect(cuerpoDeLaLista).not.toContain(desafio);

      const invitada = await ctxInvitada.newPage();
      await invitada.goto(`/challenges/${desafio}`, { waitUntil: "networkidle" });
      await expect(invitada.getByRole("heading", { level: 1, name: "Desafío no disponible" })).toBeVisible();
      await expect(invitada.locator("main")).not.toContainText(NOTA_DE_QUIEN_INVITA);

      // Las dos descargas de datos, si cada rol puede pedir la suya: la de
      // quien invita trae la nota (es lo que dice el texto); la de la invitada, no.
      const descargas = [
        { de: "la invitada", respuesta: await ctxInvitada.request.get("/api/v1/mi-organizacion/datos"), trae: false },
        { de: "quien invita", respuesta: await ctxDuena.request.get("/api/v1/mi-organizacion/datos"), trae: true },
      ];
      for (const { de, respuesta, trae } of descargas) {
        if (!respuesta.ok()) {
          test.info().annotations.push({
            type: "NO MEDIDO",
            description: `la descarga de datos de ${de} respondió ${respuesta.status()}: no se comprobó la nota en ella`,
          });
          continue;
        }
        const laTrae = (await respuesta.text()).includes(NOTA_DE_QUIEN_INVITA);
        expect(laTrae, `la descarga de datos de ${de}: ¿trae la nota de quien invita?`).toBe(trae);
      }
    } finally {
      await ctxDuena.close();
      await ctxInvitada.close();
    }
  });
});
