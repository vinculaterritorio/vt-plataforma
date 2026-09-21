/**
 * Las rutas que existen para quien NO tiene sesión — una sola lista.
 *
 * Vivía sólo en `middleware.ts`. Se saca aquí porque hay un segundo sitio que
 * necesita la misma respuesta y no puede adivinarla: `SessionContext`, que al
 * montarse pregunta «¿quién eres?» a la API.
 *
 * ─────────────────────────────────────────────── POR QUÉ HACEN FALTA LAS DOS
 *
 * El `SessionProvider` está en el layout RAÍZ, así que envuelve también la
 * landing pública. A un visitante anónimo, ese `GET /session` le responde 401 y
 * el navegador lo escribe en la consola como error — y eso no se puede capturar
 * desde JavaScript: lo emite la capa de red del navegador, no la promesa.
 *
 * Medido en la suite de navegador del 07-09-2026: `pantallas.spec.ts > / monta
 * sin errores` recogía CUATRO «401 Unauthorized» en la primera visita a la
 * portada. Dos los ponía el propio `page.tsx` con un `useEffect` que ya se
 * movió al middleware; los otros dos, este proveedor.
 *
 * No preguntar es la única forma de que no haya 401. Y en una ruta pública la
 * pregunta no aporta nada: nadie de esa pantalla lee la sesión.
 *
 * ────────────────────────────────────────── POR QUÉ UNA LISTA Y NO DOS COPIAS
 *
 * Dos listas de rutas públicas que hay que mantener a la par son dos listas que
 * un día dejan de estarlo, y el día que se separan el síntoma es sutil: una ruta
 * nueva y pública que ensucia la consola, o —peor— una que el middleware deja
 * pasar y el proveedor trata como privada.
 */

/**
 * `/` es la landing pública desde el merge del 07-09-2026; la home de trabajo
 * vive en `/mi-trabajo` y NO está aquí.
 */
/*
 * `/` salió de la lista el 21-09-2026: ya no es una pantalla, es una
 * redirección que resuelve el middleware antes de mirar esta lista (a
 * `/mi-trabajo` o a `/login`). Dejarla aquí era lo que la mandaba a un 404.
 */
export const RUTAS_PUBLICAS = ['/login', '/auth/callback'] as const;

/**
 * El predicado está acotado a propósito: para `/` el segundo término es
 * `startsWith('//')`, así que la raíz abre la landing y nada más. No es un
 * prefijo que deje pasar el sitio entero.
 */
export const esRutaPublica = (pathname: string): boolean =>
  RUTAS_PUBLICAS.some((ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`));
