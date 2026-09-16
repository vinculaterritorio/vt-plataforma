/*
 * `./auth.controller` ya no se reexporta: ese archivo se borró el 14-09-2026.
 * Eran 206 líneas que nadie importaba y que declaraban `@Get("dev/login")`, la
 * entrada de desarrollo que concede sesión a la identidad que pida quien llame.
 * Lo custodia ahora `sin-entrada-de-desarrollo.test.ts`, sobre el router real.
 *
 * Y la lección de cómo se coló este cuelgue, que es la parte que vale: antes de
 * borrar se buscó quién lo IMPORTABA, y no había nadie. No se buscó quién lo
 * REEXPORTABA, y era este barril. Las pruebas siguieron verdes —vitest no
 * comprueba tipos— y sólo `tsc --noEmit`, dentro de la puerta, lo cazó. Correr
 * la suite no es comprobar los tipos, y borrar un archivo exige mirar las dos
 * preguntas.
 *
 * Este barril tampoco lo importa nadie: comprobado con un barrido amplio sobre
 * `apps/api/src` y `packages`. Se deja porque quitarlo entero es otra decisión
 * y no hacía falta para esto.
 */

export * from "./auth.events";
export * from "./auth.service";
export * from "./cookies";
export * from "./id-token";
export * from "./identity.service";
export * from "./login-transaction.store";
export * from "./oidc.config";
export * from "./pkce";
export * from "./session.store";
