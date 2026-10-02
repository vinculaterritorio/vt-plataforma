import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
import { ENTORNO_IMPUESTO } from "./src/pruebas/entorno-impuesto";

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
    /*
     * Los mismos valores que impone `src/test-setup.ts` en la suite completa.
     * Ese fichero no se carga aquí a propósito: exige `DATABASE_URL`, y esta
     * configuración existe para correr sin base. Sin esto el subconjunto corría
     * con lo que trajera el shell: `ai.test.ts` daba 2 fallos de 59 sin
     * `AI_PROVIDER`. `test.env` PISA lo que venga del entorno (medido con
     * `AI_PROVIDER=gemini` en el shell), que es lo que hace falta: se imponen.
     */
    env: { ...ENTORNO_IMPUESTO },
    include: [
      "src/modules/ai/ai.test.ts",
      "src/modules/ai/structure.adapter.test.ts",
      "src/modules/needs/need.service.test.ts",
      "src/app.test.ts",
      // Estática: lee el contrato y nada más (#316).
      "src/contrato-identificador-y-sesion.test.ts",
      // Estática: lee el contrato y los tipos de la web como texto (#316).
      "src/contrato-tipos-de-la-web.test.ts",
    ],
  },
});
