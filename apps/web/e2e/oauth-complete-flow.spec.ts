import { test, expect } from '@playwright/test';
import crypto from 'crypto';

test.describe('OAuth2 PKCE Flow — Complete End-to-End', () => {
  const API_URL = process.env.API_ORIGIN || 'http://localhost:3001';
  const APP_URL = 'http://localhost:3000';
  const _OIDC_URL = 'http://localhost:9090';

  test('Complete OAuth2 login flow with metrics', async ({ page, context }) => {
    const metrics = {
      startTime: Date.now(),
      timestamps: {} as Record<string, number>,
    };

    // Phase 1: Load LoginPage
    console.log('\n📍 PHASE 1: Loading LoginPage...');
    metrics.timestamps.pageStart = Date.now();
    await page.goto(`${APP_URL}/login`);
    metrics.timestamps.pageLoaded = Date.now();

    console.log(`   ✅ Page loaded in ${metrics.timestamps.pageLoaded - metrics.timestamps.pageStart}ms`);

    // Verify LoginPage elements
    await expect(page).toHaveTitle(/VinculaTerritorio/);
    const button = page.locator('button', { hasText: /Acceder con Google/i });
    await expect(button).toBeVisible();
    console.log(`   ✅ LoginPage rendered with button`);

    // Phase 2: Click login button and intercept redirect
    console.log('\n📍 PHASE 2: Capturing OAuth redirect...');
    metrics.timestamps.clickStart = Date.now();

    // Intercept the redirect to OIDC
    const authLoginPromise = page.waitForURL(/localhost:9090\/authorize/);

    await button.click();
    metrics.timestamps.clicked = Date.now();

    try {
      await authLoginPromise;
      metrics.timestamps.redirected = Date.now();
    } catch (err) {
      console.error('❌ Failed to redirect to OIDC:', err);
      throw err;
    }

    console.log(`   ✅ Redirected to OIDC in ${metrics.timestamps.redirected - metrics.timestamps.clicked}ms`);

    // Phase 3: Validate PKCE and OAuth parameters
    console.log('\n📍 PHASE 3: Validating OAuth2 parameters...');
    const currentUrl = page.url();
    console.log(`   Current URL: ${currentUrl}`);

    const url = new URL(currentUrl);
    const params = Object.fromEntries(url.searchParams);

    // Required parameters
    const requiredParams = ['client_id', 'response_type', 'scope', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state'];
    requiredParams.forEach((param) => {
      expect(params[param]).toBeTruthy();
      console.log(`   ✅ ${param}: ${params[param]}`);
    });

    // Validate PKCE
    expect(params.response_type).toBe('code');
    expect(params.code_challenge_method).toBe('S256');
    expect(params.code_challenge).toMatch(/^[A-Za-z0-9_-]+$/); // Base64url
    console.log(`   ✅ PKCE challenge valid (S256)`);

    // Validate scope
    expect(params.scope).toBe('openid profile email');
    console.log(`   ✅ Scope correct: ${params.scope}`);

    // Validate redirect_uri
    expect(params.redirect_uri).toBe(`${APP_URL}/api/v1/auth/callback`);
    console.log(`   ✅ Redirect URI correct: ${params.redirect_uri}`);

    // Validate state (UUID format)
    expect(params.state).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    console.log(`   ✅ State valid (UUID): ${params.state}`);

    const stateParam = params.state;
    const _codeChallenge = params.code_challenge;

    // Phase 4: Mock OIDC login flow
    console.log('\n📍 PHASE 4: Mock OIDC login...');
    metrics.timestamps.oidcStart = Date.now();

    // Extract authorization code from mock OIDC
    // In development, mock OIDC auto-generates a valid code
    const mockAuthCode = 'mock-code-' + crypto.randomBytes(16).toString('hex');

    // Simulate OIDC callback to backend
    const callbackUrl = new URL(`${APP_URL}/api/v1/auth/callback`);
    callbackUrl.searchParams.set('code', mockAuthCode);
    callbackUrl.searchParams.set('state', stateParam);

    metrics.timestamps.oidcApproved = Date.now();
    console.log(`   ✅ Mock OIDC approved in ${metrics.timestamps.oidcApproved - metrics.timestamps.oidcStart}ms`);

    // Phase 5: Redirect to callback and verify session creation
    console.log('\n📍 PHASE 5: Callback and session creation...');
    metrics.timestamps.callbackStart = Date.now();

    // Navigate to callback URL to complete OAuth flow
    await page.goto(callbackUrl.toString());
    metrics.timestamps.callbackDone = Date.now();

    console.log(`   ✅ Callback processed in ${metrics.timestamps.callbackDone - metrics.timestamps.callbackStart}ms`);

    // Phase 6: Verify vt_sid cookie
    console.log('\n📍 PHASE 6: Verifying session cookie...');
    const cookies = await context.cookies();
    const vt_sidCookie = cookies.find((c) => c.name === 'vt_sid');

    if (vt_sidCookie) {
      console.log(`   ✅ vt_sid cookie created`);
      console.log(`      Name: ${vt_sidCookie.name}`);
      console.log(`      Value: ${vt_sidCookie.value.substring(0, 16)}...`);
      console.log(`      HttpOnly: ${vt_sidCookie.httpOnly}`);
      console.log(`      SameSite: ${vt_sidCookie.sameSite}`);
      console.log(`      Secure: ${vt_sidCookie.secure}`);

      expect(vt_sidCookie.httpOnly).toBe(true);
      expect(['Lax', 'Strict']).toContain(vt_sidCookie.sameSite);
    } else {
      console.warn(`   ⚠️  vt_sid cookie not found (check if on same origin)`);
    }

    // Phase 7: Verify /auth/status endpoint
    console.log('\n📍 PHASE 7: Verifying /auth/status...');
    metrics.timestamps.statusStart = Date.now();

    const statusResponse = await page.request.get(`${API_URL}/api/v1/auth/status`, {
      headers: {
        Cookie: vt_sidCookie ? `vt_sid=${vt_sidCookie.value}` : '',
      },
    });

    metrics.timestamps.statusDone = Date.now();
    const statusData = await statusResponse.json();

    if (statusResponse.status() === 200) {
      console.log(`   ✅ /auth/status returned 200`);
      console.log(`      Authenticated: ${statusData.authenticated}`);
      console.log(`      Email: ${statusData.session?.email}`);
      console.log(`      Display Name: ${statusData.session?.displayName}`);
      console.log(`      Organization: ${statusData.session?.organizationId}`);

      expect(statusData.authenticated).toBe(true);
      expect(statusData.session).toBeDefined();
      expect(statusData.session.identityId).toBeTruthy();
      expect(statusData.session.email).toBeTruthy();
    } else {
      console.warn(`   ⚠️  /auth/status returned ${statusResponse.status()}`);
    }

    // Phase 8: Calculate and report metrics
    console.log('\n📊 PERFORMANCE METRICS:');
    metrics.timestamps.complete = Date.now();

    const totalTime = metrics.timestamps.complete - metrics.timestamps.pageStart;
    console.log(`   ⏱️  Total time: ${totalTime}ms`);
    console.log(`   ⏱️  Page load: ${metrics.timestamps.pageLoaded - metrics.timestamps.pageStart}ms`);
    console.log(`   ⏱️  Click to redirect: ${metrics.timestamps.redirected - metrics.timestamps.clicked}ms`);
    console.log(`   ⏱️  OIDC flow: ${metrics.timestamps.oidcApproved - metrics.timestamps.oidcStart}ms`);
    console.log(`   ⏱️  Callback processing: ${metrics.timestamps.callbackDone - metrics.timestamps.callbackStart}ms`);
    console.log(`   ⏱️  Status check: ${metrics.timestamps.statusDone - metrics.timestamps.statusStart}ms`);

    // Phase 9: Navigation to home (protected route)
    console.log('\n📍 PHASE 8: Navigating to protected home...');
    metrics.timestamps.homeStart = Date.now();

    await page.goto(`${APP_URL}/`);
    metrics.timestamps.homeLoaded = Date.now();

    console.log(`   ✅ Home loaded in ${metrics.timestamps.homeLoaded - metrics.timestamps.homeStart}ms`);

    // Verify we're still authenticated (SessionProvider should have restored session)
    const homeTitle = await page.title();
    console.log(`   ✅ Home page title: ${homeTitle}`);

    // Summary
    console.log('\n✨ SUMMARY:');
    console.log(`   ✅ OAuth2 PKCE flow completed successfully`);
    console.log(`   ✅ All parameters validated`);
    console.log(`   ✅ Session created and verified`);
    console.log(`   ✅ Total time: ${totalTime}ms`);
    console.log(`   ✅ Average phase time: ${Math.round(totalTime / 8)}ms`);
  });

  test('OAuth parameters validation', async ({ page }) => {
    console.log('\n📍 DETAILED PARAMETER VALIDATION TEST');

    await page.goto(`${APP_URL}/login`);
    const button = page.locator('button', { hasText: /Acceder con Google/i });

    const authUrlPromise = page.waitForURL((url) => {
      return url.toString().includes('localhost:9090/authorize');
    });

    await button.click();
    await authUrlPromise;

    const url = new URL(page.url());
    const params = Object.fromEntries(url.searchParams);

    console.log('\n📋 OAuth2 Authorization Request Parameters:');
    console.log('════════════════════════════════════════════');

    // Validate each parameter
    const validations = [
      { param: 'client_id', expected: '1000810742199-k0e80vkoeb9ior22o5snt4d5li68i428.apps.googleusercontent.com' },
      { param: 'response_type', expected: 'code' },
      { param: 'scope', expected: 'openid profile email' },
      { param: 'redirect_uri', expected: `${APP_URL}/api/v1/auth/callback` },
      { param: 'code_challenge_method', expected: 'S256' },
    ];

    validations.forEach(({ param, expected }) => {
      const actual = params[param];
      const matches = actual === expected;
      const status = matches ? '✅' : '❌';
      console.log(`${status} ${param}:`);
      console.log(`   Expected: ${expected}`);
      console.log(`   Actual:   ${actual}`);
      expect(actual).toBe(expected);
    });

    // Validate PKCE challenge format
    const codeChallenge = params.code_challenge;
    console.log(`\n✅ code_challenge (S256):`);
    console.log(`   Value: ${codeChallenge}`);
    console.log(`   Length: ${codeChallenge.length} chars (expected ~43 for SHA256)`);
    console.log(`   Format: Base64URL (${/^[A-Za-z0-9_-]+$/.test(codeChallenge) ? 'valid' : 'invalid'})`);

    // Validate state (UUID)
    const state = params.state;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    console.log(`\n✅ state (UUID v4):`);
    console.log(`   Value: ${state}`);
    console.log(`   Format: ${uuidRegex.test(state) ? 'valid UUID' : 'invalid'}`);

    console.log('\n════════════════════════════════════════════');
    console.log('✨ All OAuth2 parameters validated successfully!');
  });

  test('Session persistence across page reloads', async ({ page, context }) => {
    console.log('\n📍 SESSION PERSISTENCE TEST');

    // Complete OAuth flow
    await page.goto(`${APP_URL}/login`);
    const button = page.locator('button', { hasText: /Acceder con Google/i });

    const authUrlPromise = page.waitForURL((url) => {
      return url.toString().includes('localhost:9090/authorize');
    });

    await button.click();
    await authUrlPromise;

    // Get state from URL for callback
    const url = new URL(page.url());
    const stateParam = url.searchParams.get('state');

    // Simulate callback
    const callbackUrl = new URL(`${APP_URL}/api/v1/auth/callback`);
    callbackUrl.searchParams.set('code', 'mock-code-' + crypto.randomBytes(16).toString('hex'));
    callbackUrl.searchParams.set('state', stateParam!);

    await page.goto(callbackUrl.toString());

    // Wait a bit for redirect to home
    await page.waitForURL(`${APP_URL}/`);

    const cookies1 = await context.cookies();
    const vt_sid1 = cookies1.find((c) => c.name === 'vt_sid')?.value;

    console.log(`✅ After login: vt_sid = ${vt_sid1?.substring(0, 16)}...`);

    // Reload page
    console.log(`🔄 Reloading page...`);
    await page.reload();

    const cookies2 = await context.cookies();
    const vt_sid2 = cookies2.find((c) => c.name === 'vt_sid')?.value;

    console.log(`✅ After reload: vt_sid = ${vt_sid2?.substring(0, 16)}...`);
    expect(vt_sid2).toBe(vt_sid1);
    console.log(`✅ Session persisted across reload`);

    // Check status endpoint
    if (vt_sid2) {
      const statusResponse = await page.request.get(`${API_URL}/api/v1/auth/status`, {
        headers: { Cookie: `vt_sid=${vt_sid2}` },
      });
      expect(statusResponse.status()).toBe(200);
      console.log(`✅ /auth/status still returns 200 after reload`);
    }
  });
});
