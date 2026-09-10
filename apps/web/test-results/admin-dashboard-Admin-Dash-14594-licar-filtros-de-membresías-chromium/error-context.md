# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin-dashboard.spec.ts >> Admin Dashboard >> debería aplicar filtros de membresías
- Location: e2e\admin-dashboard.spec.ts:95:7

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.selectOption: Test timeout of 30000ms exceeded.
Call log:
  - waiting for locator('#filter-role')

```

# Page snapshot

```yaml
- generic [ref=f1e1]:
  - generic [ref=f1e3]:
    - generic [ref=f1e4]:
      - generic [ref=f1e6]:
        - generic [ref=f1e7]: Loading
        - progressbar [ref=f1e8]
      - main [ref=f1e15]:
        - generic [ref=f1e16]:
          - generic [ref=f1e17]: Sign in with Google
          - generic [ref=f1e23]:
            - heading "Sign in" [level=1] [ref=f1e24]
            - generic [ref=f1e26]:
              - text: to continue to
              - button "vt" [ref=f1e27] [cursor=pointer]
        - generic [ref=f1e35]:
          - generic [ref=f1e40]:
            - textbox "Email or phone" [active] [ref=f1e41]
            - generic: Email or phone
          - button "Forgot email?" [ref=f1e45] [cursor=pointer]
        - generic [ref=f1e47]:
          - button "Next" [ref=f1e51]
          - button "Create account" [ref=f1e59]
    - contentinfo [ref=f1e66]:
      - combobox "Change language English (United States)" [ref=f1e70] [cursor=pointer]:
        - generic: English (United States)
      - list [ref=f1e72]:
        - listitem [ref=f1e73]:
          - link "Open Google Account Help Center (external, opens in a new window)" [ref=f1e74] [cursor=pointer]:
            - /url: https://support.google.com/accounts?hl=en-US&p=account_iph
            - text: Help
        - listitem [ref=f1e75]:
          - link "Privacy Policy (external, opens in a new window)" [ref=f1e76] [cursor=pointer]:
            - /url: https://accounts.google.com/TOS?loc=CL&hl=en-US&privacy=true
            - text: Privacy
        - listitem [ref=f1e77]:
          - link "Google Terms of Service (external, opens in a new window)" [ref=f1e78] [cursor=pointer]:
            - /url: https://accounts.google.com/TOS?loc=CL&hl=en-US
            - text: Terms
  - iframe [ref=f1e79]:
    
```

# Test source

```ts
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
  43  |     const content = await page.textContent('[role="main"]');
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
> 104 |     await roleSelect.selectOption('gestor_institucional');
      |                      ^ Error: locator.selectOption: Test timeout of 30000ms exceeded.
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
  144 |     });
  145 | 
  146 |     await page.route(`${API_URL}/admin/organizations/audit`, (route) => {
  147 |       route.fulfill({
  148 |         status: 200,
  149 |         body: JSON.stringify({
  150 |           data: [],
  151 |           meta: { total: 0, page: 1, limit: 100 },
  152 |         }),
  153 |       });
  154 |     });
  155 | 
  156 |     await page.route(`${API_URL}/admin/memberships/audit`, (route) => {
  157 |       route.fulfill({
  158 |         status: 200,
  159 |         body: JSON.stringify({
  160 |           data: [],
  161 |           meta: { total: 0, page: 1, limit: 100 },
  162 |         }),
  163 |       });
  164 |     });
  165 | 
  166 |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  167 |       waitUntil: 'networkidle',
  168 |     });
  169 | 
  170 |     // Verificar mensaje de "no hay"
  171 |     const content = await page.textContent('body');
  172 |     expect(content).toContain('No hay organizaciones registradas');
  173 |   });
  174 | 
  175 |   test('debería mostrar error cuando la API falla', async ({ page }) => {
  176 |     // Interceptar con error 500
  177 |     await page.route(`${API_URL}/admin/metrics`, (route) => {
  178 |       route.fulfill({
  179 |         status: 500,
  180 |         body: JSON.stringify({
  181 |           error: {
  182 |             code: 'VT_INTERNAL_ERROR',
  183 |             message: 'Error interno del servidor',
  184 |             correlationId: 'test-123',
  185 |           },
  186 |         }),
  187 |       });
  188 |     });
  189 | 
  190 |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  191 |       waitUntil: 'networkidle',
  192 |     });
  193 | 
  194 |     // Buscar el mensaje de error
  195 |     const alert = await page.locator('[role="alert"]');
  196 |     expect(alert).toBeVisible();
  197 |     const errorText = await alert.textContent();
  198 |     expect(errorText).toContain('Error');
  199 |   });
  200 | 
  201 |   test('debería ser completamente navegable por teclado', async ({ page }) => {
  202 |     await page.goto(`${BASE_URL}/admin/dashboard`, {
  203 |       waitUntil: 'domcontentloaded',
  204 |     });
```