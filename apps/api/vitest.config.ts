import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

/**
 * Suite COMPLETA de la API: unidad + HTTP real (NestJS efímera + fetch) + PostgreSQL
 * real (vt_dev :55432 con RLS y el corpus Ñuble/Biobío de db/seed-dev.sql).
 * Es la puerta que exige PROMPT_CONCILIO («pnpm --dir apps/api test»).
 * Sin PostgreSQL usa `pnpm test:unit` (vitest.unit.config.ts).
 */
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
    testTimeout: 60_000,
    hookTimeout: 60_000,
    setupFiles: ["src/test-setup.ts"],
  },
});
