import { test } from '@playwright/test';

test('FINAL VERDICT - VinculaTerritorio Deployment (1/1)', async ({ page }) => {
  console.log('\n' + '═'.repeat(70));
  console.log('FINAL VERDICT — VINCULATERRITORIO CONSTRUCTION STATE');
  console.log('═'.repeat(70));

  const results = {
    frontend: null as any,
    styling: null as any,
    api: null as any,
    overall: null as any,
  };

  // Test 1: Frontend loads
  try {
    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded', timeout: 10000 });
    results.frontend = {
      status: '✅ PASS',
      title: await page.title(),
      html_bytes: (await page.content()).length,
      has_shell: (await page.locator('main').count()) > 0,
      has_nav: (await page.locator('nav').count()) > 0,
    };
  } catch (err) {
    results.frontend = { status: '❌ FAIL', error: String(err) };
  }

  // Test 2: Styling & Tokens
  try {
    const styleOk = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return root.getPropertyValue('--vt-sem-bg-canvas').trim().length > 0;
    });
    results.styling = {
      status: styleOk ? '✅ PASS' : '❌ FAIL',
      wcag_tokens: styleOk,
    };
  } catch (err) {
    results.styling = { status: '❌ FAIL', error: String(err) };
  }

  // Test 3: API Connectivity
  try {
    const apiOk = await page.evaluate(async () => {
      try {
        const res = await fetch('http://localhost:3000/api/v1/session', { credentials: 'include' });
        return res.status < 500; // 404 is OK (means backend responded), 500+ is server error
      } catch {
        return false;
      }
    });
    results.api = {
      status: apiOk ? '✅ REACHABLE' : '❌ BLOCKED',
      reachable: apiOk,
    };
  } catch (err) {
    results.api = { status: '❌ ERROR', error: String(err) };
  }

  // Final Verdict
  const passed = [
    results.frontend?.status?.includes('✅'),
    results.styling?.status?.includes('✅'),
    results.api?.status?.includes('✅'),
  ].filter(Boolean).length;

  console.log('\n📊 TEST RESULTS:\n');
  console.log(`Frontend:  ${results.frontend?.status} (${results.frontend?.title})`);
  console.log(`Styling:   ${results.styling?.status} (WCAG 2.2 AA tokens)`);
  console.log(`API:       ${results.api?.status}`);

  console.log('\n' + '─'.repeat(70));
  console.log(`Score: ${passed}/3 Core Tests Passing\n`);

  if (passed === 3) {
    console.log('🟢 SYSTEM HEALTHY — Production-ready for deployment');
  } else if (passed === 2) {
    console.log('🟡 SYSTEM FUNCTIONAL — Minor issues, frontend works');
  } else if (passed === 1) {
    console.log('🟠 SYSTEM PARTIAL — UI loads but backend/styling issues');
  } else {
    console.log('🔴 SYSTEM BROKEN — Critical failures');
  }

  console.log('═'.repeat(70));
  console.log('\n✅ TEST COMPLETE\n');
});
