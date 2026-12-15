/**
 * M07 Oleada A — ciclo de dos partes (empresa ↔ universidad).
 *
 * Fixture: las postulaciones se siembran por SQL porque apply está cerrado
 * (I-30 / D1). Frase literal: ciclo no alcanzable en producción hasta la
 * decisión D1 / I-30.
 *
 * La sesión se acuña con `entrarComo` (sin AUTH_DEV_LOGIN).
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar } from "./oraculo";

const marca = (que: string) => `VTQA-M07A-${que}-${Date.now().toString(36)}`;
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

const ORG_AGRI = SEMILLA.rodrigo.organizationId;
const ORG_UNACH = SEMILLA.maria.organizationId;
const ID_RODRIGO = SEMILLA.rodrigo.identityId;
const ID_MARIA = SEMILLA.maria.identityId;

async function abrirPracticas(page: Page) {
  await page.goto("/internships", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: /pr[áa]cticas y tesis/i })).toBeVisible({
    timeout: 15_000,
  });
}

test.describe("M07 Oleada A · ciclo dos partes", () => {
  const titulos: string[] = [];

  test.afterAll(() => {
    if (titulos.length === 0) return;
    const prefijo = titulos[0]!.slice(0, 12);
    consultar(`
      DELETE FROM internship_checkpoint WHERE assignment_id IN (
        SELECT s.id FROM internship_assignment s
          JOIN internship_application a ON a.id = s.application_id
          JOIN internship_opportunity o ON o.id = a.opportunity_id
         WHERE o.title LIKE ${lit(prefijo + "%")});
      DELETE FROM internship_assignment WHERE application_id IN (
        SELECT a.id FROM internship_application a
          JOIN internship_opportunity o ON o.id = a.opportunity_id
         WHERE o.title LIKE ${lit(prefijo + "%")});
      DELETE FROM internship_opportunity WHERE title LIKE ${lit(prefijo + "%")};
    `);
  });

  test("empresa: alta completa; universidad: sin Seleccionar ni Cerrar; vacío de Asignaciones", async ({
    page,
    context,
  }) => {
    const fallidas: string[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/v1/internships") && r.status() >= 400) {
        fallidas.push(`${r.status()} ${r.request().method()} ${r.url()}`);
      }
    });

    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);

    const titulo = marca("alta");
    titulos.push(titulo);
    await page.getByRole("textbox", { name: "Nombre de la oportunidad" }).fill(titulo);
    await page.getByLabel("Descripción").fill("Empaque y cadena de frío en temporada.");
    await page.getByLabel("Vacantes").fill("2");
    await page.getByRole("button", { name: "Guardar oportunidad" }).click();
    const fila = page.getByRole("listitem").filter({ hasText: titulo });
    await expect(fila).toBeVisible();
    await expect(fila).toContainText("Borrador");

    // Publicar con plazo (sin petición fallida).
    await fila.getByRole("button", { name: "Publicar" }).click();
    const manana = new Date();
    manana.setUTCDate(manana.getUTCDate() + 20);
    const plazo = manana.toISOString().slice(0, 10);
    await fila.getByRole("textbox", { name: /hasta cu[áa]ndo/i }).fill(plazo);
    await fila.getByRole("button", { name: /publicar con ese plazo/i }).click();
    await expect(fila.getByText(/publicada|plazo/i).first()).toBeVisible();

    // Pestaña Asignaciones vacía con el mensaje de postulación cerrada.
    await page.getByRole("tab", { name: /asignaciones/i }).click();
    await expect(
      page.getByText(/La postulación todavía no está disponible en la plataforma/),
    ).toBeVisible();

    // Universidad: ve la oportunidad; no ofrece Seleccionar.
    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    const filaU = page.getByRole("listitem").filter({ hasText: titulo });
    await expect(filaU).toBeVisible();
    await filaU.getByRole("button", { name: /ver postulaciones/i }).click();
    await expect(filaU.getByRole("button", { name: /seleccionar/i })).toHaveCount(0);
    await page.getByRole("tab", { name: /asignaciones/i }).click();
    await expect(page.getByRole("button", { name: /^cerrar$/i })).toHaveCount(0);

    expect(fallidas, `hubo respuestas ≥400: ${fallidas.join("; ")}`).toEqual([]);
  });

  test("con fixture SQL: seleccionar → iniciar → seguimiento → cierre (D7 UI)", async ({
    page,
    context,
  }) => {
    // Fixture: apply cerrado. ciclo no alcanzable en producción hasta la decisión D1 / I-30.
    const titulo = marca("ciclo");
    titulos.push(titulo);

    const opp = consultar(
      `
      SELECT set_config('vt.organization_id', ${lit(ORG_AGRI)}, true);
      INSERT INTO internship_opportunity
        (organization_id, created_by, kind, title, description, vacancies, status, applications_close_on)
      VALUES (${lit(ORG_AGRI)}, ${lit(ID_RODRIGO)}, 'practica', ${lit(titulo)},
              'Fixture Oleada A', 1, 'publicada', (CURRENT_DATE + 30))
      RETURNING id;
    `,
      { rol: "vt_migrator" },
    );
    if (!opp.ok) throw new Error(`no se pudo sembrar oportunidad: ${opp.ultima}`);
    const oportunidadId = opp.ultima;

    const persona = consultar(
      `SELECT p.id FROM vt_identity vi JOIN person p ON p.id = vi.person_id WHERE vi.id = ${lit(ID_MARIA)}`,
    );
    if (!persona.ok) throw new Error(persona.ultima);
    const personId = persona.ultima;

    consultar(
      `
      SELECT set_config('vt.organization_id', ${lit(ORG_UNACH)}, true);
      SELECT set_config('vt.identity_id', ${lit(ID_MARIA)}, true);
      INSERT INTO internship_application
        (opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
      VALUES (${lit(oportunidadId)}, ${lit(personId)}, ${lit(ORG_UNACH)}, ${lit(ID_MARIA)},
              'Fixture: ciclo no alcanzable en producción hasta la decisión D1 / I-30.');
    `,
      { rol: "vt_migrator" },
    );

    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    const fila = page.getByRole("listitem").filter({ hasText: titulo });
    await expect(fila).toBeVisible();
    await fila.getByRole("button", { name: /ver postulaciones/i }).click();
    await expect(fila.getByRole("button", { name: /seleccionar/i })).toBeVisible();
    await fila.getByRole("button", { name: /seleccionar/i }).click();
    await fila.getByRole("button", { name: /registrar inicio/i }).click();
    const hoy = new Date().toISOString().slice(0, 10);
    await fila.getByLabel("Fecha de inicio").fill(hoy);
    await fila.getByRole("button", { name: /registrar inicio$/i }).click();

    await page.getByRole("tab", { name: /asignaciones/i }).click();
    const asig = page.getByTestId(/asig-/).first();
    await expect(asig).toBeVisible();
    await expect(asig.getByRole("button", { name: /^cerrar$/i })).toBeVisible();

    // Universidad registra seguimiento; no ve Cerrar (D7).
    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await page.getByRole("tab", { name: /asignaciones/i }).click();
    const asigU = page.getByTestId(/asig-/).first();
    await expect(asigU).toBeVisible();
    await expect(asigU.getByRole("button", { name: /^cerrar$/i })).toHaveCount(0);
    await asigU.getByRole("button", { name: /registrar seguimiento/i }).click();
    await asigU.getByLabel("Fecha del seguimiento").fill(hoy);
    await asigU.getByLabel("Qué se observó").fill("Buen avance en packing y cadena de frío.");
    await asigU.getByRole("button", { name: /guardar seguimiento/i }).click();

    // Empresa cierra.
    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    await page.getByRole("tab", { name: /asignaciones/i }).click();
    const asigE = page.getByTestId(/asig-/).first();
    await asigE.getByRole("button", { name: /^cerrar$/i }).click();
    await asigE.getByLabel("Nota de cierre").fill("Completó las horas y entregó el informe.");
    await asigE.getByRole("button", { name: /cerrar práctica/i }).click();
    await expect(asigE.getByText(/completada/i)).toBeVisible();
  });
});
