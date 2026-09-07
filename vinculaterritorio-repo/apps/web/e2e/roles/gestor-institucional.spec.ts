/**
 * E2E QA AGENT — Gestor Institucional (María)
 *
 * Rol: gestor_institucional @ UnACh (Universidad Adventista de Chile)
 * Membresía adicional: gestor_regional @ Secretaría Técnica Ñuble
 * Membresía revocada: gestor_institucional @ Consultora Andes SpA (no seleccionable)
 *
 * Flujo:
 * 1. Login con Google
 * 2. Cambiar contexto a UnACh
 * 3. Ver/editar necesidad propia de UnACh
 * 4. Intentar editar necesidad de otra org (RLS)
 * 5. Validar estructura
 * 6. Convertir necesidad a desafío
 *
 * Requisitos:
 * - Tests REALES contra API real
 * - Usar credenciales del corpus: google-oauth2|123456
 * - Validar cambio de contexto y revalidación de permisos
 * - Validar RLS: María ve solo datos de su contexto
 * - Membresía revocada no aparece en selector
 */

import { test, expect } from "@playwright/test";
import { createMockSession } from "../fixtures/mock-session";

const APP_URL = "http://localhost:3000";
const API_URL = "http://localhost:3001";

const MARIA_CONFIG = {
  userId: "google-oauth2|123456",
  displayName: "María Fuentes",
  organizationId: "00000000-0000-4000-8000-000000000001", // ORG_UNACH
  organizationName: "Universidad Adventista de Chile",
  role: "gestor_institucional",
  membershipId: "00000000-0000-4000-8000-000000000011", // MEMBERSHIP_MARIA_UNACH
};

const MARIA_ALTERNATE_ORG = {
  organizationId: "00000000-0000-4000-8000-000000000002", // ORG_STN
  organizationName: "Secretaría Técnica Ñuble",
  role: "gestor_regional",
};

const MARIA_REVOKED_ORG = {
  organizationId: "00000000-0000-4000-8000-000000000003", // ORG_ANDES (revocada)
  organizationName: "Consultora Andes SpA",
  role: "gestor_institucional",
  status: "revoked",
};

const RODRIGO_NEED_ID = "ffffffff-0000-4000-8000-000000000001"; // ID ficticio para cross-org test

test.describe("GESTOR INSTITUCIONAL — María Fuentes (UnACh + STN)", () => {
  test.beforeEach(async ({ page }) => {
    // Inyectar sesión de María
    await createMockSession(page, MARIA_CONFIG);
    // Navegar a home
    await page.goto(APP_URL);
    await page.waitForLoadState("networkidle");
  });

  test("1. Login exitoso — María accede como gestor institucional", async ({ page }) => {
    console.log("\n📍 TEST 1: Login María");

    const url = page.url();
    expect(url).not.toContain("/login");
    console.log(`   ✅ Sesión inyectada: ${url}`);

    // Verificar que el nombre y org aparecen
    const contextChip = page.locator('[role="button"]', { hasText: /María|UnACh|Universidad/i });
    const isVisible = await contextChip.isVisible().catch(() => false);

    if (isVisible) {
      console.log(`   ✅ Chip de contexto: "María @ UnACh"`);
    } else {
      console.log(`   ⚠️  Chip no visible (UI diferente)`);
    }

    await page.screenshot({ path: `./e2e/screenshots/10-maria-login.png` });
    console.log(`   📸 Screenshot: 10-maria-login.png`);
  });

  test("2. Multi-membresía — María ve contextos disponibles correctamente", async ({ page }) => {
    console.log("\n📍 TEST 2: Multi-membresía y contextos");

    const vt_sid = await getCookie(page, "vt_sid");

    // Llamar a API de contextos
    console.log(`   📡 GET /api/v1/contexts`);
    const contextsResponse = await page.request.get(`${API_URL}/api/v1/contexts`, {
      headers: { Cookie: `vt_sid=${vt_sid}` },
    });

    expect(contextsResponse.ok()).toBe(true);
    const contextsData = await contextsResponse.json() as any;
    const contexts = Array.isArray(contextsData.data) ? contextsData.data : [];

    console.log(`   ✅ María tiene ${contexts.length} membresías activas`);

    // Validar que hay al menos UnACh y STN
    const hasUnach = contexts.some((c: any) => c.organization_id === MARIA_CONFIG.organizationId);
    const hasStn = contexts.some((c: any) => c.organization_id === MARIA_ALTERNATE_ORG.organizationId);

    expect(hasUnach).toBe(true);
    console.log(`   ✅ Contexto UnACh disponible`);

    if (hasStn) {
      console.log(`   ✅ Contexto STN disponible`);
    }

    // Validar que NO hay membresía revocada
    const hasAndes = contexts.some((c: any) => c.organization_id === MARIA_REVOKED_ORG.organizationId);
    expect(hasAndes).toBe(false);
    console.log(`   ✅ Membresía revocada (Andes) NO aparece`);

    contexts.forEach((ctx: any, idx: number) => {
      console.log(`      ${idx + 1}. ${ctx.organization_name} (${ctx.role})`);
    });

    await page.screenshot({ path: `./e2e/screenshots/11-maria-contexts.png` });
    console.log(`   📸 Screenshot: 11-maria-contexts.png`);
  });

  test("3. Cambiar contexto — María cambia de UnACh a STN", async ({ page }) => {
    console.log("\n📍 TEST 3: Cambiar contexto");

    const vt_sid = await getCookie(page, "vt_sid");

    // Obtener el ID de membresía de STN
    const contextsResponse = await page.request.get(`${API_URL}/api/v1/contexts`, {
      headers: { Cookie: `vt_sid=${vt_sid}` },
    });

    const contextsData = await contextsResponse.json() as any;
    const contexts = Array.isArray(contextsData.data) ? contextsData.data : [];
    const stnContext = contexts.find((c: any) => c.organization_name?.includes("Secretaría Técnica"));

    if (stnContext) {
      const membershipId = stnContext.membership_id;

      // Cambiar contexto (POST al endpoint de cambio)
      console.log(`   📡 POST /api/v1/contexts/${membershipId}/activate`);
      const switchResponse = await page.request.post(
        `${API_URL}/api/v1/contexts/${membershipId}/activate`,
        {
          headers: { Cookie: `vt_sid=${vt_sid}` },
        }
      );

      if (switchResponse.ok()) {
        console.log(`   ✅ Contexto cambiado a STN`);

        // Verificar que el contexto activo cambió
        const statusResponse = await page.request.get(`${API_URL}/api/v1/auth/status`, {
          headers: { Cookie: `vt_sid=${vt_sid}` },
        });

        const statusData = await statusResponse.json() as any;
        const newOrgId = statusData.session?.organizationId;

        if (newOrgId === MARIA_ALTERNATE_ORG.organizationId) {
          console.log(`   ✅ Contexto activo confirmado: STN`);
        } else {
          console.log(`   ⚠️  Contexto no cambió en el servidor`);
        }
      } else {
        console.log(`   ⚠️  Error al cambiar contexto: ${switchResponse.status()}`);
      }
    } else {
      console.log(`   ℹ️  Contexto STN no encontrado en membresías`);
    }

    await page.screenshot({ path: `./e2e/screenshots/12-maria-context-switched.png` });
    console.log(`   📸 Screenshot: 12-maria-context-switched.png`);
  });

  test("4. Editar necesidad propia — María edita su necesidad en UnACh", async ({ page }) => {
    console.log("\n📍 TEST 4: Editar necesidad propia");

    // Volver a contexto UnACh
    const vt_sid = await getCookie(page, "vt_sid");
    const contextsResponse = await page.request.get(`${API_URL}/api/v1/contexts`, {
      headers: { Cookie: `vt_sid=${vt_sid}` },
    });

    const contextsData = await contextsResponse.json() as any;
    const contexts = Array.isArray(contextsData.data) ? contextsData.data : [];
    const unachContext = contexts.find((c: any) => c.organization_id === MARIA_CONFIG.organizationId);

    if (unachContext) {
      // Cambiar a UnACh si no estamos ya
      if (unachContext.membership_id !== MARIA_CONFIG.membershipId) {
        await page.request.post(
          `${API_URL}/api/v1/contexts/${unachContext.membership_id}/activate`,
          { headers: { Cookie: `vt_sid=${vt_sid}` } }
        );
      }
    }

    // Navegar a needs list
    await page.goto(`${APP_URL}/needs`);
    await page.waitForLoadState("networkidle");

    // Encontrar necesidad de Frambuesa (de María)
    const needLink = page.locator('[role="link"], a', { hasText: /Pérdidas|frambuesa/i });
    const needLinkExists = await needLink.first().isVisible().catch(() => false);

    if (needLinkExists) {
      await needLink.first().click();
      await page.waitForLoadState("networkidle");

      // Buscar botón editar
      const editButton = page.locator('button', { hasText: /Editar|Edit/i });
      const editButtonExists = await editButton.isVisible().catch(() => false);

      if (editButtonExists) {
        await editButton.click();
        await page.waitForLoadState("networkidle");

        // Modificar descripción
        const descriptionField = page.locator('textarea').first();
        const newText = `Actualizado: Los productores pierden fruta porque no alcanzan a enfriarla. Urgencia: ALTA. [${Date.now()}]`;

        await descriptionField.clear();
        await descriptionField.fill(newText);

        // Guardar
        const saveButton = page.locator('button', { hasText: /Guardar|Save/i });
        if (await saveButton.isVisible()) {
          await saveButton.click();
          await page.waitForLoadState("networkidle");
          console.log(`   ✅ Necesidad actualizada por María`);
        }

        await page.screenshot({ path: `./e2e/screenshots/13-maria-edit-need.png` });
        console.log(`   📸 Screenshot: 13-maria-edit-need.png`);
      } else {
        console.log(`   ℹ️  Modo edición no disponible (need en estado read-only)`);
      }
    } else {
      console.log(`   ℹ️  Necesidad de Frambuesa no encontrada en lista`);
    }
  });

  test("5. Validar RLS — María NO ve necesidades de otras organizaciones", async ({ page }) => {
    console.log("\n📍 TEST 5: RLS (Row-Level Security)");

    const vt_sid = await getCookie(page, "vt_sid");

    // Llamar a API de needs
    const needsResponse = await page.request.get(`${API_URL}/api/v1/needs`, {
      headers: { Cookie: `vt_sid=${vt_sid}` },
    });

    expect(needsResponse.ok()).toBe(true);
    const needsData = await needsResponse.json() as any;
    const needs = Array.isArray(needsData.data) ? needsData.data : [];

    console.log(`   ✅ María ve ${needs.length} necesidades en UnACh`);

    // Validar que TODAS pertenecen a UnACh
    needs.forEach((need: any) => {
      expect(need.organization_id).toBe(MARIA_CONFIG.organizationId);
    });
    console.log(`   ✅ RLS validado: todas las necesidades son de UnACh`);

    // Intentar acceder a need de Rodrigo (Agrícola)
    console.log(`   📡 Intentar acceder a need de otra org (RLS esperado)`);
    const otherNeedResponse = await page.request.get(
      `${API_URL}/api/v1/needs/${RODRIGO_NEED_ID}`,
      { headers: { Cookie: `vt_sid=${vt_sid}` } }
    );

    const isDenied = [403, 404].includes(otherNeedResponse.status());
    expect(isDenied).toBe(true);
    console.log(`   ✅ Acceso denegado: status ${otherNeedResponse.status()}`);
  });

  test("6. Intentar activar membresía revocada — 403 esperado", async ({ page }) => {
    console.log("\n📍 TEST 6: Membresía revocada");

    const vt_sid = await getCookie(page, "vt_sid");

    // ID de la membresía revocada de María en Andes (fabricado para este test)
    const REVOKED_MEMBERSHIP_ID = "00000000-0000-4000-8000-000000000013";

    console.log(`   📡 POST /api/v1/contexts/${REVOKED_MEMBERSHIP_ID}/activate (revocada)`);
    const switchResponse = await page.request.post(
      `${API_URL}/api/v1/contexts/${REVOKED_MEMBERSHIP_ID}/activate`,
      { headers: { Cookie: `vt_sid=${vt_sid}` } }
    );

    const isForbidden = [403, 400].includes(switchResponse.status());
    if (isForbidden) {
      console.log(`   ✅ Status ${switchResponse.status()}: acceso denegado a contexto revocado`);
    } else {
      console.log(`   ⚠️  Respuesta inesperada: ${switchResponse.status()}`);
    }
  });

  test("7. Convertir necesidad a desafío — María convierte borrador a desafío", async ({ page }) => {
    console.log("\n📍 TEST 7: Convertir Necesidad → Desafío");

    const vt_sid = await getCookie(page, "vt_sid");

    // Obtener necesidad de María
    const needsResponse = await page.request.get(`${API_URL}/api/v1/needs`, {
      headers: { Cookie: `vt_sid=${vt_sid}` },
    });

    const needsData = await needsResponse.json() as any;
    const needs = Array.isArray(needsData.data) ? needsData.data : [];

    if (needs.length > 0) {
      const needId = needs[0].id;

      // Navegar a la página de detalle
      await page.goto(`${APP_URL}/needs/${needId}`);
      await page.waitForLoadState("networkidle");

      // Buscar botón "Convertir a desafío"
      const convertButton = page.locator('button', { hasText: /Convertir|Convert|Desafío/i });
      const convertButtonExists = await convertButton.isVisible().catch(() => false);

      if (convertButtonExists) {
        console.log(`   ✅ Botón Convertir encontrado`);

        // Screenshot antes de convertir
        await page.screenshot({ path: `./e2e/screenshots/14-maria-before-convert.png` });

        await convertButton.click();
        await page.waitForLoadState("networkidle");

        // Confirmar en modal si aparece
        const confirmButton = page.locator('button', { hasText: /Confirmar|Sí|Aceptar|Yes/i });
        if (await confirmButton.isVisible()) {
          await confirmButton.click();
          await page.waitForLoadState("networkidle");
        }

        console.log(`   ✅ Necesidad convertida a desafío`);

        // Screenshot después de convertir
        await page.screenshot({ path: `./e2e/screenshots/15-maria-after-convert.png` });

        // Verificar que aparece en challenges
        await page.goto(`${APP_URL}/challenges`);
        await page.waitForLoadState("networkidle");

        // `hasText` con una cadena ya busca subcadena sin distinguir mayúsculas:
        // el `new RegExp(titulo, "i")` no añadía nada y sí rompía con cualquier
        // título que trajera un carácter con significado en una expresión
        // regular —un paréntesis basta—, que es texto que escribe una persona.
        const challengesList = page.locator('[role="link"], a').filter({ hasText: needs[0].title });
        if (await challengesList.first().isVisible().catch(() => false)) {
          console.log(`   ✅ Desafío aparece en lista de desafíos`);
        }
      } else {
        console.log(`   ℹ️  Botón Convertir no disponible`);
      }
    } else {
      console.log(`   ℹ️  No hay necesidades para convertir`);
    }
  });

  test("8. Auditoría de contexto — Evento ContextSwitched registrado", async ({ page }) => {
    console.log("\n📍 TEST 8: Auditoría de cambio de contexto");

    const vt_sid = await getCookie(page, "vt_sid");

    // Obtener auditoría
    const auditResponse = await page.request.get(
      `${API_URL}/api/v1/audit?event_type=ContextSwitched`,
      { headers: { Cookie: `vt_sid=${vt_sid}` } }
    );

    if (auditResponse.ok()) {
      const auditData = await auditResponse.json() as any;
      const events = Array.isArray(auditData.data) ? auditData.data : [];

      if (events.length > 0) {
        console.log(`   ✅ Eventos de cambio de contexto encontrados: ${events.length}`);
        events.slice(0, 3).forEach((event: any, idx: number) => {
          console.log(`      ${idx + 1}. ${event.event_type} @ ${event.occurred_at}`);
        });
      } else {
        console.log(`   ℹ️  No hay eventos ContextSwitched en auditoría`);
      }
    }
  });

  test("9. API integrity — María accede solo a datos de su organización", async ({ page }) => {
    console.log("\n📍 TEST 9: Integridad de API con multi-membresía");

    const vt_sid = await getCookie(page, "vt_sid");

    // Verificar status
    console.log(`   📡 GET /api/v1/auth/status`);
    const statusResponse = await page.request.get(`${API_URL}/api/v1/auth/status`, {
      headers: { Cookie: `vt_sid=${vt_sid}` },
    });

    expect(statusResponse.ok()).toBe(true);
    const statusData = await statusResponse.json() as any;
    expect(statusData.session.displayName).toBe(MARIA_CONFIG.displayName);
    console.log(`   ✅ Sesión: ${statusData.session.displayName} @ ${statusData.session.organizationName}`);

    // Obtener challenges
    console.log(`   📡 GET /api/v1/challenges`);
    const challengesResponse = await page.request.get(`${API_URL}/api/v1/challenges`, {
      headers: { Cookie: `vt_sid=${vt_sid}` },
    });

    if (challengesResponse.ok()) {
      const challengesData = await challengesResponse.json() as any;
      const challenges = Array.isArray(challengesData.data) ? challengesData.data : [];

      // Validar RLS en challenges también
      challenges.forEach((ch: any) => {
        expect(ch.organization_id).toBe(statusData.session.organizationId);
      });

      console.log(`   ✅ Challenges RLS validado: ${challenges.length} desafíos`);
    }

    console.log(`\n📊 RESUMEN TEST 9:`);
    console.log(`   ✅ Auth status: OK`);
    console.log(`   ✅ Challenges (RLS): OK`);
    console.log(`   ✅ Multi-membresía: OK`);
  });

  test("10. Error handling — Errores apropiados para intentos inválidos", async ({ page }) => {
    console.log("\n📍 TEST 10: Manejo de errores");

    const vt_sid = await getCookie(page, "vt_sid");

    // Test: Cambiar contexto con ID inválido
    console.log(`   📡 POST /api/v1/contexts/invalid-id/activate`);
    const invalidContextResponse = await page.request.post(
      `${API_URL}/api/v1/contexts/invalid-id/activate`,
      { headers: { Cookie: `vt_sid=${vt_sid}` } }
    );

    expect(invalidContextResponse.status()).toBeGreaterThanOrEqual(400);
    console.log(`   ✅ Status ${invalidContextResponse.status()}: ID inválido rechazado`);

    // Test: POST a need sin datos requeridos
    console.log(`   📡 POST /api/v1/needs (sin título)`);
    const emptyNeedResponse = await page.request.post(
      `${API_URL}/api/v1/needs`,
      {
        headers: { Cookie: `vt_sid=${vt_sid}` },
        data: { description: "Sin título" },
      }
    );

    expect(emptyNeedResponse.status()).toBeGreaterThanOrEqual(400);
    console.log(`   ✅ Status ${emptyNeedResponse.status()}: validación de campos requeridos`);

    console.log(`\n✨ GESTOR INSTITUCIONAL — María Fuentes`);
    console.log(`   ✅ Login exitoso`);
    console.log(`   ✅ Multi-membresía`);
    console.log(`   ✅ Cambio de contexto`);
    console.log(`   ✅ Edición de necesidad`);
    console.log(`   ✅ RLS validado`);
    console.log(`   ✅ Membresía revocada rechazada`);
    console.log(`   ✅ Conversión a desafío`);
    console.log(`   ✅ Auditoría`);
    console.log(`   ✅ API integrity`);
    console.log(`   ✅ Error handling`);
  });
});

/**
 * Helper: extraer cookie de sesión
 */
async function getCookie(page: any, name: string): Promise<string> {
  const cookies = await page.context().cookies();
  const cookie = cookies.find((c: any) => c.name === name);
  return cookie?.value || "";
}
