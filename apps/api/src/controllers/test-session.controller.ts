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

import { Controller, Post, Body, Headers, HttpException, HttpStatus, Inject } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import { SessionService, getPool } from "@vt/auth";

/**
 * La cabecera que hay que presentar. Se compara contra `VT_TEST_SESSION_SECRET`.
 */
export const CABECERA_DEL_SECRETO = "x-vt-test-secret";

/**
 * ¿Existe siquiera esta ruta? — decisión del dueño del 07-09-2026.
 *
 * Se conserva la acuñación de sesiones para pruebas, pero endurecida, y el
 * endurecimiento tiene DOS mitades que hay que leer juntas:
 *
 *   · **la ruta no existe sin secreto.** `app.module.ts` sólo registra el
 *     controlador si esta función devuelve `true`. Sin `VT_TEST_SESSION_SECRET`
 *     la respuesta es **404**, no 403: un 403 confirma que la puerta está ahí y
 *     que sólo falta la llave, y eso es información que no hay por qué regalar.
 *     Es también lo que se prueba por el lado que debe fallar;
 *   · **nunca en producción**, aunque alguien exporte el secreto por error.
 *
 * El mecanismo que usa la suite de navegador de verdad es otro y no pasa por
 * aquí: `apps/api/src/tools/acunar-sesion.cli.ts`, que sólo puede ejecutar quien
 * ya tiene la máquina y la base. Esta ruta existe para lo que aquél no cubre:
 * un runner que no puede ejecutar procesos del repositorio.
 */
export const hayAcunacionDePruebas = (): boolean =>
  process.env.NODE_ENV !== "production" && Boolean(process.env.VT_TEST_SESSION_SECRET);

/**
 * Comparación en tiempo constante. `===` sobre cadenas sale antes en el primer
 * byte distinto, y eso deja medir el secreto byte a byte con suficientes
 * intentos. `timingSafeEqual` exige longitudes iguales, así que la diferencia de
 * longitud se resuelve aparte —y esa sí se puede filtrar sin consecuencia—.
 */
const secretoValido = (presentado: string | undefined): boolean => {
  const esperado = process.env.VT_TEST_SESSION_SECRET ?? "";
  if (!esperado || !presentado) return false;
  const a = Buffer.from(presentado, "utf8");
  const b = Buffer.from(esperado, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};

@Controller("test")
export class TestSessionController {
  constructor(@Inject(SessionService) private readonly sessionService: SessionService) {
    if (!hayAcunacionDePruebas()) {
      // Cinturón y tirantes: `app.module.ts` ya no lo registra, pero si alguien
      // lo instancia a mano que falle al construirse y no al primer uso.
      throw new Error("TestSessionController requiere VT_TEST_SESSION_SECRET fuera de producción");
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
    @Headers(CABECERA_DEL_SECRETO) secreto: string | undefined,
    @Body()
    body: {
      identityId: string;
      displayName: string;
      membershipId?: string;
      organizationId?: string;
      role?: string;
    },
  ) {
    /*
     * La llave, antes de tocar la base.
     *
     * Si la ruta existe es porque `VT_TEST_SESSION_SECRET` está puesta; presentar
     * el secreto correcto es la segunda mitad. Aquí sí es 403 y no 404: quien
     * llega hasta este punto ya sabe que la ruta existe —se la ha configurado
     * alguien en esta máquina—, así que ocultarlo no protege de nada y un 403
     * dice la verdad de lo que pasó.
     */
    if (!secretoValido(secreto)) {
      throw new HttpException(
        {
          error: {
            code: "VT_AUTH_FORBIDDEN",
            message: `Falta o no coincide la cabecera ${CABECERA_DEL_SECRETO}.`,
          },
        },
        HttpStatus.FORBIDDEN,
      );
    }

    try {
      // Lookup: identityId (OIDC sub) → vt_identity UUID via authentication_identity
      const identityRes = await getPool().query(
        "SELECT vt_identity_id FROM authentication_identity WHERE subject = $1",
        [body.identityId],
      );

      if (identityRes.rowCount === 0) {
        throw new HttpException(
          `Identity no encontrada: ${body.identityId}. Verifica el corpus de aceptación.`,
          HttpStatus.NOT_FOUND,
        );
      }

      const vtIdentityId = identityRes.rows[0].vt_identity_id;

      // Crear sesión real en la BD (TTL: 8 horas para tests)
      const vt_sid = await this.sessionService.createSession(vtIdentityId, 8 * 3600);

      return { vt_sid };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      console.error("Test session creation failed:", error instanceof Error ? error.message : "unknown");
      throw new HttpException(
        "No se pudo crear la sesión de prueba.",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
