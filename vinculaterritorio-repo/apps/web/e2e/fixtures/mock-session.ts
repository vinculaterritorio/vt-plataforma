/**
 * E2E session fixture — inyecta sesión de prueba real en la BD.
 * Uso: await createMockSession(page, config)
 *
 * Flujo:
 * 1. POST /api/v1/test/session → crea sesión real en la BD, retorna vt_sid
 * 2. Inyecta vt_sid en cookies de la página
 * 3. Los endpoints reales (/session, /contexts, etc.) funcionan normalmente
 *
 * No mockea HTTP; usa sesiones reales (dev mode).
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
 * Inyecta sesión de prueba real (mediante endpoint POST /api/v1/test/session).
 * La sesión es válida en la BD: el middleware la reconoce normalmente.
 */
export async function createMockSession(page: Page, config: MockSessionConfig) {
  const API_URL = process.env.API_ORIGIN || "http://localhost:3001";

  try {
    // 1. Crear sesión real en la BD mediante endpoint de testing
    const createSessionRes = await page.request.post(`${API_URL}/api/v1/test/session`, {
      data: {
        identityId: config.userId,
        displayName: config.displayName,
        membershipId: config.membershipId,
        organizationId: config.organizationId,
        role: config.role,
      },
    });

    if (!createSessionRes.ok()) {
      throw new Error(`Failed to create test session: ${createSessionRes.status()}`);
    }

    const sessionData = await createSessionRes.json();
    const vt_sid = sessionData.vt_sid;

    if (!vt_sid) {
      throw new Error("No vt_sid returned from test session endpoint");
    }

    // 2. Inyectar cookie vt_sid en el contexto de página
    await page.context().addCookies([
      {
        name: "vt_sid",
        value: vt_sid,
        domain: "localhost",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
        expires: Date.now() / 1000 + 3600 * 8, // 8 horas
      },
    ]);

    // 3. Los endpoints reales (/api/v1/session, /api/v1/contexts, etc.)
    //    funcionan normalmente: el middleware reconoce la sesión en la BD.
  } catch (error) {
    console.error("createMockSession error:", error);
    throw error;
  }
}
