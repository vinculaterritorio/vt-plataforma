/**
 * Lint de `@vt/auth`: la sesión, el pool y el contexto de tenant. Sin guion
 * hasta el 06-09-2026, como el resto de `packages/`.
 *
 * Las reglas están en `eslint.config.base.js`, en la raíz.
 */
import base, { globalesDeNode } from '../../eslint.config.base.js';

export default [
  ...base,
  {
    files: ['**/*.ts'],
    languageOptions: { globals: globalesDeNode },
  },
];
