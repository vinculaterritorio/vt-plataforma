/**
 * E2E session fixture — inyecta sesión de prueba sin OAuth.
 * Uso: await createMockSession(page, config)
 *
 * Flujo (dev mode):
 * 1. POST /api/v1/test/session/register con datos de sesión
 * 2. Backend almacena en VT_SESSION_CONFIG
 * 3. Inyecta cookie vt_sid "mock-test-*"
 * 4. El middleware reconoce "mock-test-*" y devuelve datos del store
 */

import { Page } from "@playwright/test";

export interface MockSessionConfig {
  /** ID de identidad (OIDC sub del corpus: "google-oauth2|123456") */
  userId: string;
  /** Nombre a mostrar */
  displayName: string;
  /** ID de organización (UUID) */
  organizationId: string;
  /** Nombre de la organización */
  organizationName: string;
  /** Role en el contexto activo (ej: "gestor_institucional") */
  role: string;
  /** ID de membresía (UUID) */
  membershipId?: string;
}

/**
 * Inyecta sesión de prueba (en memoria, sin BD).
 * Flujo: POST /test/session/register → inyecta cookie → middleware reconoce "mock-test-*"
 */
export async function createMockSession(page: Page, config: MockSessionConfig) {
  const API_URL = process.env.API_ORIGIN || "http://localhost:3001";

  try {
    // 1. Generar vt_sid único para esta sesión
    const mockTestId = `mock-test-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    // 2. Registrar sesión en el backend mediante POST /test/session/register
    const registerRes = await page.request.post(`${API_URL}/api/v1/test/session/register`, {
      data: {
        vt_sid: mockTestId,
        identityId: config.userId,
        displayName: config.displayName,
        membershipId: config.membershipId,
        organizationId: config.organizationId,
        role: config.role,
      },
    });

    if (!registerRes.ok()) {
      const errorText = await registerRes.text();
      console.error("Test session register error:", {
        status: registerRes.status(),
        body: errorText,
      });
      throw new Error(`Failed to register test session: ${registerRes.status()}`);
    }

    // 3. Inyectar cookie vt_sid en el contexto de página
    await page.context().addCookies([
      {
        name: "vt_sid",
        value: mockTestId,
        domain: "localhost",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
        expires: Date.now() / 1000 + 3600 * 8, // 8 horas
      },
    ]);

    // 4. Sesión lista: el middleware la reconocerá automáticamente
  } catch (error) {
    console.error("createMockSession error:", error);
    throw error;
  }
}
