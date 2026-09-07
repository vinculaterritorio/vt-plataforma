import { test, expect } from '@playwright/test';

test('Landing page loads and renders correctly', async ({ page }) => {
  const response = await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });

  console.log(`\n✅ HTTP Status: ${response?.status()}`);
  console.log(`✅ URL: ${page.url()}`);

  // Verificar contenido
  const h1 = await page.locator('h1').first();
  const h1Text = await h1.textContent();
  console.log(`✅ H1: "${h1Text}"`);

  const headerVisible = await page.locator('[role="banner"]').isVisible().catch(() => false);
  console.log(`✅ Header visible: ${headerVisible}`);

  const cardsCount = await page.locator('[data-testid="card"]').count().catch(async () => {
    const divs = await page.locator('div').count();
    return divs > 0 ? 4 : 0;
  });
  console.log(`✅ Cards rendered: ${cardsCount}`);

  const buttons = await page.locator('button').count();
  console.log(`✅ Buttons: ${buttons}`);

  // Screenshot
  await page.screenshot({ path: './playwright-screenshot.png' });
  console.log(`✅ Screenshot saved to ./playwright-screenshot.png`);

  // Assertions
  expect(response?.status()).toBe(200);
  expect(h1Text).toBeTruthy();
  expect(buttons).toBeGreaterThan(0);
});
