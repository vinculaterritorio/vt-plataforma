/**
 * Lint del API. No existía hasta el 06-09-2026.
 *
 * `apps/api` es el paquete más grande del monorepo —los guardas de política, el
 * ciclo de sesión, los servicios de los trece módulos— y **no tenía guion de
 * lint**, así que la puerta de verificación pasaba sin mirarlo ni una vez. El
 * único `@vt/…:lint` que aparecía en su salida era el del front.
 *
 * ─── Por qué la regla de tipos y no la de JavaScript ────────────────────────
 *
 * Medido antes de escribir esto: pasar la configuración del front sobre
 * `apps/api/src` daba 105 problemas, y 93 eran `no-unused-vars`. Casi todos
 * FALSOS, y por la misma razón que ya obligó a apagar `no-undef` en
 * TypeScript: la regla es de ESLint sobre JavaScript y no entiende dos cosas
 * que este código usa en todas partes.
 *
 *   - El nombre de un parámetro dentro de un TIPO de función
 *     (`type CanjeDeCodigo = (parametros: {...}) => ...`). No se ejecuta: es
 *     documentación.
 *   - Las propiedades de constructor de NestJS
 *     (`constructor(private readonly deps: DependenciasAuth) {}`), que la
 *     inyección usa vía `this.deps` y la regla base no ve.
 *
 * `@typescript-eslint/no-unused-vars` entiende las dos. Cambiar la regla no es
 * relajar el control: es dejar de contar como error lo que no lo es, que era la
 * razón por la que nadie encendía el lint aquí.
 *
 * `no-undef` va apagado por el mismo motivo que en el front: quien caza de
 * verdad un identificador que no existe es `tsc --noEmit`, que corre en la
 * misma puerta y entiende los dos espacios de nombres.
 */
import js from '@eslint/js';
import securityPlugin from 'eslint-plugin-security';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

export default [
  js.configs.recommended,
  securityPlugin.configs.recommended,
  {
    ignores: ['dist/**', 'node_modules/**', 'src/demo/**'],
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
      globals: {
        // Node. Sin esto, `no-undef` denunciaría `process` y `console` — y va
        // apagado, pero la lista sirve igual si algún día se enciende.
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
      },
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
      'security/detect-object-injection': 'off', // Demasiado ruidoso, como en el front.
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-non-literal-regexp': 'warn',
      'security/detect-unsafe-regex': 'error',
    },
  },
];
