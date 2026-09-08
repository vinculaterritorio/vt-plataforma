/*
 * El módulo de administración exporta SÓLO su servicio.
 *
 * `admin.controller.ts` y `admin.module.ts` llegaron con el merge del 07-09-2026
 * y se descartaron en el mismo pase, por dos motivos medidos:
 *
 *   · el controlador importaba `registrarEvento` de `../audit/audit.service`, lo
 *     que crea la arista `admin -> audit`. `scripts/check-boundaries.mjs` es un
 *     trinquete con `ARISTAS_MAXIMAS = 12` y la lista ya está llena, así que la
 *     arista no se puede publicar sin quitar otra. El guion barre el SISTEMA DE
 *     ARCHIVOS y no el grafo de módulos: daba igual que `AdminModule` no
 *     estuviera registrado en `app.module.ts`. Era código muerto que ponía roja
 *     la puerta;
 *   · sus tres rutas nuevas ya viven en `platform-admin.controller.ts`, que es
 *     donde está el resto de la administración de plataforma y donde el guarda
 *     `platform.admin` ya se aplica.
 *
 * `admin.service.ts` sí se conserva entero: importa únicamente `@vt/contracts` y
 * `@vt/auth`, no cruza ninguna frontera nueva, y `platform-admin.controller.ts`
 * lo consume directamente.
 */
export * from "./admin.service";
