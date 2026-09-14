import { defineConfig, devices } from '@playwright/test';

/**
 * Navegador para la portada pública, en aislamiento.
 *
 * Mucho más simple que el de `@vt/web` y por un motivo de fondo: la portada no
 * habla con el API. No hay sesión que acuñar, no hay base que sembrar, no hay
 * `globalSetup` que comprobar que el arnés y el servidor miran la misma base.
 * Un solo servidor y a medir.
 *
 * **Puerto 3100 a propósito**, no 3000. La plataforma ya ocupa el 3000 en
 * desarrollo, y en la arquitectura final (variante 3a) las dos se sirven bajo el
 * MISMO dominio con enrutado por ruta: `/` va a esta aplicación y el resto a la
 * plataforma. Mientras ese enrutado no exista, cada una escucha en su puerto y
 * esta configuración mide la portada sola.
 *
 * Cuando el enrutado esté puesto, merece la pena AÑADIR —no sustituir— una
 * corrida contra el sitio compuesto: esta prueba dice que la portada está bien
 * servida sola, y no dice nada sobre que el proxy la sirva en `/`.
 *
 * `testMatch` es una lista blanca explícita, igual que en la plataforma: un spec
 * que no aparezca aquí no corre, y eso tiene que ser una decisión escrita y no
 * un descuido.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['**/portada.spec.ts'],
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  /**
   * `reuseExistingServer: false` a propósito, y contra la costumbre.
   *
   * Reutilizar el servidor que ya escuche en el puerto mide el código que ESE
   * proceso levantó, no el del árbol de ahora. En este repositorio esa
   * comodidad ya costó una jornada: el arnés y el API miraban bases distintas y
   * nadie lo comprobaba. Aquí el precio de arrancar limpio son unos segundos, y
   * a cambio un puerto ocupado FALLA EN ALTO en vez de medir otra cosa en verde.
   */
  webServer: {
    command: 'npx next dev -p 3100',
    port: 3100,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
