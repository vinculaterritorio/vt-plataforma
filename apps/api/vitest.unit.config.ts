import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

/**
 * Subconjunto de UNIDAD: no abre PostgreSQL ni levanta NestJS. Sirve para
 * iterar sin base y como primer job de CI. La verdad del sistema la da la
 * suite completa (vitest.config.ts), que sí exige la base con RLS.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@vt/contracts": resolve(__dirname, "../../packages/contracts/src/index.ts"),
      "@vt/auth": resolve(__dirname, "../../packages/auth/src/index.ts"),
    },
  },
  test: {
    include: [
      "src/modules/ai/ai.test.ts",
      "src/modules/ai/structure.adapter.test.ts",
      "src/modules/needs/need.service.test.ts",
      "src/app.test.ts",
      // Estática: lee el contrato y nada más (#316).
      "src/contrato-identificador-y-sesion.test.ts",
    ],
  },
});
