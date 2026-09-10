# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: admin-dashboard.spec.ts >> Admin Dashboard >> debería mostrar estado vacío cuando no hay datos
- Location: e2e\admin-dashboard.spec.ts:132:7

# Error details

```
Test timeout of 30000ms exceeded while running "beforeEach" hook.
```

```
Error: page.goto: Test timeout of 30000ms exceeded.
Call log:
  - navigating to "http://localhost:3000/", waiting until "networkidle"

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - generic [ref=e3]: VinculaTerritorio
    - link "Iniciar sesión" [ref=e4] [cursor=pointer]:
      - /url: /login
  - generic [ref=e6]:
    - heading "Conecta territorio, genera impacto" [level=1] [ref=e7]
    - paragraph [ref=e8]: Vincula industria, universidades y estado en un ecosistema de iniciativas territoriales auditadas y transparentes
    - link "Iniciar sesión" [ref=e9] [cursor=pointer]:
      - /url: /login
  - generic [ref=e11]:
    - heading "Iniciativas desconexas. Fondos invisibles." [level=2] [ref=e12]
    - paragraph [ref=e13]: En Ñuble, industria, universidades y estado trabajan en paralelo sin visibilidad mutua. Los fondos fluyen, las iniciativas avanzan, pero nadie sabe quién financia qué ni cuál es el retorno real.
    - paragraph [ref=e14]: VinculaTerritorio conecta esos puntos. Industria reporta necesidades. Universidades las estructuran. Estado las contextualiza. Todo registrado, auditado, público.
  - generic [ref=e16]:
    - heading "Cómo funciona" [level=2] [ref=e17]
    - generic [ref=e18]:
      - generic [ref=e19]:
        - generic [ref=e23]: "1"
        - heading "Registro" [level=3] [ref=e24]
        - paragraph [ref=e25]: Industria ingresa necesidades territoriales con contexto y documentos
      - generic [ref=e26]:
        - generic [ref=e30]: "2"
        - heading "Estructuración" [level=3] [ref=e31]
        - paragraph [ref=e32]: IA sugiere, equipo universitario valida y estructura datos
      - generic [ref=e33]:
        - generic [ref=e38]: "3"
        - heading "Conversión" [level=3] [ref=e39]
        - paragraph [ref=e40]: De necesidad a desafío con scope, recursos e indicadores
      - generic [ref=e41]:
        - generic [ref=e45]: "4"
        - heading "Auditoría" [level=3] [ref=e46]
        - paragraph [ref=e47]: Cada cambio registrado. Quién, cuándo, por qué. 100% trazable.
  - generic [ref=e49]:
    - heading "Tres actores. Un propósito." [level=2] [ref=e50]
    - generic [ref=e51]:
      - generic [ref=e52]:
        - generic [ref=e53]:
          - heading "Industria" [level=3] [ref=e54]
          - paragraph [ref=e55]: Reporta necesidades reales del territorio. Invierte tiempo, dinero, talento. Sin fricciones.
        - generic [ref=e56]:
          - heading "Universidad" [level=3] [ref=e57]
          - paragraph [ref=e58]: Valida, estructura, dimensiona. Asegura viabilidad y retorno académico en cada iniciativa.
        - generic [ref=e59]:
          - heading "Estado" [level=3] [ref=e60]
          - paragraph [ref=e61]: Contextualiza políticas y recursos. Conecta iniciativas en el ecosistema territorial.
      - generic [ref=e63]:
        - heading "¿Cómo colaboran?" [level=3] [ref=e64]
        - paragraph [ref=e65]: "La plataforma registra cada acción: quién financia, qué se necesita, cómo se resuelve, cuál es el resultado."
        - paragraph [ref=e66]: Auditoría completa, retorno comprobable, fondos públicos transparentes.
  - generic [ref=e68]:
    - heading "Transparencia total" [level=2] [ref=e69]
    - generic [ref=e70]:
      - generic [ref=e71]:
        - generic [ref=e72]: 100%
        - paragraph [ref=e73]: de iniciativas auditadas
      - generic [ref=e74]:
        - generic [ref=e75]: 0%
        - paragraph [ref=e76]: datos ocultos dentro del sistema
      - generic [ref=e77]:
        - generic [ref=e78]: ∞
        - paragraph [ref=e79]: trazabilidad de cambios
  - generic [ref=e80]:
    - heading "Acceso para industria, universidad y estado" [level=2] [ref=e81]
    - paragraph [ref=e82]: Roles diferenciados. Permisos granulares. Todo integrado.
    - link "Entrar ahora" [ref=e83] [cursor=pointer]:
      - /url: /login
  - contentinfo [ref=e84]:
    - paragraph [ref=e85]: © 2026 VinculaTerritorio — Región de Ñuble — Conectando oportunidades territoriales para el desarrollo regional
  - button "Open Next.js Dev Tools" [ref=e91] [cursor=pointer]
  - alert [ref=e95]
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
> 14  |     await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
      |                ^ Error: page.goto: Test timeout of 30000ms exceeded.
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
```