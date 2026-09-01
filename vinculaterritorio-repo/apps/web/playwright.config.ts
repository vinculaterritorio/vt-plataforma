import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

/**
 * T-QA: un solo spec de aceptación (Chromium). Los e2e org-andes / 400 / {total,needs}
 * quedan fuera del run (testMatch). P-21 no se decide: Playwright ya presente.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/vs01-aceptacion.spec.ts",
  testIgnore: [
    "**/oauth-*.spec.ts",
    "**/needs-list.spec.ts",
    "**/context-switch.spec.ts",
  ],
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: "msedge" },
    },
  ],
  webServer: [
    {
      command: "pnpm exec tsx src/main.ts",
      cwd: path.join(__dirname, "../api"),
      port: 3001,
      reuseExistingServer: true,
      timeout: 120_000,
      env: {
        ...process.env,
        PORT: "3001",
        NODE_ENV: "development",
        AUTH0_DOMAIN: "http://127.0.0.1:9090",
        AUTH0_CLIENT_ID: "vt-local-dev",
        AUTH0_CLIENT_SECRET: "vt-local-dev-secret",
        OIDC_REDIRECT_URI: "http://localhost:3001/api/v1/auth/callback",
        VT_AI_PROVIDER: "mock",
      },
    },
    {
      command: "npx next dev -p 3000",
      cwd: __dirname,
      port: 3000,
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
