/**
 * T-QA UI — matriz de aceptación por rol (E2E sin Google).
 * Contrato: gobernanza/MATRIZ_ACEPTACION_VS01.md + destil C1 Brief L35–37.
 *
 * Mockea sesión completa: cookie vt_sid + endpoints /api/v1/session y /api/v1/contexts.
 * Simula tres personas del corpus de aceptación (OIDC sub: google-oauth2|*).
 */
import { test, expect, type Page } from "@playwright/test";
import { createMockSession } from "./fixtures/mock-session";

const TITLE_FRAMBUESA = "Pérdidas post-cosecha en productores de frambuesa";
const TITLE_MIEL = "Trazabilidad de origen en miel";

// IDs del corpus de aceptación (mock-corpus.ts)
const MARIA_CONFIG = {
  userId: "google-oauth2|123456",
  displayName: "María Fuentes",
  organizationId: "00000000-0000-4000-8000-000000000001", // ORG_UNACH
  organizationName: "Universidad Adventista de Chile",
  role: "gestor_institucional",
  membershipId: "00000000-0000-4000-8000-000000000011", // MEMBERSHIP_MARIA_UNACH
};

const RODRIGO_CONFIG = {
  userId: "google-oauth2|rodrigo",
  displayName: "Rodrigo Pérez",
  organizationId: "00000000-0000-4000-8000-000000000004", // ORG_AGRICOLA_LAS_VEGAS
  organizationName: "Agrícola Las Vegas Ltda.",
  role: "representante_empresarial",
  membershipId: "00000000-0000-4000-8000-000000000014", // MEMBERSHIP_RODRIGO_AGRICOLA
};

const CARLA_CONFIG = {
  userId: "google-oauth2|carla",
  displayName: "Carla Muñoz",
  organizationId: "00000000-0000-4000-8000-000000000005", // ORG_UBB
  organizationName: "Universidad del Biobío",
  role: "gestor_institucional",
  membershipId: "00000000-0000-4000-8000-000000000015", // MEMBERSHIP_CARLA_UBB
};

async function loginAs(page: Page, config: typeof MARIA_CONFIG) {
  // Inyectar sesión mockeada sin Google OAuth
  await createMockSession(page, config);
  // Navegar a la app; sesión ya existe
  await page.goto("/");
}

test.describe("T-QA UI matriz por rol", () => {
  test("María UnACh: ve frambuesa, estructura y convierte a desafío (S-003/S-005/S-006/S-007)", async ({
    page,
  }) => {
    await loginAs(page, MARIA_CONFIG);
    // Contexto ya activo (mockeado con membershipId)
    await expect(page.getByText("Gestor institucional")).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_FRAMBUESA }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_MIEL })).toHaveCount(0);
    await expect(page.getByText("Compartible con ST")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Registrar necesidad" })).toHaveCount(0);

    // S-003 (contexto) + S-005 (need visible)
    await page.getByRole("link", { name: TITLE_FRAMBUESA }).first().click();
    await expect(page.getByRole("heading", { name: TITLE_FRAMBUESA })).toBeVisible();

    // S-006 (IA estructuración)
    await expect(page.getByRole("button", { name: "Ayúdame a estructurar" })).toBeVisible();
    await page.getByRole("button", { name: "Ayúdame a estructurar" }).click();
    await expect(page.getByText("Síntesis del problema")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Aplicar" }).first().click();
    await expect(page.getByRole("status").filter({ hasText: "Sugerencia aplicada" })).toBeVisible();

    // S-007 (conversión a desafío)
    // El botón "Convertir a desafío" debe estar visible tras aplicar IA
    await expect(page.getByRole("button", { name: /convertir|crear desafío/i })).toBeVisible(
      { timeout: 5_000 }
    );
    await page.getByRole("button", { name: /convertir|crear desafío/i }).click();

    // Modal de confirmación
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: /confirmar|aceptar|sí/i }).click();

    // Verifica conversión: la need pasa a status=converted
    await expect(
      page.getByText(/convertido a desafío|desafío creado|challenge created/i)
    ).toBeVisible({ timeout: 10_000 });

    // Navega a /challenges para verificar el desafío fue creado
    await page.goto("/challenges");
    await expect(page.getByRole("link", { name: TITLE_FRAMBUESA }).first()).toBeVisible();
  });

  test("Rodrigo: Agrícola Las Vegas — registra necesidad; guardar no publica", async ({ page }) => {
    await loginAs(page, RODRIGO_CONFIG);
    // Contexto ya activo
    await expect(page.getByText("Representante empresarial")).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_MIEL }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: TITLE_FRAMBUESA })).toHaveCount(0);

    await page.getByRole("link", { name: "Registrar necesidad" }).click();
    await expect(page).toHaveURL(/\/needs\/new/);
    await expect(page.getByText(/Guardar no publica/)).toBeVisible();

    const stamp = `Arándano Bulnes ${Date.now()}`;
    await page.getByLabel("Título").fill(stamp);
    await page.getByLabel("Descripción").fill("Falta cadena de frío en origen en Ñuble.");
    await page.getByLabel("Territorio (opcional)").fill("Bulnes");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await page.waitForURL(/\/needs\/[0-9a-f-]{36}/i, { timeout: 20_000 });
    await expect(page.getByText(/Guardar no publica/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Ayúdame a estructurar" })).toHaveCount(0);

    await page.goto("/");
    await expect(page.getByRole("link", { name: stamp }).first()).toBeVisible();
  });

  test("Carla UBB: lista vacía; no origina el ingreso", async ({ page }) => {
    await loginAs(page, CARLA_CONFIG);
    // Contexto ya activo
    await expect(page.getByText("No hay necesidades aún")).toBeVisible();
    await expect(page.getByRole("link", { name: "Registrar primera necesidad" })).toHaveCount(0);

    const res = await page.goto("/needs/new");
    expect(res?.status()).not.toBe(404);
    await expect(page.getByRole("heading", { name: "Registrar necesidad" })).toBeVisible();
    await expect(page.getByText(/Las necesidades territoriales las registra/)).toBeVisible();
    await expect(page.getByLabel("Título")).toHaveCount(0);
  });
});
