import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * `environment: 'jsdom'` e `include` con `.tsx` son un arreglo, no una
 * preferencia. Antes decia 'node' y solo recogia `.test.ts`, asi que
 * @testing-library/react —que estaba declarado como dependencia— no podia
 * ejecutar ni un test: cualquier `.test.tsx` que alguien escribiera se
 * ignoraba en silencio y la suite seguia en verde. El frontend entero tenia
 * 13 tests, todos de mapas de etiquetas.
 *
 * Y el `exclude` del smoke test se ha quitado. Excluir archivos de test de la
 * configuracion es exactamente el mecanismo por el que en el API se perdieron
 * cuatro funcionalidades sin que nadie se enterara (commit 7aadfd4): la suite
 * no puede avisar de lo que no ejecuta.
 */
export default defineConfig({
  // El alias `@/` lo resolvia solo Next; vitest no lo conocia, asi que un test
  // que importara como importa el codigo de produccion no arrancaba.
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  },
});
