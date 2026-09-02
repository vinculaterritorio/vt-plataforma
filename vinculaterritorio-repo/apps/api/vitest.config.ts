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
    // PG compartido: deshabilitar/habilitar persona en C-16 no puede correr
    // en paralelo con búsquedas R-2 de la misma fila.
    fileParallelism: false,
    // Carga .env antes de cualquier test
    setupFiles: ["src/test-setup.ts"],
  },
});
