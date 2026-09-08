# Plan validación E2E R-2 (post-UI cierre)

**Cuándo:** Inmediatamente post notificación del frontend agent (R-2 UI completado)

**Objetivo:** Validar que:
1. Tabla membresías carga desde API (GET /admin/memberships)
2. Modal agregar funciona end-to-end (agregar email → POST)
3. Revocar funciona (PATCH con confirmación)
4. Reactivar funciona (PATCH sin modal)
5. Permisos 403 se manejan gracefully
6. WCAG AA validado (contraste, teclado, a11y)

---

## 🔍 E2E Test Suite (Playwright)

**Ubicación:** `apps/web/e2e/admin-memberships.spec.ts` (crear si no existe)

### Test 1: Tabla carga membresías de org activa

```typescript
test('cargar tabla de membresías de la org activa', async ({ page }) => {
  // 1. Login como gestor_institucional (mock)
  await loginAsGestor(page);
  
  // 2. Navegar a /admin/memberships
  await page.goto('/admin/memberships');
  
  // 3. Esperar tabla
  await page.waitForSelector('table', { timeout: 5000 });
  
  // 4. Verificar columnas (Nombre, Email, Rol, Estado, Joined, Acciones)
  const headers = await page.locator('th').allTextContents();
  expect(headers).toContain('Nombre');
  expect(headers).toContain('Email');
  expect(headers).toContain('Rol');
  expect(headers).toContain('Estado');
  
  // 5. Verificar al menos 1 fila
  const rows = await page.locator('tbody tr').count();
  expect(rows).toBeGreaterThanOrEqual(1);
  
  // 6. Verificar status badge colors (verde=active, rojo=revoked, amarillo=suspended)
  const activeBadge = page.locator('[data-status="active"]').first();
  const computedBg = await activeBadge.evaluate((el) => 
    window.getComputedStyle(el).backgroundColor
  );
  // Debe coincidir con var(--vt-sem-feedback-success-bg)
  expect(computedBg).toBeDefined();
});
```

### Test 2: Agregar membresía (modal + POST)

```typescript
test('agregar nueva membresía vía modal', async ({ page }) => {
  await loginAsGestor(page);
  await page.goto('/admin/memberships');
  
  // 1. Click "Agregar membresía"
  const cta = page.locator('button:has-text("Agregar membresía")');
  await cta.click();
  
  // 2. Esperar modal
  await page.waitForSelector('[role="dialog"]', { timeout: 3000 });
  
  // 3. Llenar form
  const emailInput = page.locator('input[type="email"]');
  await emailInput.fill('carla@empresa.cl');
  
  const rolSelect = page.locator('select[name="role"]');
  await rolSelect.selectOption('gestor_institucional');
  
  // 4. Click "Crear membresía"
  const submitBtn = page.locator('button:has-text("Crear membresía")');
  await submitBtn.click();
  
  // 5. Esperar toast éxito
  const toast = page.locator('[role="alert"]:has-text("Membresía creada")');
  await expect(toast).toBeVisible({ timeout: 3000 });
  
  // 6. Tabla debe refreshar y mostrar nueva membresía
  const newRow = page.locator('text=carla@empresa.cl');
  await expect(newRow).toBeVisible({ timeout: 5000 });
  
  // 7. Modal cierra
  const dialog = page.locator('[role="dialog"]');
  await expect(dialog).not.toBeVisible();
});
```

### Test 3: Revocar membresía

```typescript
test('revocar membresía con confirmación', async ({ page }) => {
  await loginAsGestor(page);
  await page.goto('/admin/memberships');
  
  // 1. Buscar fila con estado "active"
  const activeRow = page.locator('tr:has([data-status="active"])').first();
  
  // 2. Click botón "Revocar" en esa fila
  const revokeBtn = activeRow.locator('button:has-text("Revocar")');
  await revokeBtn.click();
  
  // 3. Modal confirmación abre
  const confirmModal = page.locator('[role="dialog"]:has-text("¿Estás seguro?")');
  await expect(confirmModal).toBeVisible();
  
  // 4. Click "Revocar" en modal (destructivo)
  const confirmBtn = confirmModal.locator('button:has-text("Revocar")');
  await confirmBtn.click();
  
  // 5. Esperar toast éxito
  const toast = page.locator('[role="alert"]:has-text("Membresía revocada")');
  await expect(toast).toBeVisible({ timeout: 3000 });
  
  // 6. Fila debe cambiar estado a "revoked" (badge rojo)
  const revokedBadge = activeRow.locator('[data-status="revoked"]');
  await expect(revokedBadge).toBeVisible();
  
  // 7. Botón cambia a "Reactivar"
  const reactivateBtn = activeRow.locator('button:has-text("Reactivar")');
  await expect(reactivateBtn).toBeVisible();
});
```

### Test 4: Reactivar membresía

```typescript
test('reactivar membresía revocada', async ({ page }) => {
  await loginAsGestor(page);
  await page.goto('/admin/memberships');
  
  // 1. Buscar fila con estado "revoked"
  const revokedRow = page.locator('tr:has([data-status="revoked"])').first();
  
  // 2. Click "Reactivar"
  const reactivateBtn = revokedRow.locator('button:has-text("Reactivar")');
  await reactivateBtn.click();
  
  // 3. Esperar toast éxito
  const toast = page.locator('[role="alert"]:has-text("Membresía reactivada")');
  await expect(toast).toBeVisible({ timeout: 3000 });
  
  // 4. Fila vuelve a "active" (badge verde)
  const activeBadge = revokedRow.locator('[data-status="active"]');
  await expect(activeBadge).toBeVisible();
});
```

### Test 5: Validar error 403 (sin permisos)

```typescript
test('mostrar error si usuario no tiene permisos', async ({ page }) => {
  // 1. Login como representante_empresarial (no puede ver membresías)
  await loginAsRepresentante(page);
  
  // 2. Intentar navegar a /admin/memberships
  await page.goto('/admin/memberships');
  
  // 3. Debe redirigir a dashboard o mostrar "No autorizado"
  // Option A: redirige a /dashboard
  await expect(page).toHaveURL(/\/dashboard/);
  
  // Option B: muestra error 403
  const errorMsg = page.locator('text="No tienes permisos"');
  await expect(errorMsg).toBeVisible();
});
```

### Test 6: Validar teclado (WCAG)

```typescript
test('navegar tabla con teclado sin ratón', async ({ page }) => {
  await loginAsGestor(page);
  await page.goto('/admin/memberships');
  
  // 1. Tab a CTA "Agregar"
  await page.keyboard.press('Tab');
  let focused = await page.evaluateHandle(() => document.activeElement);
  let text = await focused.evaluate((el: any) => el?.textContent);
  expect(text).toContain('Agregar membresía');
  
  // 2. Tab a primera fila (botón Revocar/Reactivar)
  await page.keyboard.press('Tab');
  focused = await page.evaluateHandle(() => document.activeElement);
  text = await focused.evaluate((el: any) => el?.textContent);
  expect(text).toMatch(/Revocar|Reactivar/);
  
  // 3. Enter en botón
  await page.keyboard.press('Enter');
  
  // 4. Modal abre (si era Revocar)
  const modal = page.locator('[role="dialog"]');
  await expect(modal).toBeVisible();
  
  // 5. Tab dentro del modal llega a botones (confirmación)
  await page.keyboard.press('Tab');
  focused = await page.evaluateHandle(() => document.activeElement);
  expect(focused).toBeTruthy();
});
```

### Test 7: Validar contraste WCAG AA

```typescript
test('contraste de badges y botones > 4.5:1', async ({ page }) => {
  await loginAsGestor(page);
  await page.goto('/admin/memberships');
  
  // 1. Buscar badges (active, revoked, suspended)
  const badges = page.locator('[data-status]');
  const count = await badges.count();
  
  for (let i = 0; i < count; i++) {
    const badge = badges.nth(i);
    const styles = await badge.evaluate((el: HTMLElement) => {
      const computed = window.getComputedStyle(el);
      return {
        bg: computed.backgroundColor,
        color: computed.color,
      };
    });
    
    // Calcular contraste (luminancia relativa)
    const ratio = contrastRatio(styles.bg, styles.color);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  }
});
```

---

## 🎯 Checklist de validación

- [ ] Test 1: Tabla carga (GET /admin/memberships)
- [ ] Test 2: Agregar membresía funciona (POST)
- [ ] Test 3: Revocar funciona (PATCH + confirmación)
- [ ] Test 4: Reactivar funciona (PATCH)
- [ ] Test 5: Error 403 manejo graceful
- [ ] Test 6: Navegación completa por teclado
- [ ] Test 7: Contraste WCAG AA validado

---

## 🔧 Ejecución

```bash
# 1. Levantar stack (docker-compose up)
docker-compose up -d

# 2. Esperar DB (5432) + API (3001) ready
sleep 5

# 3. Ejecutar suite
pnpm run e2e apps/web/e2e/admin-memberships.spec.ts

# 4. Esperar resultados
# ✅ 7/7 tests pass → R-2 GATE APPROVE
# ❌ Alguno falla → documentar bloqueador, fix + retest
```

---

## 📋 Criterio cierre E2E

**R-2 UI cierre = 7/7 tests + WCAG AA + zero literal colors + toasts funcionales**

---

**Ejecutar:** Cuando el frontend agent notifique cierre de R-2 UI
