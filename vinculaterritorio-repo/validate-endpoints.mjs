import { chromium } from 'playwright-core';

const BASE_URL = 'http://localhost:3000';
const API_URL = 'http://localhost:3001/api/v1';

async function validate() {
  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('REAL ENDPOINT VALIDATION WITH PLAYWRIGHT');
  console.log('═══════════════════════════════════════════════════════════\n');

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const results = [];
  const pageErrors = [];

  page.on('console', msg => {
    if (msg.type() === 'error') pageErrors.push(msg.text());
  });

  // Test UI routes
  const routes = [
    '/login', '/', '/needs', '/challenges', '/contexto', '/admin'
  ];

  console.log('UI ENDPOINTS:');
  for (const route of routes) {
    pageErrors.length = 0;
    try {
      const response = await page.goto(`${BASE_URL}${route}`, {
        waitUntil: 'load',
        timeout: 10000
      });

      const status = response.status();
      const passed = status === 200 && pageErrors.length === 0;

      console.log(`${passed ? '✓' : '✗'} ${route.padEnd(20)} ${status} ${pageErrors.length > 0 ? '(errors)' : ''}`);
      results.push({ route, status, passed });

    } catch (e) {
      console.log(`✗ ${route.padEnd(20)} ERROR: ${e.message.slice(0, 30)}`);
      results.push({ route, error: e.message, passed: false });
    }
  }

  // Test API endpoints
  console.log('\nAPI ENDPOINTS:');
  const apis = [
    '/auth/providers',
    '/session',
    '/contexts',
    '/needs'
  ];

  for (const api of apis) {
    try {
      const response = await page.request.get(`${API_URL}${api}`);
      const status = response.status();
      const passed = status >= 200 && status < 500;

      console.log(`${passed ? '✓' : '✗'} GET ${api.padEnd(25)} ${status}`);
      results.push({ api, status, passed });

    } catch (e) {
      console.log(`✗ GET ${api.padEnd(25)} ERROR`);
      results.push({ api, error: e.message, passed: false });
    }
  }

  const passed = results.filter(r => r.passed).length;
  console.log(`\n═══════════════════════════════════════════════════════════`);
  console.log(`TOTAL: ${passed}/${results.length} PASSED`);
  console.log(`═══════════════════════════════════════════════════════════\n`);

  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
}

validate().catch(err => {
  console.error('FATAL:', err);
  process.exit(1);
});
