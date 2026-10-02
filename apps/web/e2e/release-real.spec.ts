/** S-001/003/005/007: VT-IAM-RF-001, VT-M03-RF-001/002.
 * Integration fixture: sessions persisted in PostgreSQL, never IdP authentication.
 * Requires seed-dev.sql. Every UI API request reaches the running API and database.
 */
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

function sql(query: string) {
  return execFileSync('docker', ['exec', 'vt_postgres', 'psql', '-U', 'vt_migrator', '-d', 'vt', '-v', 'ON_ERROR_STOP=1', '-At', '-c', query], { encoding: 'utf8' }).trim();
}
const sessions: string[] = [];
async function session(page: Page, identity: '031' | '032') {
  const sid = randomUUID(); sessions.push(sid);
  sql(`INSERT INTO session (sid, vt_identity_id, expires_at) VALUES ('${sid}', '00000000-0000-4000-8000-000000000${identity}', now()+interval '1 hour')`);
  await page.context().addCookies([{ name: 'vt_sid', value: sid, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
}
test.afterAll(() => {
  for (const sid of sessions) sql(`DELETE FROM session WHERE sid='${sid}'`);
});
test.beforeEach(async ({ page }, testInfo) => {
  const requests: object[] = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/v1/')) requests.push({ method: response.request().method(), path: url.pathname, status: response.status() });
  });
  (testInfo as any)._realRequests = requests;
});
test.afterEach(async ({ page }, testInfo) => {
  await testInfo.attach('real-http-requests', { body: JSON.stringify((testInfo as any)._realRequests, null, 2), contentType: 'application/json' });
  await page.screenshot({ path: testInfo.outputPath('ui.png'), fullPage: true });
});

test('callback error is actionable; unauthenticated real session is VT_AUTH_REQUIRED', async ({ page }) => {
  const res = await page.request.get('/api/v1/session');
  expect(res.status()).toBe(401);
  expect((await res.json()).error.code).toBe('VT_AUTH_REQUIRED');
  await page.goto('/auth/callback?status=error&code=VT_AUTH_STATE_INVALID');
  await expect(page.getByRole('alert').filter({ hasText: 'Vuelve a la pantalla de acceso' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Volver a la pantalla de acceso' })).toBeVisible();
});

test('industry DB session → context → create/edit/private draft → challenge conversion', async ({ page }) => {
  await session(page, '032');
  const activation = page.waitForResponse(r => r.url().includes('/contexts/actions/activate') && r.request().method() === 'POST');
  await page.goto('/auth/callback?status=ok&next=/needs/new');
  expect((await activation).status()).toBe(200);
  await expect(page.locator('#need-title')).toBeEditable();
  await expect(page.getByText(/Guardar no publica/)).toBeVisible();
  await page.locator('#need-title').fill('Trazabilidad de origen en miel');
  await page.locator('#need-description').fill('Sólo Agrícola Las Vegas debe verla');
  await page.getByRole('combobox', { name: /Región/ }).fill('Ñuble');
  await page.getByRole('option', { name: 'Ñuble', exact: true }).click();
  await page.getByRole('combobox', { name: /Comuna/ }).fill('Quillón');
  await page.getByRole('option', { name: 'Quillón', exact: true }).click();
  const created = page.waitForResponse(r => r.url().endsWith('/api/v1/needs') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const need = await response.json();
  expect(need.visibility).toBe('private'); expect(need.status).toBe('draft');
  // Sin expresión regular: `toHaveURL` acepta un predicado, y comparar la ruta
  // con `endsWith` dice exactamente lo mismo sin construir un patrón con un
  // identificador que viene de la respuesta del API.
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/needs/${need.id}`));
  // Recién creada, el texto original ES la descripción: no hay nada que consultar aparte.
  await expect(page.getByText('Ver el texto original')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: /Comuna/ })).toHaveValue('Quillón');
  await page.locator('#need-description').fill('Sólo Agrícola Las Vegas debe verla. Quillón.');
  const saved = page.waitForResponse(r => r.url().endsWith(`/needs/${need.id}`) && r.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Guardar borrador', exact: true }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByRole('status').filter({ hasText: 'Borrador guardado' })).toBeVisible();
  // Ahora difieren: el original se conserva y se consulta en un desplegable.
  await page.getByText('Ver el texto original').click();
  await expect(page.locator('#need-original')).toHaveText('Sólo Agrícola Las Vegas debe verla');
  // Quien escribe la necesidad tiene el asistente (NEED_UPDATE_ROLES).
  await expect(page.getByRole('button', { name: 'Pedir revisión al asistente' })).toBeVisible();
  const attached = page.waitForResponse(r => r.url().endsWith(`/needs/${need.id}/documents`) && r.request().method() === 'POST');
  await page.locator('#need-doc').setInputFiles({ name: 'corpus-miel.txt', mimeType: 'text/plain', buffer: Buffer.from('Trazabilidad de origen en miel. Sólo Agrícola Las Vegas debe verla.') });
  expect((await attached).status()).toBe(201);
  await expect(page.getByText('corpus-miel.txt', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar corpus-miel.txt' }).click();
  expect((await download).suggestedFilename()).toBe('corpus-miel.txt');
  await page.getByRole('button', { name: 'Empezar la conversión' }).click();
  await page.getByRole('button', { name: 'Paso 2 de 7: Objetivo' }).click();
  await page.locator('#conv-objective').fill('Trazabilidad de origen en miel');
  await page.getByRole('button', { name: 'Paso 7 de 7: Revisión' }).click();
  await page.getByRole('button', { name: 'Revisar y confirmar' }).click();
  const converted = page.waitForResponse(r => r.url().endsWith('/actions/convert'));
  await page.getByRole('button', { name: 'Crear desafío en borrador' }).click();
  expect((await converted).status()).toBe(201);
  await expect(page.getByRole('status').filter({ hasText: 'Desafío creado en borrador' })).toBeVisible();
  await expect(page.locator('#need-title')).toHaveAttribute('readonly', '');
  expect(sql(`SELECT status || ':' || visibility FROM need WHERE id='${need.id}'`)).toBe('converted:private');
});

for (const role of ['gestor_institucional', 'gestor_regional']) {
  test(`${role}: choose context via keyboard, prohibit industry ingress, real VT_NOT_FOUND in UI`, async ({ page }) => {
    await session(page, '031');
    await page.goto('/contexto?next=/needs/new');
    const choice = page.getByRole('button').filter({ hasText: role }).first();
    await choice.focus(); await expect(choice).toBeFocused();
    const activation = page.waitForResponse(r => r.url().includes('/contexts/actions/activate'));
    await page.keyboard.press('Enter');
    const activated = await activation; expect(activated.status()).toBe(200);
    expect((await activated.json()).activeContext.role).toBe(role);
    await expect(page.getByText('Las necesidades territoriales las registra un representante empresarial', { exact: false })).toBeVisible();
    await expect(page.locator('#need-title')).toHaveCount(0);
    const denied = page.waitForResponse(
      r => r.url().endsWith('/api/v1/needs/00000000-0000-4000-8000-ffffffffffff') && r.request().method() === 'GET',
    );
    await page.goto('/needs/00000000-0000-4000-8000-ffffffffffff');
    expect((await denied).status()).toBe(404);
    await expect(page.getByRole('alert').filter({ hasText: /.+/ }).first()).toBeVisible();
  });
}
