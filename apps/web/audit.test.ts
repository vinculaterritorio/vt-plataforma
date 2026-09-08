import { test, expect } from '@playwright/test';

test.describe('VinculaTerritorio - Full System Audit (1/1)', () => {
  test('Complete system verification with error capture', async ({ page }) => {
    const errors: { type: string; message: string; url?: string }[] = [];
    const networkErrors: { url: string; status: number }[] = [];

    // Capture all console messages
    page.on('console', msg => {
      console.log(`[${msg.type().toUpperCase()}] ${msg.text()}`);
      if (msg.type() === 'error') {
        errors.push({ type: 'console', message: msg.text() });
      }
    });

    // Capture network errors
    page.on('response', response => {
      if (response.status() >= 400) {
        const url = response.url();
        console.log(`⚠️ HTTP ${response.status()}: ${url}`);
        networkErrors.push({ url, status: response.status() });
      }
    });

    // Navigate to app
    console.log('\n📍 Navigating to http://localhost:3001');
    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded', timeout: 10000 });

    // Wait for hydration
    await page.waitForTimeout(2000);

    // Capture page state
    console.log('\n📊 PAGE STATE:');
    const title = await page.title();
    console.log(`  Title: ${title}`);

    const html = await page.content();
    console.log(`  HTML Length: ${html.length} bytes`);

    // Check for critical elements
    console.log('\n🔍 CRITICAL ELEMENTS:');
    const mainElement = await page.locator('main').count();
    console.log(`  <main> tags: ${mainElement}`);

    const nav = await page.locator('nav').count();
    console.log(`  <nav> tags: ${nav}`);

    const buttons = await page.locator('button').count();
    console.log(`  <button> tags: ${buttons}`);

    const links = await page.locator('a').count();
    console.log(`  <a> tags: ${links}`);

    // Check for styles
    console.log('\n🎨 STYLING:');
    const hasTokens = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const bg = root.getPropertyValue('--vt-sem-bg-canvas');
      return bg.trim().length > 0;
    });
    console.log(`  CSS Tokens loaded: ${hasTokens}`);

    const bodyStyles = await page.evaluate(() => {
      const body = document.body;
      return {
        backgroundColor: window.getComputedStyle(body).backgroundColor,
        fontFamily: window.getComputedStyle(body).fontFamily,
      };
    });
    console.log(`  Body bg: ${bodyStyles.backgroundColor}`);
    console.log(`  Body font: ${bodyStyles.fontFamily}`);

    // Check for API connectivity
    console.log('\n🔗 API CONNECTIVITY:');
    try {
      const sessionResponse = await page.evaluate(async () => {
        const res = await fetch('http://localhost:3000/api/v1/session', {
          credentials: 'include',
        });
        return { status: res.status, ok: res.ok };
      });
      console.log(`  /session status: ${sessionResponse.status} (${sessionResponse.ok ? '✅' : '❌'})`);
    } catch (err) {
      console.log(`  /session error: ${err}`);
      errors.push({ type: 'api', message: String(err) });
    }

    // Summary
    console.log('\n📋 SUMMARY:');
    console.log(`  Console Errors: ${errors.length}`);
    console.log(`  Network Errors (4xx/5xx): ${networkErrors.length}`);

    if (networkErrors.length > 0) {
      console.log('\n  Failed Resources:');
      networkErrors.forEach(err => {
        console.log(`    - ${err.status}: ${err.url}`);
      });
    }

    if (errors.length > 0) {
      console.log('\n  Console Errors:');
      errors.forEach(err => {
        console.log(`    - [${err.type}] ${err.message}`);
      });
    }

    // Final verdict
    console.log('\n✅ VERDICT:');
    const isHealthy = mainElement > 0 && hasTokens && errors.length === 0;
    console.log(`  System Health: ${isHealthy ? '🟢 HEALTHY' : '🟡 NEEDS ATTENTION'}`);
    console.log(`  Frontend loads: ${mainElement > 0 ? '✅' : '❌'}`);
    console.log(`  Styling applied: ${hasTokens ? '✅' : '❌'}`);
    console.log(`  No JS errors: ${errors.length === 0 ? '✅' : '❌'}`);

    // Assert at least basic structure
    expect(mainElement).toBeGreaterThan(0);
    expect(hasTokens).toBe(true);
  });
});
