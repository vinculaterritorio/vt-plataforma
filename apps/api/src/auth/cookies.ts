/**
 * Cookie de sesión — B4 §37-38.
 *
 * `HttpOnly` para que ningún script la lea. `SameSite=Lax` porque el retorno de
 * Auth0 es una navegación de nivel superior (con `Strict` la cookie no viajaría en
 * el primer salto y la sesión parecería no haberse creado). `Secure` en producción,
 * donde todo es https (R-04).
 *
 * El valor es hexadecimal: el middleware de RequestContext lee `[a-f0-9-]+`.
 */
export const NOMBRE_COOKIE_SESION = "vt_sid";

export function cookieDeSesion(sid: string, opciones: { secure: boolean; maxAgeSeconds: number }): string {
  const partes = [
    `${NOMBRE_COOKIE_SESION}=${sid}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${opciones.maxAgeSeconds}`,
  ];
  if (opciones.secure) partes.push("Secure");
  return partes.join("; ");
}

export function cookieBorrada(opciones: { secure: boolean }): string {
  const partes = [`${NOMBRE_COOKIE_SESION}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (opciones.secure) partes.push("Secure");
  return partes.join("; ");
}

export function leerSid(cabeceraCookie: string | undefined): string | null {
  if (!cabeceraCookie) return null;
  const encontrado = new RegExp(`(?:^|;\\s*)${NOMBRE_COOKIE_SESION}=([a-f0-9-]+)`).exec(cabeceraCookie);
  return encontrado?.[1] ?? null;
}
