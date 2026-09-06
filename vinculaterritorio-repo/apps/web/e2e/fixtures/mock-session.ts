/**
 * E2E session fixture — inyecta sesión de prueba sin OAuth.
 * Uso: await createMockSession(page, config)
 *
 * Flujo (dev mode):
 * 1. Generar vt_sid "mock-test-*"
 * 2. Hacer una petición con headers especiales que el middleware lee
 * 3. El middleware almacena en VT_SESSION_CONFIG
 * 4. Inyectar cookie vt_sid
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
 * El middleware detecta "mock-test-*" y devuelve datos si están registrados.
 */
export async function createMockSession(page: Page, config: MockSessionConfig) {
  const API_URL = process.env.API_ORIGIN || "http://localhost:3001";

  try {
    // 1. Generar vt_sid único para esta sesión
    const mockTestId = `mock-test-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    // 2. Inyectar cookie vt_sid en el contexto de página PRIMERO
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

    // 3. Hacer una petición especial con headers X-VT-Test-* que el middleware lee
    //    El middleware inyecta los datos en VT_SESSION_CONFIG
    try {
      await page.request.get(`${API_URL}/api/v1/auth/providers`, {
        headers: {
          "X-VT-Test-Sid": mockTestId,
          "X-VT-Test-Identity": config.userId,
          "X-VT-Test-DisplayName": config.displayName,
          "X-VT-Test-Membership": config.membershipId || "",
          "X-VT-Test-Organization": config.organizationId,
          "X-VT-Test-Role": config.role,
        },
      });
    } catch (e) {
      // Ignorar errores de la petición de setup
    }

    // 4. Sesión lista: el middleware la reconocerá en requests posteriores
  } catch (error) {
    console.error("createMockSession error:", error);
    throw error;
  }
}
