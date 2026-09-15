/**
 * La política CORS del API, en un solo sitio — issue #26.
 *
 * Vive fuera de `main.ts` por lo mismo que las políticas del guard viven fuera
 * de los controladores: lo que se prueba tiene que ser lo que corre.
 * `cors.test.ts` construye una aplicación con EXACTAMENTE esta función y mide
 * las cabeceras que salen; si esto volviera a `origin: true`, dos de sus casos
 * se ponen rojos.
 *
 * La lista de orígenes es UNA entrada y sale de `APP_BASE_URL`, que ya es
 * configuración obligatoria (oidc.config la exige): no hay una segunda lista
 * que mantener. El producto, además, casi no usa CORS: el front llama al API
 * por el rewrite del mismo origen, así que esto protege sin estorbar.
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
  const base = sinBarraFinal((appBaseUrl ?? "").trim());
  return {
    /*
     * Sin APP_BASE_URL la lista queda VACÍA y ningún origen recibe permiso.
     * Fallar cerrado a propósito: el arranque real ya exige la variable por
     * otra vía (oidc.config), así que aquí no se inventa un valor por defecto
     * que en producción sería una puerta.
     */
    origin: base ? [base] : [],
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    // Sin `exposedHeaders` el navegador no deja a JavaScript leer estas
    // cabeceras en una respuesta de otro origen: existen, viajan, y `fetch`
    // las devuelve vacías — la lección de la lista cortada, dos veces pagada.
    exposedHeaders: ["X-Total-Count", "X-Limit", "X-Offset"],
  };
}
