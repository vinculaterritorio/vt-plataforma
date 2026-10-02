/**
 * Dónde escucha el par de servidores de la suite de navegador (#301).
 *
 * Hasta el 02-10-2026 eran el 3000 y el 3001, que son los del stack de Docker
 * que el dueño usa: para correr `pnpm e2e` había que detener `vt_api` y `vt_web`,
 * y la aplicación quedaba caída lo que durase la suite. Una sesión llegó a matar
 * los procesos de otra para liberar esos puertos.
 *
 * Ahora la suite tiene puertos PROPIOS, y se leen de aquí en vez de escribirse a
 * mano en cada spec: un `http://localhost:3000` suelto en una prueba apuntaría a
 * la aplicación de uso —otro código y otra base— y saldría verde o rojo por algo
 * que no es esta corrida.
 *
 * Los valores por defecto son la mitad de un par: la otra está en
 * `scripts/e2e-entorno.mjs`, que es quien los reserva y los comprueba antes de
 * arrancar. `scripts/pruebas/e2e-entorno.test.mjs` exige que coincidan.
 */
const PUERTO_WEB_POR_DEFECTO = 3100;
const PUERTO_API_POR_DEFECTO = 3101;
const PUERTO_OIDC_POR_DEFECTO = 9190;

function puerto(nombre: string, valor: string | undefined, porDefecto: number): number {
  const crudo = valor?.trim();
  if (!crudo) return porDefecto;
  const n = Number(crudo);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) {
    throw new Error(`${nombre}="${crudo}" no es un puerto utilizable (1024 a 65535).`);
  }
  return n;
}

export const PUERTO_WEB = puerto("VT_E2E_WEB_PORT", process.env.VT_E2E_WEB_PORT, PUERTO_WEB_POR_DEFECTO);
export const PUERTO_API = puerto("VT_E2E_API_PORT", process.env.VT_E2E_API_PORT, PUERTO_API_POR_DEFECTO);
export const PUERTO_OIDC = puerto("VT_E2E_OIDC_PORT", process.env.VT_E2E_OIDC_PORT, PUERTO_OIDC_POR_DEFECTO);

/** El origen que ve el navegador: Next, que reescribe `/api/v1` hacia el API. */
export const URL_WEB = `http://localhost:${PUERTO_WEB}`;
/** El API a pelo, para lo que tiene que saltarse la reescritura de Next. */
export const URL_API = `http://localhost:${PUERTO_API}`;
/** El proveedor de identidad simulado que levanta el API de la suite. */
export const URL_OIDC = `http://127.0.0.1:${PUERTO_OIDC}`;
