/**
 * La política CORS del API, en un solo sitio — issue #26.
 *
 * Vive fuera de `main.ts` por lo mismo que las políticas del guard viven fuera
 * de los controladores: lo que se prueba tiene que ser lo que corre.
 * `cors.test.ts` construye una aplicación con EXACTAMENTE esta función y mide
 * las cabeceras que salen; si esto volviera a `origin: true`, dos de sus casos
 * se ponen rojos.
 *
 * La lista sale de `APP_BASE_URL` (obligatoria, oidc.config la exige), de
 * `CORS_ALLOWED_ORIGINS` (lista por comas, para orígenes extra) y —FUERA de
 * producción— del localhost del front en desarrollo. Sin ninguna queda VACÍA y
 * falla cerrado. El localhost de dev no es un capricho: sin él, un `fetch`
 * directo al API desde `http://localhost:3000` (o `127.0.0.1`) durante el
 * ingreso se quedaba sin `access-control-allow-origin` — parte del bucle de
 * ingreso en local que main arregló. En producción no se añade nada de esto.
 * El producto, además, casi no usa CORS: el front llama al API por el rewrite
 * del mismo origen, así que esto protege sin estorbar.
 *
 * `origin` es la forma de lista y no un callback: con una lista, el paquete
 * `cors` compara, emite `Vary: Origin` y calla ante desconocidos. Un origen
 * ajeno no recibe `access-control-allow-origin` y el navegador no deja leer la
 * respuesta; la petición en sí no se corta, porque CORS es un contrato con
 * navegadores y no un cortafuegos — quien necesite cortar de verdad tiene el
 * guard y la sesión.
 */
import type { CorsOptions } from "@nestjs/common/interfaces/external/cors-options.interface";

const sinBarraFinal = (u: string) => u.replace(/\/+$/, "");

export function opcionesCors(appBaseUrl: string | undefined): CorsOptions {
  // Sin ninguna entrada la lista queda VACÍA y ningún origen recibe permiso:
  // fallar cerrado a propósito. El arranque real ya exige APP_BASE_URL por otra
  // vía (oidc.config), así que aquí no se inventa un default que en producción
  // sería una puerta.
  const permitidos = new Set<string>();
  const sumar = (raw: string | undefined) => {
    const u = sinBarraFinal((raw ?? "").trim());
    if (u) permitidos.add(u);
  };
  sumar(appBaseUrl);
  for (const pieza of (process.env.CORS_ALLOWED_ORIGINS ?? "").split(",")) sumar(pieza);
  if (process.env.NODE_ENV !== "production") {
    sumar("http://localhost:3000");
    sumar("http://127.0.0.1:3000");
  }
  return {
    origin: [...permitidos],
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    // Sin `exposedHeaders` el navegador no deja a JavaScript leer estas
    // cabeceras en una respuesta de otro origen: existen, viajan, y `fetch`
    // las devuelve vacías — la lección de la lista cortada, dos veces pagada.
    exposedHeaders: ["X-Total-Count", "X-Limit", "X-Offset"],
  };
}
