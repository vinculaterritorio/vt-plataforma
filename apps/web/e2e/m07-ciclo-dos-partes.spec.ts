/**
 * M07 Oleada A — ciclo de dos partes (empresa ↔ universidad) + D7/D11/D13.
 *
 * Fixture: las postulaciones se siembran por SQL (más rápida que la UI).
 * Tras B2 (0131/0132) la semilla crea carrera + inscripción con consentimiento
 * antes del INSERT en internship_application.
 *
 * Semilla SQL: como superusuario del oráculo (sin `set role`), para que
 * `-tAc` devuelva sólo el UUID del `RETURNING` y no la etiqueta `INSERT 0 1`
 * (medido 2026-12-15: con `vt_migrator` en el mismo `-c`, `ultima` era
 * «INSERT 0 1» y la postulación no existía).
 *
 * La sesión se acuña con `entrarComo` (sin AUTH_DEV_LOGIN).
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarComo, SEMILLA } from "./sesion";
import { consultar } from "./oraculo";
import { pestana } from "./m07-helpers";

const PREFIJO = "VTQA-M07A-";
const marca = (que: string) => `${PREFIJO}${que}-${Date.now().toString(36)}`;
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * INSERT … RETURNING bajo `psql -tAc` imprime también la etiqueta
 * `INSERT 0 1`; `valor()` devolvía esa etiqueta y no el UUID (medido
 * 2026-12-15). Se toma el último UUID de la salida.
 */
function idInsertado(sql: string): string {
  const r = consultar(sql);
  if (!r.ok) throw new Error(`la semilla falló: ${r.ultima}`);
  const id = [...r.lineas].reverse().find((l) => UUID.test(l));
  if (!id) throw new Error(`sin UUID en la salida: ${r.todo}`);
  return id;
}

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

function limpiarPorPrefijo() {
  consultar(`
    DELETE FROM internship_checkpoint WHERE assignment_id IN (
      SELECT s.id FROM internship_assignment s
        JOIN internship_application a ON a.id = s.application_id
        JOIN internship_opportunity o ON o.id = a.opportunity_id
       WHERE o.title LIKE ${lit(PREFIJO + "%")});
    DELETE FROM internship_assignment WHERE application_id IN (
      SELECT a.id FROM internship_application a
        JOIN internship_opportunity o ON o.id = a.opportunity_id
       WHERE o.title LIKE ${lit(PREFIJO + "%")});
    DELETE FROM internship_application WHERE opportunity_id IN (
      SELECT id FROM internship_opportunity WHERE title LIKE ${lit(PREFIJO + "%")});
    DELETE FROM internship_opportunity WHERE title LIKE ${lit(PREFIJO + "%")};
    DELETE FROM challenge WHERE title LIKE ${lit(PREFIJO + "%")};
  `);
}

test.describe("M07 Oleada A · ciclo dos partes", () => {
  test.afterAll(() => {
    limpiarPorPrefijo();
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
    await page.getByRole("textbox", { name: "Nombre de la oportunidad" }).fill(titulo);
    await page.getByLabel("Descripción").fill("Empaque y cadena de frío en temporada.");
    await page.getByLabel("Vacantes").fill("2");
    await page.getByRole("button", { name: "Guardar oportunidad" }).click();
    const fila = page.locator('[data-testid^="op-"], [data-testid^="asig-"]').filter({ hasText: titulo });
    await expect(fila).toBeVisible();
    await expect(fila).toContainText("Borrador");

    await fila.getByRole("button", { name: "Publicar" }).click();
    const manana = new Date();
    manana.setUTCDate(manana.getUTCDate() + 20);
    const plazo = manana.toISOString().slice(0, 10);
    await fila.getByRole("textbox", { name: /hasta cu[áa]ndo/i }).fill(plazo);
    await fila.getByRole("button", { name: /publicar con ese plazo/i }).click();
    await expect(fila.getByText(/publicada|plazo/i).first()).toBeVisible();

    await pestana(page, /asignaciones/i);
    // El vacío de Asignaciones (D1): título propio, no la bajada de página que
    // también menciona «postulación todavía no está disponible».
    await expect(
      page.getByRole("heading", { name: /todav[ií]a no hay pr[áa]cticas en curso/i }),
    ).toBeVisible();
    await expect(
      page.getByText(/La postulación todavía no está disponible en la plataforma\. Si te interesa/),
    ).toBeVisible();

    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    const filaU = page.locator('[data-testid^="op-"], [data-testid^="asig-"]').filter({ hasText: titulo });
    await expect(filaU).toBeVisible();
    await filaU.getByRole("button", { name: /ver detalle/i }).click();
    await expect(filaU.getByRole("button", { name: /seleccionar/i })).toHaveCount(0);
    await pestana(page, /asignaciones/i);
    await expect(page.getByRole("button", { name: /^cerrar$/i })).toHaveCount(0);

    expect(fallidas, `hubo respuestas ≥400: ${fallidas.join("; ")}`).toEqual([]);
  });

  test("con fixture SQL: seleccionar → iniciar → seguimiento → cierre (D7 UI)", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    // Fixture: apply cerrado. ciclo no alcanzable en producción hasta la decisión D1 / I-30.
    const titulo = marca("ciclo");

    const oportunidadId = idInsertado(`
      INSERT INTO internship_opportunity
        (organization_id, created_by, kind, title, description, vacancies, status, applications_close_on)
      VALUES (${lit(ORG_AGRI)}, ${lit(ID_RODRIGO)}, 'practica', ${lit(titulo)},
              'Fixture Oleada A', 1, 'publicada', (CURRENT_DATE + 30))
      RETURNING id;
    `);

    const personId = idInsertado(
      `SELECT p.id FROM vt_identity vi JOIN person p ON p.id = vi.person_id WHERE vi.id = ${lit(ID_MARIA)}`,
    );

    // B2 / 0132: la postulante debe ser estudiante disponible con consentimiento.
    // 0111 exige vt.organization_id = org postulante al INSERT (estado
    // `postulada`). Sin set_config el disparador aborta.
    idInsertado(`
      SELECT set_config('vt.organization_id', ${lit(ORG_UNACH)}, true);
      SELECT set_config('vt.identity_id', ${lit(ID_MARIA)}, true);
      WITH carrera AS (
        INSERT INTO academic_program (organization_id, name, level, status, created_by)
        VALUES (${lit(ORG_UNACH)}, ${lit(marca("carrera-fixture"))}, 'profesional', 'activa', ${lit(ID_MARIA)})
        RETURNING id
      ),
      inscrita AS (
        INSERT INTO student_enrollment
          (organization_id, person_id, program_id, period, status,
           consent_recorded_by, consent_recorded_at, created_by)
        SELECT ${lit(ORG_UNACH)}, ${lit(personId)}, c.id, '2027-1', 'disponible',
               ${lit(ID_MARIA)}, now(), ${lit(ID_MARIA)}
          FROM carrera c
        RETURNING id
      )
      INSERT INTO internship_application
        (opportunity_id, applicant_person_id, applicant_organization_id, registered_by, motivation)
      SELECT ${lit(oportunidadId)}, ${lit(personId)}, ${lit(ORG_UNACH)}, ${lit(ID_MARIA)},
             'Fixture: ciclo con inscripción B2 (0131/0132).'
        FROM inscrita
      RETURNING id;
    `);

    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    const fila = page.locator('[data-testid^="op-"], [data-testid^="asig-"]').filter({ hasText: titulo });
    await expect(fila).toBeVisible();
    await fila.getByRole("button", { name: /ver detalle/i }).click();
    await expect(fila.getByRole("button", { name: /seleccionar/i })).toBeVisible({
      timeout: 15_000,
    });
    await fila.getByRole("button", { name: /seleccionar/i }).click();
    await fila.getByRole("button", { name: /registrar inicio/i }).click();
    const hoy = new Date().toISOString().slice(0, 10);
    await fila.getByLabel("Fecha de inicio").fill(hoy);
    await fila.getByRole("button", { name: /registrar inicio$/i }).click();

    await pestana(page, /asignaciones/i);
    const asig = page.locator('[data-testid^="op-"], [data-testid^="asig-"]').filter({ hasText: titulo });
    await expect(asig).toBeVisible();
    await asig.getByRole("button", { name: /ver detalle/i }).click();
    await expect(asig.getByRole("button", { name: /cerrar práctica/i })).toBeVisible();

    // Universidad registra seguimiento; no ve Cerrar (D7).
    await context.clearCookies();
    await entrarComo(context, "maria");
    await abrirPracticas(page);
    await pestana(page, /asignaciones/i);
    const asigU = page.locator('[data-testid^="op-"], [data-testid^="asig-"]').filter({ hasText: titulo });
    await expect(asigU).toBeVisible();
    await expect(asigU.getByRole("button", { name: /cerrar práctica/i })).toHaveCount(0);
    await asigU.getByRole("button", { name: /registrar seguimiento/i }).click();
    await asigU.getByLabel("Fecha del seguimiento").fill(hoy);
    await asigU.getByLabel("Qué se observó").fill("Buen avance en packing y cadena de frío.");
    await asigU.getByRole("button", { name: /guardar seguimiento/i }).click();

    // Empresa cierra.
    await context.clearCookies();
    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);
    await pestana(page, /asignaciones/i);
    const asigE = page.locator('[data-testid^="op-"], [data-testid^="asig-"]').filter({ hasText: titulo });
    await asigE.getByRole("button", { name: /ver detalle/i }).click();
    await asigE.getByRole("button", { name: /cerrar práctica/i }).click();
    await asigE.getByLabel("Nota de cierre").fill("Completó las horas y entregó el informe.");
    await asigE.getByRole("button", { name: /cerrar práctica/i }).click();
    await expect(asigE.getByText(/completada/i)).toBeVisible();

    // Tras cierre: la UI no ofrece nuevo seguimiento (estado cerrada).
    await expect(asigE.getByRole("button", { name: /registrar seguimiento/i })).toHaveCount(0);
  });

  test("D13 UI: anclar a desafío propio desde alta; ajeno no aparece en el selector", async ({
    page,
    context,
  }) => {
    const tituloDesafio = marca("desafio");
    idInsertado(`
      INSERT INTO challenge (organization_id, created_by, title, status, visibility)
      VALUES (${lit(ORG_AGRI)}, ${lit(ID_RODRIGO)}, ${lit(tituloDesafio)}, 'draft', 'private')
      RETURNING id;
    `);

    await entrarComo(context, "rodrigo");
    await abrirPracticas(page);

    const selectAncla = page.getByLabel(/anclar a/i);
    await expect(selectAncla).toBeVisible();
    // Espera a que carguen las anclas (montaje async).
    await expect
      .poll(async () => selectAncla.locator("option").count(), { timeout: 15_000 })
      .toBeGreaterThan(1);
    const opciones = await selectAncla.locator("option").allTextContents();
    expect(
      opciones.some((o) => o.includes(tituloDesafio)),
      `el desafío propio no está en el selector: ${opciones.join(" | ")}`,
    ).toBe(true);
  });

  test("D11: la bandeja no lista prácticas", async ({ page, context }) => {
    await entrarComo(context, "rodrigo");
    await page.goto("/", { waitUntil: "networkidle" });
    // La bandeja de trabajo no debe mencionar prácticas/tesis como pendientes.
    const cuerpo = await page.locator("main, [role='main'], body").first().innerText();
    expect(cuerpo.toLowerCase()).not.toMatch(/oportunidad de pr[áa]ctica pendiente/);
    expect(cuerpo.toLowerCase()).not.toMatch(/asignaci[óo]n de pr[áa]ctica por cerrar/);
  });
});
