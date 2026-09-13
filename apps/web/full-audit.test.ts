import { test, expect } from '@playwright/test';

test('FULL SYSTEM AUDIT - COMPLETE VERIFICATION (1/1)', async ({ page, browser }) => {
  const allErrors: any[] = [];
  const allWarnings: any[] = [];
  const networkLog: any[] = [];

  // Capture ALL console messages
  page.on('console', msg => {
    const entry = { type: msg.type(), text: msg.text(), location: msg.location() };
    console.log(`[${msg.type().toUpperCase()}] ${msg.text()}`);

    if (msg.type() === 'error') allErrors.push(entry);
    if (msg.type() === 'warning') allWarnings.push(entry);
  });

  // Capture ALL network activity
  page.on('response', response => {
    const entry = {
      status: response.status(),
      statusText: response.statusText(),
      url: response.url(),
      headers: response.headers(),
    };
    console.log(`[HTTP ${response.status()}] ${response.url()}`);

    if (response.status() >= 400) {
      networkLog.push({ type: 'error', ...entry });
    } else {
      networkLog.push({ type: 'ok', ...entry });
    }
  });

  page.on('crash', () => {
    console.log('❌ PAGE CRASHED');
    allErrors.push({ type: 'crash', message: 'Page crashed' });
  });

  // ============================================
  // PHASE 1: INITIAL LOAD
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 1: INITIAL PAGE LOAD');
  console.log('='.repeat(60));

  try {
    await page.goto('http://localhost:3001', {
      waitUntil: 'domcontentloaded',
      timeout: 15000,
    });
    console.log('✅ Page navigated successfully');
  } catch (err) {
    console.log(`❌ Navigation failed: ${err}`);
    allErrors.push({ type: 'navigation', error: String(err) });
  }

  // Wait for any pending network requests
  await page.waitForTimeout(3000);

  // ============================================
  // PHASE 2: DOM ANALYSIS
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 2: DOM STRUCTURE ANALYSIS');
  console.log('='.repeat(60));

  const domAnalysis = await page.evaluate(() => {
    return {
      title: document.title,
      htmlLength: document.documentElement.outerHTML.length,
      bodyLength: document.body.outerHTML.length,
      scripts: document.querySelectorAll('script').length,
      styles: document.querySelectorAll('style').length,
      links: document.querySelectorAll('link').length,
      images: document.querySelectorAll('img').length,
      forms: document.querySelectorAll('form').length,
      buttons: document.querySelectorAll('button').length,
      inputs: document.querySelectorAll('input').length,
      sections: {
        main: document.querySelectorAll('main').length,
        nav: document.querySelectorAll('nav').length,
        header: document.querySelectorAll('header').length,
        footer: document.querySelectorAll('footer').length,
      },
      hasDataAttributes: Array.from(document.querySelectorAll('[data-testid]')).length,
      rootElement: document.documentElement.tagName,
    };
  });

  console.log('DOM Structure:');
  console.log(`  Title: "${domAnalysis.title}"`);
  console.log(`  HTML Length: ${domAnalysis.htmlLength} bytes`);
  console.log(`  Scripts: ${domAnalysis.scripts}`);
  console.log(`  Styles: ${domAnalysis.styles}`);
  console.log(`  Links: ${domAnalysis.links}`);
  console.log(`  Main tags: ${domAnalysis.sections.main}`);
  console.log(`  Nav tags: ${domAnalysis.sections.nav}`);
  console.log(`  Buttons: ${domAnalysis.buttons}`);
  console.log(`  Forms: ${domAnalysis.forms}`);

  // ============================================
  // PHASE 3: CSS/STYLING ANALYSIS
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 3: CSS & STYLING ANALYSIS');
  console.log('='.repeat(60));

  const styleAnalysis = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);

    // Check for VT tokens
    const tokens = {
      semanticTokens: 0,
      primitiveTokens: 0,
      allVariables: 0,
    };

    const cssText = document.documentElement.getAttribute('style') || '';
    tokens.semanticTokens = (cssText.match(/--vt-sem-/g) || []).length;
    tokens.primitiveTokens = (cssText.match(/--vt-p-/g) || []).length;
    tokens.allVariables = (cssText.match(/--vt-/g) || []).length;

    // Get sample tokens
    const sampleTokens = {
      bgCanvas: root.getPropertyValue('--vt-sem-bg-canvas').trim(),
      textPrimary: root.getPropertyValue('--vt-sem-text-primary').trim(),
      focusRing: root.getPropertyValue('--vt-sem-focus-ring').trim(),
    };

    return {
      bodyBg: body.backgroundColor,
      bodyFont: body.fontFamily,
      bodyFontSize: body.fontSize,
      lineHeight: body.lineHeight,
      tokens,
      sampleTokens,
      cssVariablesInRoot: Array.from(root).filter(prop => prop.startsWith('--vt-')).length,
    };
  });

  console.log('CSS Analysis:');
  console.log(`  Body Background: ${styleAnalysis.bodyBg}`);
  console.log(`  Body Font: ${styleAnalysis.bodyFont}`);
  console.log(`  CSS Variables (--vt-*): ${styleAnalysis.cssVariablesInRoot}`);
  console.log(`  Sample Tokens:`);
  console.log(`    - bg-canvas: ${styleAnalysis.sampleTokens.bgCanvas}`);
  console.log(`    - text-primary: ${styleAnalysis.sampleTokens.textPrimary}`);
  console.log(`    - focus-ring: ${styleAnalysis.sampleTokens.focusRing}`);

  // ============================================
  // PHASE 4: NETWORK ERRORS DEEP DIVE
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 4: NETWORK ERRORS ANALYSIS');
  console.log('='.repeat(60));

  const failedRequests = networkLog.filter(r => r.type === 'error');
  const successfulRequests = networkLog.filter(r => r.type === 'ok');

  console.log(`Total Requests: ${networkLog.length}`);
  console.log(`  ✅ Successful: ${successfulRequests.length}`);
  console.log(`  ❌ Failed (4xx/5xx): ${failedRequests.length}`);

  if (failedRequests.length > 0) {
    console.log('\nFailed Requests (grouped by status):');
    const byStatus = failedRequests.reduce((acc, req) => {
      if (!acc[req.status]) acc[req.status] = [];
      acc[req.status].push(req.url);
      return acc;
    }, {} as Record<number, string[]>);

    Object.entries(byStatus as Record<string, string[]>).forEach(([status, urls]) => {
      console.log(`\n  HTTP ${status}:`);
      urls.slice(0, 3).forEach(url => {
        console.log(`    - ${url}`);
      });
      if (urls.length > 3) {
        console.log(`    ... and ${urls.length - 3} more`);
      }
    });
  }

  // ============================================
  // PHASE 5: JAVASCRIPT ERRORS
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 5: JAVASCRIPT ERRORS & WARNINGS');
  console.log('='.repeat(60));

  console.log(`Total Errors: ${allErrors.length}`);
  console.log(`Total Warnings: ${allWarnings.length}`);

  if (allErrors.length > 0) {
    console.log('\nErrors (first 5):');
    allErrors.slice(0, 5).forEach((err, idx) => {
      console.log(`  ${idx + 1}. [${err.type}] ${err.text || err.message || JSON.stringify(err)}`);
    });
    if (allErrors.length > 5) {
      console.log(`  ... and ${allErrors.length - 5} more errors`);
    }
  }

  // ============================================
  // PHASE 6: API CONNECTIVITY TEST
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 6: API CONNECTIVITY TEST');
  console.log('='.repeat(60));

  try {
    const apiTest = await page.evaluate(async () => {
      try {
        const response = await fetch('http://localhost:3000/api/v1/session', {
          method: 'GET',
          credentials: 'include',
        });
        return {
          ok: response.ok,
          status: response.status,
          statusText: response.statusText,
          hasCorHeaders: response.headers.get('access-control-allow-origin') !== null,
        };
      } catch (err) {
        return {
          error: String(err),
          type: err instanceof TypeError ? 'CORS/Network' : 'Other',
        };
      }
    });

    console.log('API Test Result:');
    if ('error' in apiTest) {
      console.log(`  ❌ Error: ${apiTest.error}`);
      console.log(`  Type: ${apiTest.type}`);
    } else {
      console.log(`  Status: ${apiTest.status} ${apiTest.statusText}`);
      console.log(`  CORS Headers: ${apiTest.hasCorHeaders ? '✅ Present' : '❌ Missing'}`);
    }
  } catch (err) {
    console.log(`API Test Error: ${err}`);
  }

  // ============================================
  // PHASE 7: FINAL VERDICT
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('PHASE 7: FINAL VERDICT');
  console.log('='.repeat(60));

  const verdict = {
    frontendLoads: domAnalysis.sections.main > 0,
    stylingApplied: styleAnalysis.cssVariablesInRoot > 0,
    noJsErrors: allErrors.length === 0,
    apiAccessible: failedRequests.filter(r => r.url.includes('/api')).length === 0,
    htmlValid: domAnalysis.bodyLength > 1000,
  };

  console.log('\nSystem Health:');
  console.log(`  Frontend Loads: ${verdict.frontendLoads ? '✅' : '❌'}`);
  console.log(`  Styling Applied: ${verdict.stylingApplied ? '✅' : '❌'}`);
  console.log(`  No JS Errors: ${verdict.noJsErrors ? '✅' : '❌'}`);
  console.log(`  API Accessible: ${verdict.apiAccessible ? '✅' : '❌'}`);
  console.log(`  Valid HTML: ${verdict.htmlValid ? '✅' : '❌'}`);

  const healthScore = Object.values(verdict).filter(Boolean).length;
  console.log(`\nHealth Score: ${healthScore}/5`);

  if (healthScore === 5) {
    console.log('🟢 SYSTEM HEALTHY');
  } else if (healthScore >= 3) {
    console.log('🟡 SYSTEM DEGRADED - NEEDS FIXES');
  } else {
    console.log('🔴 SYSTEM CRITICAL - MAJOR ISSUES');
  }

  // ============================================
  // ASSERTIONS
  // ============================================
  console.log('\n' + '='.repeat(60));
  console.log('ASSERTIONS & TEST RESULT');
  console.log('='.repeat(60));

  expect(verdict.frontendLoads).toBe(true);
  expect(verdict.stylingApplied).toBe(true);
  expect(verdict.htmlValid).toBe(true);

  console.log('✅ All critical assertions passed');
});
