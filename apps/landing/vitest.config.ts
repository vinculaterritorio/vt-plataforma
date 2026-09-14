import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Copia deliberada de la de `@vt/web`, con sus dos arreglos ya aprendidos:
 * `jsdom` + `.tsx` en `include` (con 'node' y solo `.test.ts`, cualquier prueba
 * de componente se ignoraba EN SILENCIO), y `esbuild.jsx: 'automatic'` para que
 * lo que se transforma de `@vt/ui` no emita `React.createElement` y reviente con
 * «React is not defined».
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  esbuild: { jsx: 'automatic' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
