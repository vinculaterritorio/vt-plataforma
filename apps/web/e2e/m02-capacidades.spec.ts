/**
 * M02 — Mapa de capacidades, en el navegador.
 *
 * La regla del módulo es que **el nombre de una persona no cruza a otra
 * organización**, y la impone una proyección del servicio, no el motor: `person`
 * está fuera de RLS (ADR-045), así que la base deja pasar el nombre y quien lo
 * recorta es `capability.service`. Eso ya está medido por HTTP; lo que aquí se
 * mide es lo otro: que la cadena que el dueño quiere enseñar —registrar,
 * validar, compartir, y que otra institución lo vea recortado— se pueda recorrer
 * con el ratón, que es como se va a enseñar.
 *
 * Medido el 05-09-2026, antes de tocar nada: la pantalla sólo sabía LISTAR.
 * `setValidationStatus` y `setVisibility` existían en `services/capabilities.ts`
 * y no los llamaba nadie, así que una capacidad registrada desde el navegador
 * nacía `declarada` + `institucional` y se quedaba así para siempre. El motivo
 * de existir del módulo —buscar entre instituciones— no se podía enseñar.
 *
 * Los dos lados, siempre: la propia se valida y se comparte; la ajena se ve y
 * no ofrece ningún control. Sin el segundo, unos botones puestos en todas las
 * filas se verían igual de verdes.
 *
 * ──────────────────────────────── VALIDAR ES COSA DE DOS PERSONAS (13-10-2026)
 *
 * Hasta el 13-10-2026 este spec hacía que María registrara una capacidad y la
 * validara ella misma, de un clic. Era el hueco que señaló el CONTRA del
 * concilio del 09-10-2026: desde `caec16f` y `b278971` el API contesta 403 a
 * quien registró la capacidad o la editó por última vez, y a la autora que
 * quiere quitar un sello ajeno; y la pantalla ya no le pinta ese botón.
 *
 * En la UnACh sólo existe María, así que el recorrido necesita una SEGUNDA
 * gestora de la misma universidad, que esta prueba siembra y retira. Otra vez
 * los dos lados: la autora no tiene el botón y lee por qué; la segunda sí lo
 * tiene. Y a la vuelta, la autora tampoco puede quitar el sello que puso otra.
 *
 * Los MOTIVOS no están escritos aquí: son del servidor, y van a cambiar. Se
 * leen del API en cada punto y se comprueba que la fila pinta ESE texto.
 *
 * La sesión se acuña por fuera (`sesion.ts`). No se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import { entrarComo, type Forastera } from "./sesion";
import { sembrarPersona, retirarSembradas, type Sembrada } from "./administracion";

const API = "/api/v1";
/** La Universidad Adventista de Chile, donde María es gestora institucional. */
const ORG_UNACH = "00000000-0000-4000-8000-000000000001";
/**
 * Prefijo reconocible: estos datos QUEDAN en la base de la corrida, y algunos
 * quedan compartidos (`visibility = 'ecosistema'`), así que los ve toda
 * organización de la plataforma.
 * Para retirarlos:
 *
 *   docker exec vt_postgres psql -U postgres -d vt \
 *     -c "delete from audit_event where subject_type='capability'
 *          and subject_id in (select id from capability where title like 'VTQA-M02-%');" \
 *     -c "delete from capability where title like 'VTQA-M02-%';"
 */
const MARCA = `VTQA-M02-${Date.now().toString(36)}`;
/** `person.id` de María Fuentes en `db/seed-dev.sql` (identidad …031). */
const PERSONA_MARIA = "00000000-0000-4000-8000-000000000021";

interface Capacidad {
  id: string;
  title: string;
  personName: string | null;
  ownedByMe: boolean;
  visibility: string;
  validationStatus: string;
  puedeValidar?: boolean;
  motivoNoPuedeValidar?: string | null;
  puedeRetirarDictamen?: boolean;
  motivoNoPuedeRetirarDictamen?: string | null;
}

/** La capacidad de ese título, tal como el API se la sirve a quien pregunta. */
async function comoLaVe(api: APIRequestContext, titulo: string): Promise<Capacidad> {
  const res = await api.get(`${API}/capabilities?onlyMine=true&q=${encodeURIComponent(titulo)}`);
  expect(res.status(), await res.text()).toBe(200);
  const filas = (await res.json()) as Capacidad[];
  const fila = filas.find((c) => c.title === titulo);
  expect(fila, `el API no devolvió «${titulo}»`).toBeTruthy();
  return fila!;
}

/**
 * La segunda gestora de la UnACh. La siembra esta prueba por el oráculo —el
 * producto no tiene, a propósito, ninguna ruta por la que una gestora dé una
 * membresía (L-196)— y la retira al terminar.
 */
let segundaGestora: Sembrada;
let sesionDeLaSegunda: Forastera;

test.beforeAll(() => {
  segundaGestora = sembrarPersona(`${MARCA} Segunda Gestora`, {
    organizationId: ORG_UNACH,
    // El rol que corresponde a una universidad (#333): la base rechaza otro.
    role: "gestor_institucional",
  });
  sesionDeLaSegunda = {
    identityId: segundaGestora.identidad,
    organizationId: ORG_UNACH,
    role: "gestor_institucional",
    nombre: "la segunda gestora de la UnACh",
  };
});

test.afterAll(() => {
  // De mejor esfuerzo: tras validar, su identidad queda como `validated_by` de
  // una capacidad y firmando eventos de auditoría, y esas filas no se borran
  // para que una prueba quede limpia. La base `vt_e2e` se reconstruye en cada
  // corrida; lo que sí se va es su membresía.
  retirarSembradas(segundaGestora);
});

/** Crea por API lo que el formulario no ofrece (capacidades de persona). */
async function crearPorApi(
  api: APIRequestContext,
  cuerpo: Record<string, unknown>,
): Promise<Capacidad> {
  const res = await api.post(`${API}/capabilities`, { data: cuerpo });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as Capacidad;
}

test.describe("M02: capacidades en el navegador", () => {
  test("María registra y pide revisión, una segunda gestora valida, María comparte; la UBB lo ve marcado como ajeno", async ({
    browser,
  }) => {
    const ctxMaria = await browser.newContext();
    await entrarComo(ctxMaria, "maria");
    const maria = await ctxMaria.newPage();
    const apiMaria = ctxMaria.request;

    const titulo = `${MARCA} Laboratorio de suelos`;

    // ── Registrar ──────────────────────────────────────────────────────────
    await maria.goto("/capabilities/new");
    // Por id y no por etiqueta: «Capacidad» es también parte de «¿De quién es
    // la capacidad?», y `getByLabel` resuelve a dos elementos.
    await maria.locator("#cap-titulo").fill(titulo);
    await maria.locator("#cap-descripcion").fill("Análisis de suelos agrícolas.");
    await maria.getByRole("button", { name: /Registrar capacidad/ }).click();
    await maria.waitForURL("**/capabilities");

    const fila = maria.getByRole("row").filter({ hasText: titulo });
    await expect(fila).toBeVisible();
    // Nace declarada y reservada: los dos son decisiones, no valores sueltos.
    await expect(fila).toContainText("Declarada");
    await expect(fila).toContainText(/Sólo mi institución|institucional/i);

    // ── La autora NO valida lo suyo ────────────────────────────────────────
    // El lado que debe fallar, y va primero. No hay botón —ni apagado— y en su
    // sitio se lee el motivo, que es el que manda el servidor para esta fila.
    const paraMaria = await comoLaVe(apiMaria, titulo);
    expect(paraMaria.puedeValidar, "el API no debe dejar validar a la autora").toBe(false);
    expect(paraMaria.motivoNoPuedeValidar, "sin motivo no hay nada que leer").toBeTruthy();
    await expect(fila.getByRole("button", { name: `Validar «${titulo}»`, exact: true })).toHaveCount(0);
    await expect(fila).toContainText(paraMaria.motivoNoPuedeValidar!);
    // Y no es sólo la pantalla la que no ofrece: el servidor lo niega, con el
    // mismo texto. Si la web volviera a pintar el botón, daría esto.
    const intento = await apiMaria.patch(`${API}/capabilities/${paraMaria.id}/validation`, {
      data: { status: "validada" },
    });
    expect(intento.status(), await intento.text()).toBe(403);
    expect(((await intento.json()) as { error: { message: string } }).error.message).toBe(
      paraMaria.motivoNoPuedeValidar,
    );

    // ── Pedir revisión: lo que la autora SÍ puede hacer ────────────────────
    // No es validar, y la pantalla lo dice antes y después de pulsar.
    await expect(maria.getByText(/Pedir revisión no es validar/)).toBeVisible();
    await fila.getByRole("button", { name: `Pedir revisión «${titulo}»`, exact: true }).click();
    await expect(fila).toContainText("En revisión");
    await expect(
      maria.getByRole("status").filter({ hasText: "Todavía no está validada" }),
    ).toContainText(titulo);
    // Ya pedida, el botón no se queda; y sigue sin poder validarla.
    await expect(fila.getByRole("button", { name: `Pedir revisión «${titulo}»`, exact: true })).toHaveCount(0);
    await expect(fila.getByRole("button", { name: `Validar «${titulo}»`, exact: true })).toHaveCount(0);

    // ── Validar: la segunda gestora de la misma universidad ────────────────
    const ctxSegunda = await browser.newContext();
    await entrarComo(ctxSegunda, sesionDeLaSegunda);
    const segunda = await ctxSegunda.newPage();
    await segunda.goto("/capabilities");
    const filaDeLaSegunda = segunda.getByRole("row").filter({ hasText: titulo });
    await expect(filaDeLaSegunda).toContainText("En revisión");
    await filaDeLaSegunda.getByRole("button", { name: `Validar «${titulo}»`, exact: true }).click();
    await expect(filaDeLaSegunda).toContainText("Validada");
    // Quien puso el sello puede quitarlo: a ella sí se le ofrece.
    await expect(
      filaDeLaSegunda.getByRole("button", { name: `Quitar validación «${titulo}»`, exact: true }),
    ).toBeVisible();

    // ── De vuelta con María: validada, y el sello no es suyo ───────────────
    await maria.reload();
    await expect(fila).toContainText("Validada");
    const validadaParaMaria = await comoLaVe(apiMaria, titulo);
    expect(validadaParaMaria.validationStatus).toBe("validada");
    expect(
      validadaParaMaria.puedeRetirarDictamen,
      "la autora no quita la validación que puso otra persona",
    ).toBe(false);
    await expect(fila.getByRole("button", { name: `Quitar validación «${titulo}»`, exact: true })).toHaveCount(0);
    await expect(fila).toContainText(validadaParaMaria.motivoNoPuedeRetirarDictamen!);

    // ── Compartir ──────────────────────────────────────────────────────────
    // «Compartida» y no /región/i: el propio botón dice «Compartir con la
    // región», así que una expresión laxa se cumpliría sin haber cambiado
    // nada. Lo que tiene que cambiar es la ETIQUETA de visibilidad.
    //
    // «La región» y no «el ecosistema» desde el 13-10-2026 (I-6): el valor del
    // wire sigue siendo `ecosistema`, y por eso el PATCH de más abajo no cambia.
    await fila.getByRole("button", { name: /^Compartir/i }).click();
    await expect(fila).toContainText("Compartida con la región");

    // ── Y desde otra institución ───────────────────────────────────────────
    const ctxCarla = await browser.newContext();
    await entrarComo(ctxCarla, "carla");
    const carla = await ctxCarla.newPage();
    await carla.goto("/capabilities");
    const ajena = carla.getByRole("row").filter({ hasText: titulo });
    await expect(ajena).toBeVisible();
    await expect(ajena).toContainText("De otra institución");
    // El lado que debe fallar: sobre lo ajeno no hay control ninguno. El API
    // responde 404 a quien lo intente, y un botón que siempre falla es peor
    // que no tenerlo.
    await expect(ajena.getByRole("button")).toHaveCount(0);
    // Tampoco un motivo: sobre lo ajeno no hay nada que explicar.
    await expect(ajena.locator("[data-motivo]")).toHaveCount(0);

    await ctxMaria.close();
    await ctxSegunda.close();
    await ctxCarla.close();
  });

  test("RF-006: el nombre de la persona no cruza, y dentro sí se ve", async ({ browser }) => {
    const ctxMaria = await browser.newContext();
    await entrarComo(ctxMaria, "maria");
    const maria = await ctxMaria.newPage();
    const api = ctxMaria.request;

    // La persona de María, que sí es de su organización: el formulario no
    // ofrece capacidades de persona a propósito, así que entra por el API.
    // `GET /session` no devuelve `personId` —sólo la identidad—, así que sale
    // del seed, igual que los identificadores de `sesion.ts`.
    const titulo = `${MARCA} Diseño de procesos`;
    const capacidad = await crearPorApi(api, {
      subjectType: "persona",
      subjectPersonId: PERSONA_MARIA,
      title: titulo,
    });
    const compartir = await api.patch(`${API}/capabilities/${capacidad.id}/visibility`, {
      data: { visibility: "ecosistema" },
    });
    expect(compartir.status()).toBe(200);

    // Dentro: el nombre se ve. Sin este lado, el requisito se cumpliría no
    // mostrando nombres nunca.
    await maria.goto("/capabilities");
    const propia = maria.getByRole("row").filter({ hasText: titulo });
    await expect(propia).toBeVisible();
    await expect(propia).toContainText(/Persona · .+/);

    // Fuera: la capacidad sí, la persona no.
    const ctxCarla = await browser.newContext();
    await entrarComo(ctxCarla, "carla");
    const carla = await ctxCarla.newPage();
    await carla.goto("/capabilities");
    const ajena = carla.getByRole("row").filter({ hasText: titulo });
    await expect(ajena).toBeVisible();
    await expect(ajena).toContainText("Persona de Universidad Adventista de Chile");
    await expect(await carla.locator("body").innerText()).not.toMatch(/María Fuentes/i);

    await ctxMaria.close();
    await ctxCarla.close();
  });
});
