import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

/**
 * T-QA: aceptación de VS-01 más el recorrido de todas las pantallas (Chromium).
 *
 * Los specs que no aparecen en `testMatch` no corren, y no es un descuido que
 * haya que arreglar deprisa: mandan `Cookie: vt_sid=mock-session-user-1`, un
 * valor que el almacén de sesiones rechaza por forma antes de mirar la tabla.
 * Respondían 401 y creían estar midiendo la pantalla. Se quedan fuera hasta que
 * se reescriban sobre `e2e/sesion.ts` —que acuña una sesión real— o se borren.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: ["**/vs01-aceptacion.spec.ts", "**/pantallas.spec.ts"],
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
        AI_PROVIDER: "mock",
      },
    },
    {
      command: "npx next dev -p 3000",
      cwd: __dirname,
      port: 3000,
      reuseExistingServer: true,
      timeout: 120_000,
      /**
       * Sin `API_ORIGIN` no hay reescritura de `/api/v1` y el front pide a su
       * propio origen, donde no hay nadie: cada pantalla sale vacía y parece un
       * problema de datos. La cookie es `SameSite=Lax`, así que llamar al 3001
       * desde el 3000 tampoco vale —no viajaría—.
       */
      env: { ...process.env, API_ORIGIN: "http://localhost:3001" },
    },
  ],
});
