import { test } from '@playwright/test';

test('CORS & Backend Diagnostic (1/1)', async ({ page }) => {
  console.log('\n' + '='.repeat(60));
  console.log('CORS & BACKEND DIAGNOSTIC');
  console.log('='.repeat(60));

  // Test 1: Direct fetch to backend
  console.log('\n📍 Test 1: Direct fetch to /api/v1/session');
  try {
    const response = await fetch('http://localhost:3000/api/v1/session', {
      method: 'GET',
      credentials: 'include',
    });
    console.log(`Status: ${response.status}`);
    console.log(`Headers:`);
    Array.from(response.headers.entries()).forEach(([k, v]) => {
      if (k.toLowerCase().includes('access-control') || k.toLowerCase().includes('cors')) {
        console.log(`  ✅ ${k}: ${v}`);
      }
    });

    const allHeaders = Array.from(response.headers.entries());
    const corsHeaders = allHeaders.filter(([k]) => k.toLowerCase().includes('access-control'));
    if (corsHeaders.length === 0) {
      console.log('❌ NO CORS HEADERS FOUND');
    }
  } catch (err) {
    console.log(`❌ Error: ${err}`);
  }

  // Test 2: Fetch via page context (browser)
  console.log('\n📍 Test 2: Fetch via browser from http://localhost:3001');
  await page.goto('http://localhost:3001');

  const browserFetch = await page.evaluate(async () => {
    try {
      const response = await fetch('http://localhost:3000/api/v1/session', {
        credentials: 'include',
      });
      return {
        status: response.status,
        corsHeader: response.headers.get('access-control-allow-origin'),
        allHeaders: Object.fromEntries(Array.from(response.headers.entries())),
      };
    } catch (err) {
      return { error: String(err) };
    }
  });

  console.log('Browser Fetch Result:');
  if ('error' in browserFetch) {
    console.log(`  ❌ Error: ${browserFetch.error}`);
  } else {
    console.log(`  Status: ${browserFetch.status}`);
    console.log(`  CORS Header: ${browserFetch.corsHeader || '❌ MISSING'}`);
  }

  // Test 3: OPTIONS preflight
  console.log('\n📍 Test 3: OPTIONS preflight request');
  try {
    const preflight = await fetch('http://localhost:3000/api/v1/session', {
      method: 'OPTIONS',
    });
    console.log(`Preflight Status: ${preflight.status}`);
    console.log(`Preflight Headers:`);
    Array.from(preflight.headers.entries())
      .filter(([k]) => k.toLowerCase().includes('access-control'))
      .forEach(([k, v]) => {
        console.log(`  ${k}: ${v}`);
      });
  } catch (err) {
    console.log(`❌ Preflight Error: ${err}`);
  }

  // Test 4: Check Next.js asset loading
  console.log('\n📍 Test 4: Next.js static asset loading');
  const assetTest = await page.evaluate(async () => {
    const assets = [
      '/_next/static/css/d116526fa662aa7b.css',
      '/_next/static/chunks/webpack-490299030e8b1a33.js',
    ];

    const results = await Promise.all(
      assets.map(async (asset) => {
        try {
          const response = await fetch(`http://localhost:3001${asset}`);
          return { asset, status: response.status };
        } catch {
          return { asset, status: 'error' };
        }
      })
    );

    return results;
  });

  console.log('Asset Status:');
  assetTest.forEach(({ asset, status }) => {
    const indicator = status === 200 ? '✅' : '❌';
    console.log(`  ${indicator} ${asset}: ${status}`);
  });

  console.log('\n' + '='.repeat(60));
});
