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
  /*
   * JSX automatico para TODO lo que se transforma, no solo para lo de aqui.
   *
   * Sin esto, esbuild lee el `jsx: "react-jsx"` del tsconfig de esta aplicacion
   * —que solo alcanza a sus propios archivos— y a los de OTRO paquete les aplica
   * el transform clasico, que emite `React.createElement`. Resultado medido el
   * 11-09-2026: cualquier prueba que renderice un componente de `@vt/ui` revienta
   * con «React is not defined» en `packages/ui/src/components/dialog/dialog.tsx`,
   * porque ese archivo importa `react` por nombres y no por defecto.
   *
   * Por eso las pantallas que usan `Dialog` —AddMembershipModal, la de
   * membresias, SubstituteMembership— no tenian NINGUNA prueba de componente. No
   * era una decision: era que no se podia.
   *
   * `packages/ui` resuelve lo mismo con `plugins: [react()]`, pero
   * `@vitejs/plugin-react` no es dependencia de esta aplicacion y anadirla
   * tocaria el candado que el gate instala con `--frozen-lockfile`. Esto hace lo
   * mismo sin dependencia nueva.
   */
  esbuild: { jsx: 'automatic' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    /*
     * 15 s en vez del default de 5 s, y es por CONTENCIÓN, no por lentitud del
     * producto. La puerta corre `turbo run test` con los cuatro paquetes a la
     * vez (api, web, ui, contracts), cada uno con sus propios workers de vitest
     * peleándose la CPU. Medido el 15-09-2026: la prueba que renderiza 200
     * convenios en jsdom tarda ~310 ms aislada —tres corridas seguidas: 311,
     * 323, 309— y pasa de 5 000 ms bajo esa contención, tumbando la puerta dos
     * veces seguidas por un timeout que no dice nada del código. El default de
     * vitest asume ejecución sin vecinos; aquí sí los hay. Un cuelgue real sigue
     * fallando, sólo que a los 15 s en vez de a los 5. Mismo criterio que el
     * proyecto ya aceptó para `acunacion-de-pruebas-http` en el API.
     */
    testTimeout: 15000,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  },
});
