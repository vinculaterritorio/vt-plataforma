/**
 * TestSessionController — E2E testing only (development mode).
 * Genera sesiones de prueba reales en la BD para uso en Playwright.
 * Disabled en producción (NODE_ENV !== 'development').
 *
 * Requisito: crear sesiones sin OAuth para E2E tests que corren en CI
 * (sin credenciales de Google). Las sesiones generadas aquí son reales
 * en la BD: el middleware las valida normalmente.
 *
 * Usa identityIds del corpus de aceptación (mock-corpus.ts).
 */

import { Controller, Post, Body, HttpException, HttpStatus, Inject } from "@nestjs/common";
import { SessionService } from "@vt/auth";

@Controller("test")
export class TestSessionController {
  constructor(@Inject(SessionService) private readonly sessionService: SessionService) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("TestSessionController disabled in production");
    }
  }

  /**
   * POST /api/v1/test/session
   * Crea una sesión real en la BD (válida para middleware).
   *
   * Body:
   * {
   *   identityId: string (e.g., "google-oauth2|123456" del corpus),
   *   displayName: string,
   *   membershipId?: string,
   *   organizationId?: string,
   *   role?: string
   * }
   *
   * Response: { vt_sid: string }
   *
   * La sesión es válida para 8 horas y será hallada normalmente por
   * el middleware RequestContextMiddleware.
   */
  @Post("session")
  async createTestSession(
    @Body()
    body: {
      identityId: string;
      displayName: string;
      membershipId?: string;
      organizationId?: string;
      role?: string;
    },
  ) {
    try {
      // Crear sesión real en la BD (TTL: 8 horas para tests)
      // identityId debe ser un sub válido de la tabla vt_identity
      const vt_sid = await this.sessionService.createSession(body.identityId, 8 * 3600);

      return { vt_sid };
    } catch (error) {
      console.error("Test session creation failed:", error instanceof Error ? error.message : "unknown");
      throw new HttpException(
        "No se pudo crear la sesión de prueba. Verifica que identityId sea válido.",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
