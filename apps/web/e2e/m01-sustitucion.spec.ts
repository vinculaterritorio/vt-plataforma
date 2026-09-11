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
import { test, expect } from "@playwright/test";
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
       VALUES ('${identidad}', '${ORG_UNACH}', 'gestor_regional', 'active') RETURNING id
     ) SELECT id FROM nueva`,
  );
  return { persona, identidad, membresia };
}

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

  test("con motivo, el traspaso ocurre y la base lo confirma", async ({ page, context }) => {
    await entrarComo(context, "maria");
    await page.goto("/memberships");

    await page.getByRole("button", { name: `Sustituir a ${SALIENTE}` }).click();
    await page.getByLabel("¿Quién sucede?").fill(MARCA);
    await page.getByRole("option", { name: SUCESORA }).click();
    await page.getByLabel("Motivo del traspaso").fill(`${MARCA}: se marcha al sector privado`);
    await page.getByRole("button", { name: /^Confirmar:/ }).click();

    await expect(page.locator("main").getByText(SUCESORA).first()).toBeVisible();

    // El oráculo. Criterios 1, 2 y 3 en tres consultas.
    expect(
      valor(`SELECT status FROM membership WHERE id = '${saliente.membresia}'`),
      "el saliente sigue en su puesto",
    ).toBe("revoked");
    expect(
      valor(
        `SELECT status FROM membership
          WHERE vt_identity_id = '${sucesora.identidad}' AND organization_id = '${ORG_UNACH}'
            AND role = 'gestor_regional'`,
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
