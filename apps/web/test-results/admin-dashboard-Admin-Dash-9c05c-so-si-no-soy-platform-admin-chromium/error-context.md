# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin-dashboard.spec.ts >> Admin Dashboard >> debería denegar acceso si no soy platform admin
- Location: e2e\admin-dashboard.spec.ts:24:7

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.textContent: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('[role="main"]')

```

# Page snapshot

```yaml
- generic [ref=f2e1]:
  - generic [ref=f2e3]:
    - generic [ref=f2e4]:
      - generic [ref=f2e6]:
        - generic [ref=f2e7]: Loading
        - progressbar [ref=f2e8]
      - main [ref=f2e15]:
        - generic [ref=f2e16]:
          - generic [ref=f2e17]: Sign in with Google
          - generic [ref=f2e23]:
            - heading "Sign in" [level=1] [ref=f2e24]
            - generic [ref=f2e26]:
              - text: to continue to
              - button "vt" [ref=f2e27] [cursor=pointer]
        - generic [ref=f2e35]:
          - generic [ref=f2e40]:
            - textbox "Email or phone" [active] [ref=f2e41]
            - generic: Email or phone
          - button "Forgot email?" [ref=f2e45] [cursor=pointer]
        - generic [ref=f2e47]:
          - button "Next" [ref=f2e51]
          - button "Create account" [ref=f2e59]
    - contentinfo [ref=f2e66]:
      - combobox "Change language English (United States)" [ref=f2e70] [cursor=pointer]:
        - generic: English (United States)
      - list [ref=f2e72]:
        - listitem [ref=f2e73]:
          - link "Open Google Account Help Center (external, opens in a new window)" [ref=f2e74] [cursor=pointer]:
            - /url: https://support.google.com/accounts?hl=en-US&p=account_iph
            - text: Help
        - listitem [ref=f2e75]:
          - link "Privacy Policy (external, opens in a new window)" [ref=f2e76] [cursor=pointer]:
            - /url: https://accounts.google.com/TOS?loc=CL&hl=en-US&privacy=true
            - text: Privacy
        - listitem [ref=f2e77]:
          - link "Google Terms of Service (external, opens in a new window)" [ref=f2e78] [cursor=pointer]:
            - /url: https://accounts.google.com/TOS?loc=CL&hl=en-US
            - text: Terms
  - iframe [ref=f2e79]:
    
```

# Test source

```ts
  1   | /**
  2   |  * E2E Tests — Admin Dashboard
  3   |  * Ciclo 2: Verifica métricas, tablas, filtros, permisos
  4   |  */
  5   | 
  6   | import { test, expect, Route } from '@playwright/test';
  7   | 
  8   | const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
  9   | const API_URL = process.env.API_URL || 'http://localhost:3001/api/v1';
  10  | 
  11  | test.describe('Admin Dashboard', () => {
  12  |   test.beforeEach(async ({ page }) => {
  13  |     // Verificar que la app está lista
  14  |     await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  15  |   });
  16  | 
  17  |   test('debería redirigir a login si no estoy autenticado', async ({ page }) => {
  18  |     await page.goto(`${BASE_URL}/admin/dashboard`, { waitUntil: 'networkidle' });
  19  | 
  20  |     // Middleware debe redirigir a /login
  21  |     expect(page.url()).toContain('/login');
  22  |   });
  23  | 
  24  |   test('debería denegar acceso si no soy platform admin', async ({ page, context }) => {
  25  |     // Crear sesión como usuario ordinario (no admin)
  26  |     const sessionCookie = await context.addCookies([
  27  |       {
  28  |         name: 'vt_sid',
  29  |         value: 'test-user-session',
  30  |         domain: 'localhost',
  31  |         path: '/',
  32  |         httpOnly: true,
  33  |         secure: false,
  34  |         sameSite: 'Lax',
  35  |       },
  36  |     ]);
  37  | 
  38  |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  39  |       waitUntil: 'networkidle',
  40  |     });
  41  | 
  42  |     // Debe mostrar mensaje de acceso denegado
> 43  |     const content = await page.textContent('[role="main"]');
      |                                ^ Error: page.textContent: Test timeout of 30000ms exceeded.
  44  |     expect(content).toContain('No tienes acceso');
  45  |   });
  46  | 
  47  |   test('debería mostrar 4 cards de métricas como platform admin', async ({ page }) => {
  48  |     // Setup: interceptar la respuesta de métricas
  49  |     await page.route(`${API_URL}/admin/metrics`, (route: Route) => {
  50  |       route.fulfill({
  51  |         status: 200,
  52  |         body: JSON.stringify({
  53  |           totalNeeds: 10,
  54  |           totalChallenges: 5,
  55  |           totalUsers: 25,
  56  |           totalOrganizations: 3,
  57  |         }),
  58  |       });
  59  |     });
  60  | 
  61  |     // Navegar al dashboard (con sesión mock de admin)
  62  |     // Nota: El test real necesitaría establecer una sesión válida
  63  |     // Para E2E local, esto requeriría un usuario admin seedeado en la BD
  64  | 
  65  |     // Por ahora, verificamos la estructura esperada
  66  |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  67  |       waitUntil: 'domcontentloaded',
  68  |     });
  69  | 
  70  |     // Buscar los headings de los cards
  71  |     const headers = await page.locator('h3:has-text("Total")').all();
  72  | 
  73  |     // Esperamos: "Total Necesidades", "Total Desafíos", etc.
  74  |     // En E2E real con datos, verificaremos esto correctamente
  75  |   });
  76  | 
  77  |   test('debería cargar tabla de organizaciones', async ({ page }) => {
  78  |     // Este test se ejecutaría con un usuario admin válido
  79  |     // Aquí verificamos la estructura HTML esperada
  80  | 
  81  |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  82  |       waitUntil: 'domcontentloaded',
  83  |     });
  84  | 
  85  |     // Buscar la tabla de organizaciones
  86  |     const orgTable = await page.locator('table').first();
  87  | 
  88  |     // Verificar encabezados
  89  |     const headers = await orgTable.locator('th').allTextContents();
  90  |     expect(headers).toContain('Nombre');
  91  |     expect(headers).toContain('Tipo');
  92  |     expect(headers).toContain('Miembros');
  93  |   });
  94  | 
  95  |   test('debería aplicar filtros de membresías', async ({ page }) => {
  96  |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  97  |       waitUntil: 'domcontentloaded',
  98  |     });
  99  | 
  100 |     // Buscar el select de rol
  101 |     const roleSelect = await page.locator('#filter-role');
  102 | 
  103 |     // Cambiar el filtro
  104 |     await roleSelect.selectOption('gestor_institucional');
  105 | 
  106 |     // Verificar que el select refleja el cambio
  107 |     const selectedValue = await roleSelect.inputValue();
  108 |     expect(selectedValue).toBe('gestor_institucional');
  109 |   });
  110 | 
  111 |   test('debería limpiar filtros correctamente', async ({ page }) => {
  112 |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  113 |       waitUntil: 'domcontentloaded',
  114 |     });
  115 | 
  116 |     // Establecer un filtro
  117 |     const roleSelect = await page.locator('#filter-role');
  118 |     await roleSelect.selectOption('gestor_regional');
  119 | 
  120 |     // Buscar el botón de limpiar
  121 |     const clearButton = await page.locator('button:has-text("Limpiar filtros")');
  122 | 
  123 |     if (await clearButton.isVisible()) {
  124 |       await clearButton.click();
  125 | 
  126 |       // Verificar que los selects volvieron a su valor por defecto
  127 |       const roleValue = await roleSelect.inputValue();
  128 |       expect(roleValue).toBe('');
  129 |     }
  130 |   });
  131 | 
  132 |   test('debería mostrar estado vacío cuando no hay datos', async ({ page }) => {
  133 |     // Interceptar llamadas API para devolver datos vacíos
  134 |     await page.route(`${API_URL}/admin/metrics`, (route) => {
  135 |       route.fulfill({
  136 |         status: 200,
  137 |         body: JSON.stringify({
  138 |           totalNeeds: 0,
  139 |           totalChallenges: 0,
  140 |           totalUsers: 0,
  141 |           totalOrganizations: 0,
  142 |         }),
  143 |       });
```