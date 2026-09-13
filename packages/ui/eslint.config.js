/**
 * Lint de `@vt/ui`, el sistema de diseño. Sin guion hasta el 06-09-2026, y con
 * una trampa propia: es el único paquete de `packages/` escrito en `.tsx`, así
 * que una configuración que sólo mire `.ts` deja fuera 17 de sus 20 archivos y
 * canta cero problemas sin haber mirado nada.
 *
 * Las reglas están en `eslint.config.base.js`, en la raíz.
 */
import base from '../../eslint.config.base.js';

export default [
  ...base,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        HTMLElement: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLButtonElement: 'readonly',
        HTMLDialogElement: 'readonly',
        HTMLSelectElement: 'readonly',
        HTMLTextAreaElement: 'readonly',
        React: 'readonly',
        JSX: 'readonly',
      },
    },
  },
];
