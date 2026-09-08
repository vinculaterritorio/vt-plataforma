import js from '@eslint/js';
import securityPlugin from 'eslint-plugin-security';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';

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
      /*
       * El tope de avisos del guion (`--max-warnings 5`) son exactamente
       * estos cinco, medidos el 06-09-2026, y los cinco son deliberados:
       * `e2e/axe.ts` busca la version de axe-core dentro del almacen de pnpm y
       * la lee; `modulo-a-gd1a.spec.ts` lee un archivo del propio repositorio
       * como oraculo; `m13-financiamiento.spec.ts` arma una expresion regular
       * con el marcador de la corrida; y uno mas en `src`. Ninguno recibe la
       * ruta de fuera. El sexto aviso pone la puerta roja, que es el punto.
       *
       * Hasta ese dia el guion solo miraba `src`: el directorio `e2e/` entero
       * —de donde sale toda la evidencia de navegador— no se habia linteado
       * nunca, y tenia 22 errores esperando.
       */
      /*
       * El guion bajo vale para las tres formas, y no solo para los argumentos.
       *
       * `argsIgnorePattern` estaba solo, asi que una variable que se declara
       * para conservar la LLAMADA y no su valor —`const _respuesta = await
       * page.goto(...)`— no tenia forma de declararse a proposito: la unica
       * salida era borrar la linea, y borrarla cambia lo que el codigo hace.
       * Mismo caso con el error de un `catch` que no se mira.
       */
      'no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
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
    plugins: { '@typescript-eslint': tsPlugin },
    rules: {
      'no-undef': 'off',
      /*
       * Y `no-unused-vars` cambia por la version que entiende TypeScript, como
       * ya hacen los otros cuatro paquetes desde `eslint.config.base.js`.
       *
       * La de ESLint denuncia el NOMBRE DE UN PARAMETRO DENTRO DE UN TIPO de
       * funcion —`onDesactivar: (u: UnitNode) => void`—, que no es una variable
       * sin usar: es documentacion, y el tipo no admite quitarle el nombre. La
       * unica salida era llamarlo `_u`, que dice menos. Medido el 06-09-2026
       * con la pantalla de unidades, donde la regla se puso roja por eso.
       *
       * Las opciones son las mismas de arriba, incluido `ignoreRestSiblings`:
       * `const { status, ...resto } = fila` es la forma de QUITAR un campo y el
       * nombre del campo es lo que documenta cual se quita.
       */
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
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
