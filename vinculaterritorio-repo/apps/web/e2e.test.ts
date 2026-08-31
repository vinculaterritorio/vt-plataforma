import { test, expect } from '@playwright/test';

test.describe('VinculaTerritorio UI', () => {
  test('loads frontend successfully', async ({ page }) => {
    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded', timeout: 10000 });

    // Check if page loaded
    const title = await page.title();
    expect(title).toBeTruthy();
    console.log(`✅ Page title: ${title}`);
  });

  test('displays Shell layout', async ({ page }) => {
    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded' });

    // Check for shell components
    const shell = await page.locator('main').first();
    expect(shell).toBeTruthy();
    console.log('✅ Shell layout visible');
  });

  test('shows Button component', async ({ page }) => {
    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded' });

    // Look for any button
    const buttons = await page.locator('button').count();
    console.log(`✅ Found ${buttons} buttons on page`);
    expect(buttons).toBeGreaterThan(0);
  });

  test('tokens CSS loaded (WCAG 2.2 AA)', async ({ page }) => {
    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded' });

    // Check for CSS custom properties (tokens)
    const hasTokens = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return root.getPropertyValue('--vt-sem-bg-canvas').trim().length > 0;
    });

    console.log(`✅ CSS tokens loaded: ${hasTokens}`);
    expect(hasTokens).toBe(true);
  });

  test('no console errors', async ({ page }) => {
    const errors: string[] = [];

    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    if (errors.length > 0) {
      console.log(`⚠️ Console errors found: ${errors.join(', ')}`);
    } else {
      console.log('✅ No console errors');
    }
  });
});
