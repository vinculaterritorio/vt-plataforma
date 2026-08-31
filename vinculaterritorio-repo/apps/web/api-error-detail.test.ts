import { test } from '@playwright/test';

test('API Error Detailed Diagnosis (1/1)', async ({ page, context }) => {
  console.log('\n' + '═'.repeat(70));
  console.log('API ERROR DIAGNOSIS — WHAT\'S BLOCKING THE BACKEND?');
  console.log('═'.repeat(70));

  await page.goto('http://localhost:3001');

  const diagnosis = await page.evaluate(async () => {
    const results: any = {};

    // Test 1: Direct HTTP GET
    console.log('\n1️⃣ Testing: GET /api/v1/session (no CORS)');
    try {
      const res = await fetch('http://localhost:3000/api/v1/session', {
        method: 'GET',
        mode: 'no-cors', // Bypass CORS check to see raw response
      });
      results.direct_fetch = {
        ok: res.ok,
        status: res.status,
        type: res.type,
      };
      console.log(`   Status: ${res.status}, Type: ${res.type}, OK: ${res.ok}`);
    } catch (err) {
      results.direct_fetch = { error: String(err) };
      console.log(`   ❌ Error: ${err}`);
    }

    // Test 2: OPTIONS preflight
    console.log('\n2️⃣ Testing: OPTIONS preflight request');
    try {
      const res = await fetch('http://localhost:3000/api/v1/session', {
        method: 'OPTIONS',
        headers: {
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'content-type',
        },
      });
      results.preflight = {
        status: res.status,
        headers: {
          'access-control-allow-origin': res.headers.get('access-control-allow-origin'),
          'access-control-allow-methods': res.headers.get('access-control-allow-methods'),
          'access-control-allow-headers': res.headers.get('access-control-allow-headers'),
        },
      };
      console.log(`   Status: ${res.status}`);
      console.log(`   CORS Headers: ${JSON.stringify(results.preflight.headers)}`);
    } catch (err) {
      results.preflight = { error: String(err) };
      console.log(`   ❌ Error: ${err}`);
    }

    // Test 3: With credentials
    console.log('\n3️⃣ Testing: GET with credentials');
    try {
      const res = await fetch('http://localhost:3000/api/v1/session', {
        method: 'GET',
        credentials: 'include',
      });
      results.with_credentials = {
        ok: res.ok,
        status: res.status,
      };
      console.log(`   Status: ${res.status}, OK: ${res.ok}`);
    } catch (err) {
      results.with_credentials = { error: String(err) };
      console.log(`   ❌ Error: ${err}`);
    }

    // Test 4: Check if port 3000 is actually a backend or frontend
    console.log('\n4️⃣ Testing: What service is on port 3000?');
    try {
      const res = await fetch('http://localhost:3000/', { mode: 'no-cors' });
      const html = await res.text();
      const isNextJs = html.includes('_next') || html.includes('Next.js');
      const isNestJs = html.includes('NestApplication') || html.includes('api/v1');

      results.port_3000_service = {
        status: res.status,
        is_nextjs: isNextJs,
        is_nestjs: isNestJs,
        content_length: html.length,
        first_200_chars: html.substring(0, 200),
      };
      console.log(`   Is NextJS: ${isNextJs}, Is NestJS: ${isNestJs}`);
      console.log(`   Content length: ${html.length} bytes`);
    } catch (err) {
      results.port_3000_service = { error: String(err) };
      console.log(`   ❌ Error: ${err}`);
    }

    return results;
  });

  console.log('\n' + '─'.repeat(70));
  console.log('DIAGNOSIS SUMMARY:\n');
  console.log(JSON.stringify(diagnosis, null, 2));

  console.log('\n' + '═'.repeat(70));
  console.log('CONCLUSION:\n');

  if (diagnosis.port_3000_service?.is_nextjs) {
    console.log('🟴 Port 3000 is serving Next.js, not NestJS backend!');
    console.log('   → Backend is NOT running on expected port');
    console.log('   → Both frontend + backend trying to run on same port');
  } else if (diagnosis.port_3000_service?.error) {
    console.log('❌ Port 3000 is not responding at all');
    console.log('   → Backend process crashed or not started');
  } else if (!diagnosis.preflight?.headers?.['access-control-allow-origin']) {
    console.log('⚠️  Port 3000 responds but CORS headers missing');
    console.log('   → Backend running but enableCors() not applied');
  } else {
    console.log('✅ Backend appears OK - issue may be elsewhere');
  }

  console.log('\n═'.repeat(70));
});
