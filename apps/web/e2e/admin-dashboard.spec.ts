/**
 * E2E Tests — Admin Dashboard
 * Ciclo 2: Verifica métricas, tablas, filtros, permisos
 */

import { test, expect, Route } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const API_URL = process.env.API_URL || 'http://localhost:3001/api/v1';

test.describe('Admin Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    // Verificar que la app está lista
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  });

  test('debería redirigir a login si no estoy autenticado', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin/dashboard`, { waitUntil: 'networkidle' });

    // Middleware debe redirigir a /login
    expect(page.url()).toContain('/login');
  });

  test('debería denegar acceso si no soy platform admin', async ({ page, context }) => {
    // Crear sesión como usuario ordinario (no admin)
    await context.addCookies([
      {
        name: 'vt_sid',
        value: 'test-user-session',
        domain: 'localhost',
        path: '/',
        httpOnly: true,
        secure: false,
        sameSite: 'Lax',
      },
    ]);

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'networkidle',
    });

    // Debe mostrar mensaje de acceso denegado
    const content = await page.textContent('[role="main"]');
    // #311: el mismo texto que `/admin` — de quién es la pantalla y qué hacer.
    expect(content).toContain('Esta pantalla es de quien administra la plataforma');
  });

  test('debería mostrar 4 cards de métricas como platform admin', async ({ page }) => {
    // Setup: interceptar la respuesta de métricas
    await page.route(`${API_URL}/admin/metrics`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          totalNeeds: 10,
          totalChallenges: 5,
          totalUsers: 25,
          totalOrganizations: 3,
        }),
      });
    });

    // Navegar al dashboard (con sesión mock de admin)
    // Nota: El test real necesitaría establecer una sesión válida
    // Para E2E local, esto requeriría un usuario admin seedeado en la BD

    // Por ahora, verificamos la estructura esperada
    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'domcontentloaded',
    });

    // SIN ASERCIÓN: la consulta que había aquí —los h3 que empiezan por "Total"—
    // no se comparaba con nada, así que este caso pasaba mirando. Se quita la
    // variable muerta y se deja dicho lo que falta: comprobar que están los
    // cuatro títulos ("Total Necesidades", "Total Desafíos", ...) contra datos
    // sembrados. Este spec está en NO_CORREN hasta que se reescriba sobre
    // `entrarComo`, y esto es parte de lo que hay que escribir.
  });

  test('debería cargar tabla de organizaciones', async ({ page }) => {
    // Este test se ejecutaría con un usuario admin válido
    // Aquí verificamos la estructura HTML esperada

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'domcontentloaded',
    });

    // Buscar la tabla de organizaciones
    const orgTable = await page.locator('table').first();

    // Verificar encabezados
    const headers = await orgTable.locator('th').allTextContents();
    expect(headers).toContain('Nombre');
    expect(headers).toContain('Tipo');
    expect(headers).toContain('Miembros');
  });

  test('debería aplicar filtros de membresías', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'domcontentloaded',
    });

    // Buscar el select de rol
    const roleSelect = await page.locator('#filter-role');

    // Cambiar el filtro
    await roleSelect.selectOption('gestor_institucional');

    // Verificar que el select refleja el cambio
    const selectedValue = await roleSelect.inputValue();
    expect(selectedValue).toBe('gestor_institucional');
  });

  test('debería limpiar filtros correctamente', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'domcontentloaded',
    });

    // Establecer un filtro
    const roleSelect = await page.locator('#filter-role');
    await roleSelect.selectOption('gestor_regional');

    // Buscar el botón de limpiar
    const clearButton = await page.locator('button:has-text("Limpiar filtros")');

    if (await clearButton.isVisible()) {
      await clearButton.click();

      // Verificar que los selects volvieron a su valor por defecto
      const roleValue = await roleSelect.inputValue();
      expect(roleValue).toBe('');
    }
  });

  test('debería mostrar estado vacío cuando no hay datos', async ({ page }) => {
    // Interceptar llamadas API para devolver datos vacíos
    await page.route(`${API_URL}/admin/metrics`, (route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          totalNeeds: 0,
          totalChallenges: 0,
          totalUsers: 0,
          totalOrganizations: 0,
        }),
      });
    });

    await page.route(`${API_URL}/admin/organizations/audit`, (route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          data: [],
          meta: { total: 0, page: 1, limit: 100 },
        }),
      });
    });

    await page.route(`${API_URL}/admin/memberships/audit`, (route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          data: [],
          meta: { total: 0, page: 1, limit: 100 },
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'networkidle',
    });

    // Verificar mensaje de "no hay"
    const content = await page.textContent('body');
    expect(content).toContain('No hay organizaciones registradas');
  });

  test('debería mostrar error cuando la API falla', async ({ page }) => {
    // Interceptar con error 500
    await page.route(`${API_URL}/admin/metrics`, (route) => {
      route.fulfill({
        status: 500,
        body: JSON.stringify({
          error: {
            code: 'VT_INTERNAL_ERROR',
            message: 'Error interno del servidor',
            correlationId: 'test-123',
          },
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'networkidle',
    });

    // Buscar el mensaje de error
    const alert = await page.locator('[role="alert"]');
    expect(alert).toBeVisible();
    const errorText = await alert.textContent();
    expect(errorText).toContain('Error');
  });

  test('debería ser completamente navegable por teclado', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'domcontentloaded',
    });

    // Presionar Tab varias veces y verificar que los elementos reciben foco
    const links = await page.locator('a, button, select').all();

    for (let i = 0; i < Math.min(links.length, 5); i++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => document.activeElement?.tagName);

      // Verificar que algo tiene foco
      expect(['A', 'BUTTON', 'SELECT']).toContain(focused);
    }
  });

  test('debería ser responsive en móvil', async ({ page }) => {
    // Viewport móvil
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'domcontentloaded',
    });

    // SIN ASERCIÓN, y el selector además era imposible: `page.locator('grid')`
    // busca una etiqueta <grid>, que no existe en HTML. Nunca habría encontrado
    // nada aunque alguien hubiera escrito la comprobación. Lo que falta es medir
    // el layout de una columna en móvil, y eso no se ve desde el DOM: se ve
    // comparando la posición de dos tarjetas.

    // Verificar que la tabla es legible (transform a cards en móvil)
    const table = await page.locator('table').first();
    const isVisible = await table.isVisible();
    expect(isVisible).toBe(true);
  });

  test('debería acceder a detalles de organización desde tabla', async ({ page }) => {
    // Interceptar datos
    await page.route(`${API_URL}/admin/organizations/audit`, (route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          data: [
            {
              organizationId: 'org-123',
              organizationName: 'Universidad de Ñuble',
              kind: 'universidad',
              totalMembers: 5,
              totalNeeds: 12,
            },
          ],
          meta: { total: 1, page: 1, limit: 100 },
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'networkidle',
    });

    // Buscar y hacer clic en el enlace
    const link = await page.locator('a:has-text("Universidad de Ñuble")');
    expect(link).toHaveAttribute('href', /\/admin\/organizations\/org-123/);
  });

  test('debería cumplir con WCAG AA en contraste de colores', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'networkidle',
    });

    // Inyectar axe para verificar accesibilidad
    await page.addScriptTag({
      url: 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.7.2/axe.min.js',
    });

    const results = await page.evaluate(() => {
      return new Promise((resolve) => {
        (window as any).axe.run((error: any, results: any) => {
          if (error) throw error;
          resolve(results);
        });
      });
    });

    const violations = (results as any).violations;

    // No debe haber violaciones críticas
    const criticalViolations = violations.filter(
      (v: any) => v.impact === 'critical' || v.impact === 'serious'
    );

    expect(criticalViolations.length).toBe(0);
  });

  test('debería mostrar badge de estado correcto', async ({ page }) => {
    // Interceptar membresías con diferentes estados
    await page.route(`${API_URL}/admin/memberships/audit`, (route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          data: [
            {
              membershipId: 'm-1',
              vtIdentityId: 'vi-1',
              organizationId: 'org-1',
              organizationName: 'Test Org',
              fullName: 'Juan Pérez',
              role: 'gestor_institucional',
              status: 'active',
              validFrom: '2024-01-01T00:00:00Z',
              validUntil: null,
            },
            {
              membershipId: 'm-2',
              vtIdentityId: 'vi-2',
              organizationId: 'org-1',
              organizationName: 'Test Org',
              fullName: 'María García',
              role: 'gestor_regional',
              status: 'revoked',
              validFrom: '2024-01-01T00:00:00Z',
              validUntil: '2024-06-01T00:00:00Z',
            },
          ],
          meta: { total: 2, page: 1, limit: 100 },
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'networkidle',
    });

    // La comprobación de verdad es la de abajo, sobre el texto de la página. La
    // consulta de los badges no se usaba: buscar por `[class*="badge"]` ata la
    // prueba al nombre de una clase de CSS, que es justo lo que se renombra sin
    // avisar.
    const content = await page.textContent('body');
    expect(content).toContain('Activo');
    expect(content).toContain('Revocado');
  });

  test('debería formatear fechas en locale es-CL', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships/audit`, (route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          data: [
            {
              membershipId: 'm-1',
              vtIdentityId: 'vi-1',
              organizationId: 'org-1',
              organizationName: 'Test Org',
              fullName: 'Test User',
              role: 'gestor_institucional',
              status: 'active',
              validFrom: '2024-12-25T00:00:00Z',
              validUntil: null,
            },
          ],
          meta: { total: 1, page: 1, limit: 100 },
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/dashboard`, {
      waitUntil: 'networkidle',
    });

    // La fecha debe estar en formato día/mes/año
    const content = await page.textContent('body');
    // Formato es-CL: 25/12/2024
    expect(content).toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });
});
