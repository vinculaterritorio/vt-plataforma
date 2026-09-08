/**
 * Lint del API. No existía hasta el 06-09-2026: `apps/api` es el paquete más
 * grande del monorepo —los guardas de política, el ciclo de sesión, los
 * servicios de los trece módulos— y no tenía guion de `lint`, así que la puerta
 * de verificación pasaba sin mirarlo ni una vez.
 *
 * Las reglas y el porqué de cada una están en `eslint.config.base.js`, en la
 * raíz. Aquí sólo se añade lo propio: los globales de Node y qué se ignora.
 */
import base, { globalesDeNode } from '../../eslint.config.base.js';

export default [
  ...base,
  {
    // `src/demo/` es el prototipo conectado, anterior al producto.
    ignores: ['src/demo/**'],
  },
  {
    files: ['**/*.ts'],
    languageOptions: { globals: globalesDeNode },
  },
];
