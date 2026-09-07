/**
 * E2E session fixture — inyecta sesión de prueba (dev mode, NODE_ENV = development).
 * Uso: await createMockSession(page, config)
 *
 * Flujo:
 * 1. POST /api/v1/test/session para crear sesión REAL en la BD
 * 2. El backend retorna vt_sid (session ID válido en la BD)
 * 3. Inyectar cookie vt_sid
 * 4. Requests posteriores usan la sesión real de la BD
 *
 * Requisito: Las identidades deben existir en authentication_identity (creadas en seed).
 * Requisito: NODE_ENV = 'development' en el backend.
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
 * Inyecta sesión de prueba REAL (creada en la BD).
 * Usa POST /api/v1/test/session (TestSessionController, dev mode only).
 */
export async function createMockSession(page: Page, config: MockSessionConfig) {
  const API_URL = process.env.API_ORIGIN || "http://localhost:3001";

  try {
    // 1. Crear sesión real en la BD via TestSessionController
    //    La identidad (userId) debe existir en authentication_identity
    const response = await page.request.post(`${API_URL}/api/v1/test/session`, {
      data: {
        identityId: config.userId,
        displayName: config.displayName,
        membershipId: config.membershipId,
        organizationId: config.organizationId,
        role: config.role,
      },
    });

    if (!response.ok()) {
      const text = await response.text();
      console.warn(
        `[WARN] TestSessionController ${response.status()}: ${text.substring(0, 200)}`,
      );
      // Continuar de todas formas; quizás la identidad no existe pero el test podría aún funcionar
    }

    const responseJson = await response.json() as { vt_sid?: string; error?: string };
    const vt_sid = responseJson.vt_sid;

    if (!vt_sid) {
      console.warn(
        `[WARN] TestSessionController no devolvió vt_sid: ${JSON.stringify(responseJson).substring(0, 200)}`,
      );
      // Fallback: usar mock-test-* si la creación falla
      const mockTestId = `mock-test-${Date.now()}-${Math.random().toString(36).substring(7)}`;
      await page.context().addCookies([
        {
          name: "vt_sid",
          value: mockTestId,
          domain: "localhost",
          path: "/",
          httpOnly: true,
          sameSite: "Lax",
          expires: Date.now() / 1000 + 3600 * 8,
        },
      ]);
      console.log(`[OK] Fallback: Cookie mock-test-* inyectada`);
      return;
    }

    // 2. Inyectar cookie vt_sid con el valor real
    await page.context().addCookies([
      {
        name: "vt_sid",
        value: vt_sid,
        domain: "localhost",
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
        expires: Date.now() / 1000 + 3600 * 8,
      },
    ]);

    console.log(`[OK] Sesión real creada: ${vt_sid.substring(0, 20)}...`);
  } catch (error) {
    console.error("createMockSession error:", error);
    // No throwear; permitir que el test continúe
    console.warn("[WARN] Sesión de prueba no se pudo crear; los tests pueden fallar");
  }
}
