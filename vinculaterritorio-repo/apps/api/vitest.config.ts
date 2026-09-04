import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@vt/contracts": resolve(__dirname, "../../packages/contracts/src/index.ts"),
      "@vt/auth": resolve(__dirname, "../../packages/auth/src/index.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: [
      "src/spec-acceptance.test.ts",
      "src/stress.test.ts",
      "src/boundary.test.ts",
      "src/platform-admin.test.ts",
      "src/admin-memberships.test.ts",
      "src/indicators.test.ts",
      "src/aceptacion.qa.test.ts",
      "src/documents.test.ts",
    ],
    // PG compartido: deshabilitar/habilitar persona en C-16 no puede correr
    // en paralelo con búsquedas R-2 de la misma fila.
    fileParallelism: false,
    // Carga .env antes de cualquier test
    setupFiles: ["src/test-setup.ts"],
  },
});
