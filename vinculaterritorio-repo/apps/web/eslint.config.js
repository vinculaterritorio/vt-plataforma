import js from '@eslint/js';
import securityPlugin from 'eslint-plugin-security';
import tsParser from '@typescript-eslint/parser';

export default [
  js.configs.recommended,
  securityPlugin.configs.recommended,
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        React: 'readonly',
        JSX: 'readonly',
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        fetch: 'readonly',
        FormData: 'readonly',
        File: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        RequestInit: 'readonly',
      },
    },
    rules: {
      'react/react-in-jsx-scope': 'off',
      'security/detect-non-literal-regexp': 'warn',
      'security/detect-unsafe-regex': 'error',
      'security/detect-child-process': 'warn',
      'security/detect-no-csrf-before-method-override': 'warn',
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-object-injection': 'off', // Too noisy
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    /**
     * `no-undef` APAGADO en TypeScript, y no por comodidad.
     *
     * La regla es de ESLint sobre JavaScript: no distingue una referencia de
     * valor de una POSICION DE TIPO. `boton as HTMLButtonElement` no ejecuta
     * nada —el tipo desaparece al compilar— y sin embargo la regla lo denuncia
     * como identificador no definido. La alternativa era ir ampliando a mano la
     * lista de globals del navegador de abajo cada vez que alguien usa un tipo
     * del DOM nuevo, que es lo que paso: ocho errores de golpe con
     * HTMLElement, HTMLInputElement y HTMLButtonElement al cerrar dos modulos.
     * Una lista escrita a mano mide la lista.
     *
     * No se pierde la comprobacion: quien caza de verdad un identificador que no
     * existe es `tsc --noEmit`, que corre en la misma puerta y entiende los dos
     * espacios de nombres. Es la recomendacion de typescript-eslint.
     *
     * (Lo limpio seria `globals.browser` del paquete `globals`, que ya esta en
     * el almacen de pnpm; anadirlo como dependencia exige pnpm 9.12.0 y esta
     * maquina tiene 9.0.0.)
     */
    files: ['**/*.ts', '**/*.tsx'],
    rules: { 'no-undef': 'off' },
  },
  {
    // Los tests corren en Node, no en el navegador: leen archivos del propio
    // repositorio para contrastar lo que el frontend asume contra lo que el API
    // y las migraciones dicen de verdad. `process` ahi no es una fuga al
    // cliente; el bundle de Next nunca incluye estos archivos.
    files: ['**/*.test.ts', '**/*.test.tsx', 'vitest.config.ts', 'vitest.setup.ts'],
    languageOptions: {
      globals: {
        process: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
      },
    },
  },
];
