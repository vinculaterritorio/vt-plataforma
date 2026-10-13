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
 * La sesión se acuña por fuera (`sesion.ts`). No se enciende AUTH_DEV_LOGIN.
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import { entrarComo } from "./sesion";

const API = "/api/v1";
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
}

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
  test("María registra, valida y comparte; la UBB lo ve marcado como ajeno", async ({
    browser,
  }) => {
    const ctxMaria = await browser.newContext();
    await entrarComo(ctxMaria, "maria");
    const maria = await ctxMaria.newPage();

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

    // ── Validar ────────────────────────────────────────────────────────────
    await fila.getByRole("button", { name: /Validar/i }).click();
    await expect(fila).toContainText("Validada");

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

    await ctxMaria.close();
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
