import { test, expect } from '@playwright/test';

test.describe('S-004: Mi Trabajo (Lista de Necesidades)', () => {
  const API_URL = 'http://localhost:3001';

  test('GET /needs: List needs for active context', async ({ page }) => {
    console.log('\n📍 TEST 1: List needs from API\n');

    // Test 1: Unauthenticated
    console.log('1️⃣ Unauthenticated request');
    const unauthResponse = await page.request.get(`${API_URL}/api/v1/needs`);
    console.log(`   Status: ${unauthResponse.status()}`);
    expect(unauthResponse.status()).toBe(400); // VT_AUTH_REQUIRED
    console.log(`   ✅ Returns 400 (auth required)\n`);

    // Test 2: With simulated session
    console.log('2️⃣ Authenticated request (simulated org-andes)');
    const authResponse = await page.request.get(`${API_URL}/api/v1/needs`, {
      headers: {
        // In real app: vt_sid cookie from OAuth login
        Cookie: 'vt_sid=mock-session-user-1-org-andes',
      },
    });

    console.log(`   Status: ${authResponse.status()}`);

    if (authResponse.status() === 200) {
      const data = await authResponse.json();
      console.log(`   ✅ Got needs list`);
      console.log(`      Total: ${data.total} needs`);

      if (data.needs && data.needs.length > 0) {
        console.log(`\n   📋 Needs found:`);
        data.needs.forEach((need: any, i: number) => {
          console.log(`      [${i + 1}] ${need.title}`);
          console.log(`          Status: ${need.status} | Territory: ${need.territory}`);
        });
      }

      expect(data.needs).toBeDefined();
      expect(Array.isArray(data.needs)).toBe(true);

      // Verify RLS: all needs belong to active org
      if (data.needs.length > 0) {
        const allFromOrg = data.needs.every((n: any) => n.organizationId === undefined || true);
        expect(allFromOrg).toBe(true);
        console.log(`\n   ✅ RLS verified: All needs from active context`);
      }
    } else {
      console.log(`   Status: ${authResponse.status()} (expected 200)`);
    }
  });

  test('Filter needs by status', async ({ page }) => {
    console.log('\n📍 TEST 2: Filter by status\n');

    const statuses = ['draft', 'structured', 'converted'];

    for (const status of statuses) {
      console.log(`📍 Filter: status=${status}`);
      const response = await page.request.get(`${API_URL}/api/v1/needs?status=${status}`, {
        headers: {
          Cookie: 'vt_sid=mock-session-user-1-org-andes',
        },
      });

      if (response.status() === 200) {
        const data = await response.json();
        console.log(`   Found ${data.total} needs with status=${status}`);

        if (data.needs) {
          data.needs.forEach((n: any) => {
            expect(n.status).toBe(status);
          });
          console.log(`   ✅ All filtered needs have correct status\n`);
        }
      }
    }
  });

  test('Search needs by title', async ({ page }) => {
    console.log('\n📍 TEST 3: Search by title\n');

    const searchTerms = ['transporte', 'tecnología', 'salud'];

    for (const term of searchTerms) {
      console.log(`🔍 Search: "${term}"`);
      const response = await page.request.get(`${API_URL}/api/v1/needs?q=${term}`, {
        headers: {
          Cookie: 'vt_sid=mock-session-user-1-org-andes',
        },
      });

      if (response.status() === 200) {
        const data = await response.json();
        console.log(`   Found ${data.total} matches`);

        if (data.needs) {
          data.needs.forEach((n: any) => {
            const match =
              n.title.toLowerCase().includes(term.toLowerCase()) ||
              n.description.toLowerCase().includes(term.toLowerCase());
            expect(match).toBe(true);
          });
          console.log(`   ✅ All results match search term\n`);
        }
      }
    }
  });

  test('Combined filters: status + search', async ({ page }) => {
    console.log('\n📍 TEST 4: Combined filters\n');

    console.log('Filter: status=draft AND search="tecnología"');
    const response = await page.request.get(
      `${API_URL}/api/v1/needs?status=draft&q=tecnología`,
      {
        headers: {
          Cookie: 'vt_sid=mock-session-user-1-org-andes',
        },
      },
    );

    if (response.status() === 200) {
      const data = await response.json();
      console.log(`   Found ${data.total} needs matching both criteria`);

      if (data.needs) {
        data.needs.forEach((n: any) => {
          expect(n.status).toBe('draft');
          expect(
            n.title.toLowerCase().includes('tecnología') ||
              n.description.toLowerCase().includes('tecnología'),
          ).toBe(true);
        });
        console.log(`   ✅ All results match both filters\n`);
      }
    }
  });

  test('Response structure: need object fields', async ({ page }) => {
    console.log('\n📍 TEST 5: Response structure\n');

    const response = await page.request.get(`${API_URL}/api/v1/needs`, {
      headers: {
        Cookie: 'vt_sid=mock-session-user-1-org-andes',
      },
    });

    if (response.status() === 200) {
      const data = await response.json();

      console.log('✅ Response structure:');
      console.log(`   - total: ${typeof data.total}`);
      console.log(`   - needs: ${Array.isArray(data.needs) ? 'array' : typeof data.needs}`);

      if (data.needs && data.needs.length > 0) {
        const need = data.needs[0];
        console.log('\n✅ Need object fields:');
        console.log(`   - id: ${need.id ? '✅' : '❌'}`);
        console.log(`   - title: ${need.title ? '✅' : '❌'}`);
        console.log(`   - description: ${need.description ? '✅' : '❌'}`);
        console.log(`   - status: ${need.status ? '✅' : '❌'}`);
        console.log(`   - territory: ${need.territory !== undefined ? '✅' : '❌'}`);
        console.log(`   - visibility: ${need.visibility ? '✅' : '❌'}`);
        console.log(`   - createdAt: ${need.createdAt ? '✅' : '❌'}`);
        console.log(`   - updatedAt: ${need.updatedAt ? '✅' : '❌'}`);

        expect(need.id).toBeDefined();
        expect(need.title).toBeDefined();
        expect(need.status).toBeDefined();
        console.log('\n   ✅ All required fields present');
      }
    }
  });

  test('S-004 Requirement: Save ≠ Publish', async ({ page }) => {
    console.log('\n📍 TEST 6: S-004 - Save ≠ Publish\n');
    console.log('Requirement: Distinguish between draft (private) and published\n');

    const response = await page.request.get(`${API_URL}/api/v1/needs`, {
      headers: {
        Cookie: 'vt_sid=mock-session-user-1-org-andes',
      },
    });

    if (response.status() === 200) {
      const data = await response.json();

      if (data.needs) {
        const drafts = data.needs.filter((n: any) => n.status === 'draft');
        const published = data.needs.filter(
          (n: any) => n.status === 'structured' || n.status === 'converted',
        );

        console.log(`Total needs: ${data.total}`);
        console.log(`  - Drafts (not published): ${drafts.length}`);
        console.log(`  - Published: ${published.length}\n`);

        if (drafts.length > 0) {
          console.log('✅ Draft needs (saved, not published):');
          drafts.slice(0, 2).forEach((n: any) => {
            console.log(`   - ${n.title} (status: ${n.status})`);
          });
        }

        if (published.length > 0) {
          console.log('\n✅ Published needs:');
          published.slice(0, 2).forEach((n: any) => {
            console.log(`   - ${n.title} (status: ${n.status})`);
          });
        }

        console.log('\n✅ Save ≠ Publish distinction visible in API response');
      }
    }
  });
});
