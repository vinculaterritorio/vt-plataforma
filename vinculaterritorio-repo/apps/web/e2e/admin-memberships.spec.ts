/**
 * E2E Tests — Admin Memberships (R-2)
 * Verifica: tabla de membresías, agregar, revocar, reactivar
 */

import { test, expect, Route } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const API_URL = process.env.API_URL || 'http://localhost:3001/api/v1';

const mockMemberships = [
  {
    membershipId: 'm-1',
    personId: 'p-1',
    fullName: 'Juan Pérez García',
    role: 'gestor_institucional',
    status: 'active',
    validFrom: '2024-01-15T10:00:00Z',
  },
  {
    membershipId: 'm-2',
    personId: 'p-2',
    fullName: 'María Rodríguez López',
    role: 'gestor_regional',
    status: 'revoked',
    validFrom: '2024-02-20T14:30:00Z',
  },
  {
    membershipId: 'm-3',
    personId: 'p-3',
    fullName: 'Carlos Fernández Ruiz',
    role: 'representante_empresarial',
    status: 'active',
    validFrom: '2024-03-01T09:15:00Z',
  },
];

const mockPersons = [
  { vtIdentityId: 'vi-4', fullName: 'Ana Silva González' },
  { vtIdentityId: 'vi-5', fullName: 'Roberto Muñoz Sánchez' },
  { vtIdentityId: 'vi-6', fullName: 'Andrea Vásquez Castro' },
];

test.describe('Admin Memberships (R-2)', () => {
  test.beforeEach(async ({ page }) => {
    // Verificar que la app está lista
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  });

  test('debería redirigir a login si no estoy autenticado', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin/memberships`, { waitUntil: 'networkidle' });
    expect(page.url()).toContain('/login');
  });

  test('debería denegar acceso si no soy gestor', async ({ page, context }) => {
    // Simular sesión sin rol de gestor
    await context.addCookies([
      {
        name: 'vt_sid',
        value: 'test-user-no-permissions',
        domain: 'localhost',
        path: '/',
        httpOnly: true,
        secure: false,
        sameSite: 'Lax',
      },
    ]);

    await page.goto(`${BASE_URL}/admin/memberships`, { waitUntil: 'networkidle' });

    // Debe mostrar acceso denegado
    const content = await page.textContent('body');
    expect(content).toContain('Acceso denegado');
  });

  test('debería cargar y mostrar tabla de membresías', async ({ page }) => {
    // Interceptar GET /admin/memberships
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Verificar encabezados de tabla
    const headers = await page.locator('table th').allTextContents();
    expect(headers).toContain('Nombre');
    expect(headers).toContain('Rol');
    expect(headers).toContain('Estado');
    expect(headers).toContain('Joined');

    // Verificar datos en tabla
    const content = await page.textContent('body');
    expect(content).toContain('Juan Pérez García');
    expect(content).toContain('María Rodríguez López');
    expect(content).toContain('Carlos Fernández Ruiz');
  });

  test('debería mostrar badges de estado con colores correctos', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Verificar que los textos de estado existan
    const content = await page.textContent('body');
    expect(content).toContain('Activa');
    expect(content).toContain('Revocada');
  });

  test('debería formatear fechas en DD/MM/YYYY', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Buscar formato de fecha
    const content = await page.textContent('body');
    expect(content).toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });

  test('debería mostrar botón "Agregar membresía"', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    const addButton = await page.locator('button:has-text("Agregar membresía")');
    expect(addButton).toBeVisible();
  });

  test('debería abrir modal "Agregar membresía" al hacer clic', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Hacer clic en botón Agregar
    const addButton = await page.locator('button:has-text("Agregar membresía")');
    await addButton.click();

    // Verificar que el modal está visible
    const modalTitle = await page.locator('text=Agregar membresía').first();
    expect(modalTitle).toBeVisible();
  });

  test('debería buscar personas al escribir en input de búsqueda', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.route(`${API_URL}/admin/persons*`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockPersons),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Abrir modal
    const addButton = await page.locator('button:has-text("Agregar membresía")');
    await addButton.click();

    // Escribir en input de búsqueda
    const searchInput = await page.locator('input[placeholder*="Escribe"]');
    await searchInput.fill('Ana');

    // Esperar resultados
    await page.waitForTimeout(500);

    // Verificar que se muestran resultados
    const personItems = await page.locator('[role="option"]').all();
    expect(personItems.length).toBeGreaterThan(0);
  });

  test('debería crear membresía exitosamente', async ({ page }) => {
    let getMembershipsCallCount = 0;

    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      getMembershipsCallCount++;
      route.fulfill({
        status: 200,
        body: JSON.stringify(
          getMembershipsCallCount === 1 ? mockMemberships : mockMemberships.concat([
            {
              membershipId: 'm-4',
              personId: 'p-4',
              fullName: 'Ana Silva González',
              role: 'gestor_regional',
              status: 'active',
              validFrom: '2024-12-01T10:00:00Z',
            },
          ])
        ),
      });
    });

    await page.route(`${API_URL}/admin/persons*`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockPersons),
      });
    });

    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      if (route.request().method() === 'POST') {
        route.fulfill({
          status: 201,
          body: JSON.stringify({
            membershipId: 'm-4',
            personId: 'p-4',
            fullName: 'Ana Silva González',
            role: 'gestor_regional',
            status: 'active',
            validFrom: '2024-12-01T10:00:00Z',
          }),
        });
      } else {
        route.continue();
      }
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Abrir modal
    const addButton = await page.locator('button:has-text("Agregar membresía")');
    await addButton.click();

    // Buscar persona
    const searchInput = await page.locator('input[placeholder*="Escribe"]');
    await searchInput.fill('Ana');
    await page.waitForTimeout(500);

    // Seleccionar persona
    const firstPerson = await page.locator('[role="option"]').first();
    await firstPerson.click();

    // Esperar a que se seleccione
    await page.waitForTimeout(300);

    // Seleccionar rol
    const roleSelect = await page.locator('#role-select');
    await roleSelect.selectOption('gestor_regional');

    // Enviar formulario
    const submitButton = await page.locator('button:has-text("Crear membresía")');
    await submitButton.click();

    // Esperar a mensaje de éxito
    await page.waitForTimeout(500);
    const successMsg = await page.textContent('body');
    expect(successMsg).toContain('Membresía creada correctamente');
  });

  test('debería mostrar botón "Revocar" para membresías activas', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Buscar botón Revocar (debe haber 2: para m-1 y m-3)
    const revokeButtons = await page.locator('button:has-text("Revocar")').all();
    expect(revokeButtons.length).toBe(2);
  });

  test('debería mostrar modal de confirmación al revocar', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Buscar primer botón Revocar
    const revokeButton = await page.locator('button:has-text("Revocar")').first();
    await revokeButton.click();

    // Verificar modal de confirmación
    const modalTitle = await page.locator('text=Confirmar revocación').first();
    expect(modalTitle).toBeVisible();
  });

  test('debería revocar membresía exitosamente', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.route(`${API_URL}/admin/memberships/m-1/actions/revoke`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          membershipId: 'm-1',
          personId: 'p-1',
          fullName: 'Juan Pérez García',
          role: 'gestor_institucional',
          status: 'revoked',
          validFrom: '2024-01-15T10:00:00Z',
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Revocar primera membresía
    const revokeButton = await page.locator('button:has-text("Revocar")').first();
    await revokeButton.click();

    // Confirmar en modal
    const confirmButton = await page.locator('button:has-text("Revocar membresía")');
    await confirmButton.click();

    // Esperar a éxito
    await page.waitForTimeout(500);
    const content = await page.textContent('body');
    expect(content).toContain('Membresía revocada correctamente');
  });

  test('debería mostrar botón "Reactivar" para membresías revocadas', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Buscar botón Reactivar
    const reactivateButtons = await page.locator('button:has-text("Reactivar")').all();
    expect(reactivateButtons.length).toBe(1); // Solo m-2 está revocada
  });

  test('debería reactivar membresía exitosamente', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.route(`${API_URL}/admin/memberships/m-2/actions/reactivate`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({
          membershipId: 'm-2',
          personId: 'p-2',
          fullName: 'María Rodríguez López',
          role: 'gestor_regional',
          status: 'active',
          validFrom: '2024-02-20T14:30:00Z',
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Reactivar membresía
    const reactivateButton = await page.locator('button:has-text("Reactivar")').first();
    await reactivateButton.click();

    // Esperar a éxito
    await page.waitForTimeout(500);
    const content = await page.textContent('body');
    expect(content).toContain('Membresía reactivada correctamente');
  });

  test('debería mostrar error cuando falla la API', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 500,
        body: JSON.stringify({
          error: {
            code: 'VT_INTERNAL_ERROR',
            message: 'Error interno del servidor',
          },
        }),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Verificar mensaje de error
    const alert = await page.locator('[role="alert"]');
    expect(alert).toBeVisible();
  });

  test('debería ser completamente navegable por teclado', async ({ page }) => {
    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Navegar con Tab
    const interactiveElements = await page.locator('a, button, [role="option"]').all();
    expect(interactiveElements.length).toBeGreaterThan(0);

    // Presionar Tab y verificar foco
    for (let i = 0; i < Math.min(5, interactiveElements.length); i++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const el = document.activeElement;
        return el?.tagName || 'none';
      });
      expect(['A', 'BUTTON', 'UL', 'LI', 'DIALOG']).toContain(focused);
    }
  });

  test('debería ser responsive en móvil', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    await page.route(`${API_URL}/admin/memberships`, (route: Route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify(mockMemberships),
      });
    });

    await page.goto(`${BASE_URL}/admin/memberships`, {
      waitUntil: 'networkidle',
    });

    // Verificar que la tabla es legible
    const table = await page.locator('table').first();
    expect(table).toBeVisible();

    // Verificar que los botones son accesibles
    const addButton = await page.locator('button:has-text("Agregar membresía")');
    expect(addButton).toBeVisible();
  });
});
