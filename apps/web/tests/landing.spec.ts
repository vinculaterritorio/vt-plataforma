import { test, expect } from '@playwright/test';

test('Landing page loads and renders correctly', async ({ page }) => {
  const response = await page.goto('/', { waitUntil: 'networkidle' });

  console.log(`\n✅ HTTP Status: ${response?.status()}`);
  console.log(`✅ URL: ${page.url()}`);

  // Verificar contenido
  const h1 = await page.locator('h1').first();
  const h1Text = await h1.textContent();
  console.log(`✅ H1 text: "${h1Text}"`);

  const buttons = await page.locator('button').count();
  console.log(`✅ Buttons found: ${buttons}`);

  const bodyText = await page.textContent('body');
  const hasContent = bodyText && bodyText.length > 0;
  console.log(`✅ Page has content: ${hasContent}`);

  // Screenshot
  await page.screenshot({ path: 'playwright-screenshot.png' });
  console.log(`✅ Screenshot saved to playwright-screenshot.png`);

  // Assertions
  expect(response?.status()).toBe(200);
  expect(h1Text).toBeTruthy();
  expect(buttons).toBeGreaterThan(0);
});
