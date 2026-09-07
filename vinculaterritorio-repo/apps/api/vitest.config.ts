import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

/**
 * Suite COMPLETA de la API: unidad + HTTP real (NestJS efimera + fetch) + PostgreSQL
 * real (vt_dev :55432 con RLS y el corpus Nuble/Biobio de db/seed-dev.sql).
 * Sin PostgreSQL, `pnpm test:unit` corre el subconjunto con vitest.unit.config.ts.
 *
 * De origin/main se toma SOLO esta cabecera. Sus dos cambios de comportamiento se
 * descartan y aqui queda escrito por que, porque los dos se leen como inocentes:
 *
 *  - Borraba el bloque `env` de abajo. Sin el, el limite de peticiones vuelve a su
 *    valor de producto (300/min por identidad) y 95 pruebas caen con 429. Eso no
 *    sale rojo como "falta una variable": sale como si el producto fallara.
 *  - Subia testTimeout/hookTimeout a 60_000. Los 20_000 de aqui estan medidos
 *    (ver abajo); 60_000 no arregla nada que 20_000 no arregle ya, y triplica lo
 *    que tarda la puerta en darse cuenta de que algo se colgo de verdad.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@vt/contracts": resolve(__dirname, "../../packages/contracts/src/index.ts"),
      "@vt/auth": resolve(__dirname, "../../packages/auth/src/index.ts"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    /*
     * El límite de peticiones, subido para la suite — VT-INT-API-002.
     *
     * El valor del producto son 300 por minuto y por identidad, pensado para
     * personas. Esta suite hace novecientas peticiones con la MISMA identidad en
     * menos de un minuto, así que con el valor de producto se cayeron 95
     * pruebas, medido. No es un fallo de la suite: es que un cliente automático
     * legítimo no cabe en un límite pensado para personas, y por eso el
     * requisito dice «apropiado» y el número es configurable.
     *
     * Va AQUÍ y no en un `.env`: el `.env` no está en el repositorio, así que
     * en CI no existiría y la puerta mediría otra cosa que esta máquina. El
     * control sí se prueba, con sus valores de producto y por los dos lados, en
     * `limite-de-peticiones-http.test.ts`.
     */
    env: {
      VT_LIMITE_PETICIONES_POR_MINUTO: "1000000",
      VT_LIMITE_AUTH_POR_MINUTO: "1000000",
    },
    // PG compartido: deshabilitar/habilitar persona en C-16 no puede correr
    // en paralelo con búsquedas R-2 de la misma fila.
    fileParallelism: false,
    /*
     * 20 s, y no los 5 s que trae vitest por defecto.
     *
     * Cinco segundos no era una decisión: era el valor que viene de fábrica, y
     * estas pruebas no son unitarias —levantan la aplicación de Nest entera y
     * hablan con PostgreSQL—. Medido el 06-09-2026: la suite completa pasa sola
     * en unos dos minutos y medio, 59 archivos y 865 pruebas; DENTRO de la
     * puerta falla, porque `turbo run test typecheck lint` lanza a la vez las
     * tareas de los cinco paquetes. Dos corridas seguidas fallaron con
     * "Test timed out in 5000ms" en pruebas DISTINTAS del mismo archivo, y las
     * tres corridas aisladas de ese archivo pasaron. Eso no es una prueba rota:
     * es un tope puesto por nadie.
     *
     * No se sube "por si acaso": sigue habiendo tope, y sigue poniéndose rojo si
     * algo se cuelga de verdad. Una puerta que falla una de cada dos veces por
     * un motivo que no tiene que ver con el producto enseña a ignorarla, que es
     * la única forma de perder una puerta.
     */
    testTimeout: 20_000,
    hookTimeout: 20_000,
    // Carga .env antes de cualquier test
    setupFiles: ["src/test-setup.ts"],
  },
});
