# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin-dashboard.spec.ts >> Admin Dashboard >> debería redirigir a login si no estoy autenticado
- Location: e2e\admin-dashboard.spec.ts:17:7

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected substring: "/login"
Received string:    "https://accounts.google.com/v3/signin/identifier?opparams=%253F&dsh=S1512241047%3A1788749996724387&client_id=1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428.apps.googleusercontent.com&code_challenge=az46BGejQ70io4jhtFSEl93Oz3bk_nYuc1wBELMOAcg&code_challenge_method=S256&o2v=2&prompt=select_account&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fv1%2Fauth%2Fcallback&response_type=code&scope=openid+email+profile&service=lso&state=61e21697-4951-46de-8031-ecb0f6c817d1&flowName=GeneralOAuthFlow&continue=https%3A%2F%2Faccounts.google.com%2Fsignin%2Foauth%2Fv3%2Fconsent%3Fauthuser%3Dunknown%26part%3DAJi8hAMNUl02P1agha27KehqusFNoZZ5kWlJf9AKYLA7V3xMMHZBCFNoeeGEamio8PLIyuihuAwaHvpaWD3rJOisybhu2OmdyJIUjAYIQVqNWnaz_IxsBdddfe2NgkRdlzn-42GaWODn9j7ilCvQsFZ7n1QtvfKz4gjCt0Q9_-hA4MOKkhVG6x6bKHXdf6ye3c-DqDimfuvyRezeuweKWrjLfEyMpdrFaJFpdgl7A8PMQAh7S2ezlMdodfG4HR7GdmuJ_NZj96GNLt5fLWsSe8fJe9KOqCwXvFY0CC73FHKpmBYpAS8FVyrbUj3VWWxjZKm5Wh4X1hJfs6jE9xFp5QuTg20tFW8HxlaxiIH4OT-012xeESkQBwyD7qRN-X5Kz_Q2e8TPOpD2O-8cdWQS8vYo4u3lZtk25_ut9tAL7SvKSNvyhh7zg-2pPcTuEwOfTQvF14Mr-9FLgmnuasNe9YSTyj-ud3WFpg%26flowName%3DGeneralOAuthFlow%26as%3DS1512241047%253A1788749996724387%26client_id%3D1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428.apps.googleusercontent.com%26requestPath%3D%252Fsignin%252Foauth%252Fv3%252Fconsent%23&app_domain=http%3A%2F%2Flocalhost%3A3000&rart=ANgoxcfiexGaFgKAkwKJeW1ExE3Et5cO4SI_A0GDdWztLHE07JC0yU5_CTavMxwznvHbGIxlHIj_Foit0l5IkDOoVCYlzozZdlnDbMUy3n5HtkbZuyfh6IU"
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
> 21  |     expect(page.url()).toContain('/login');
      |                        ^ Error: expect(received).toContain(expected) // indexOf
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
```