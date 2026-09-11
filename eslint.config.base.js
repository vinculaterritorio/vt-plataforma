/**
 * La base de lint que comparten los paquetes de TypeScript del monorepo.
 *
 * Existe desde el 06-09-2026, cuando se descubrió que el lint miraba sólo
 * `apps/web/src`: `apps/web/e2e` —de donde sale toda la evidencia de
 * navegador—, `apps/api` entero y los tres paquetes de `packages/` no los
 * miraba nadie. Al encender el primero apareció un control de seguridad que no
 * podía fallar (ver `ESTADO_MEDIDO`, tercera parte del 06-09).
 *
 * ─── Las dos reglas base que van apagadas, y por qué ────────────────────────
 *
 * `no-undef` y `no-unused-vars` son reglas de ESLint sobre JavaScript. Sobre
 * TypeScript denuncian tres cosas que no son errores:
 *
 *   - Una POSICIÓN DE TIPO: `boton as HTMLButtonElement` no ejecuta nada —el
 *     tipo desaparece al compilar— y `no-undef` lo llama identificador
 *     inexistente.
 *   - El nombre de un parámetro dentro de un TIPO de función
 *     (`type Canje = (parametros: {...}) => ...`). Es documentación.
 *   - Las propiedades de constructor de NestJS
 *     (`constructor(private readonly deps: Deps) {}`), que la inyección usa vía
 *     `this.deps`.
 *
 * Medido: la configuración del front sobre `apps/api/src` daba 105 problemas y
 * 93 eran de ese tipo. Con `@typescript-eslint/no-unused-vars`, 17. Ese ruido
 * es exactamente la razón por la que un control no se enciende nunca.
 *
 * No se pierde comprobación: quien caza de verdad un identificador que no
 * existe es `tsc --noEmit`, que corre en la misma puerta.
 */
import js from '@eslint/js';
import securityPlugin from 'eslint-plugin-security';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

/** Lo que hay en Node y no en el navegador. */
export const globalesDeNode = {
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  fetch: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  __dirname: 'readonly',
  AbortController: 'readonly',
};

export default [
  js.configs.recommended,
  securityPlugin.configs.recommended,
  {
    ignores: ['dist/**', 'node_modules/**', '.next/**'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    },
    plugins: { '@typescript-eslint': tsPlugin },
    rules: {
      'no-undef': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          /*
           * `const { status, ...contexto } = fila` es la forma de QUITAR un
           * campo, y el nombre del campo que se quita es la documentación de
           * qué se está quitando. Renombrarlo a `_status` para callar la regla
           * empeoraría el código: diría menos.
           */
          ignoreRestSiblings: true,
        },
      ],
      'security/detect-object-injection': 'off', // Demasiado ruidoso.
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-non-literal-regexp': 'warn',
      'security/detect-unsafe-regex': 'error',
    },
  },
];
