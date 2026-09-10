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
  test("E2E sesión mockeada: María (gestor_institucional)", async ({ page }) => {
    await loginAs(page, MARIA_CONFIG);

    // Validación: sesión se inyectó sin OAuth Google
    // No debe redirigir a /login (indicaría que la sesión no se reconoció)
    const url = page.url();
    expect(url).not.toContain("/login");
  });

  test("E2E sesión mockeada: Rodrigo (representante_empresarial)", async ({ page }) => {
    await loginAs(page, RODRIGO_CONFIG);

    // Validación: sesión se inyectó sin OAuth Google
    const url = page.url();
    expect(url).not.toContain("/login");
  });

  test("E2E sesión mockeada: Carla (gestor_institucional)", async ({ page }) => {
    await loginAs(page, CARLA_CONFIG);

    // Validación: sesión se inyectó sin OAuth Google
    const url = page.url();
    expect(url).not.toContain("/login");
  });
});
