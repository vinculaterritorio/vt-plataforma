/**
 * El código de un error, apto para el log y para `audit_event.detail`.
 *
 * Sólo el código (SQLSTATE de pg, o el `code` de Node): el mensaje de pg puede
 * traer el valor de una clave --el correo--. Lo que no tenga forma de código sale
 * como `desconocido`, nunca reflejado.
 *
 * Vive aquí, en una hoja sin dependencias, desde #278: lo usan el filtro global
 * y el middleware de contexto, y traerlo de `auth/auth.events` arrastraba la
 * base y la auditoría a quien sólo quería escribir una línea de log.
 * `auth/auth.events` lo reexporta con el mismo nombre (#253, #267, #275).
 */
export function codigoDeError(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,32}$/.test(code) ? code : "desconocido";
}
