import { defineConfig, devices } from '@playwright/test';

// Existing real web/API/PostgreSQL only. No server or network mocks.
export default defineConfig({
  testDir: './e2e', testMatch: '**/release-real.spec.ts', workers: 1,
  timeout: 90_000, expect: { timeout: 20_000 },
  reporter: [['list'], ['json', { outputFile: '../../../gobernanza/evidencia/release-20260906/browser-results.json' }]],
  outputDir: '../../../gobernanza/evidencia/release-20260906/browser',
  use: { baseURL: 'http://localhost:3000', screenshot: 'only-on-failure', ...devices['Desktop Chrome'], channel: 'msedge' },
});
