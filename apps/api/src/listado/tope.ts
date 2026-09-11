/**
 * El listado tiene tope, y esto es una CORRECCIÓN de seguridad del 07-09-2026.
 *
 * `GET /needs` devolvía `SELECT * FROM need` sin LIMIT: el catálogo entero del
 * tenant en una sola respuesta. Con eso, el permiso separado de exportación
 * masiva que se escribió el 06-09 —VT-INT-EXP-001, «distinguir permiso de
 * visualización de permiso de exportación masiva»— no distinguía nada: quien
 * recibía 403 en `/exports/needs.csv` pedía `/needs` con la misma cookie y se
 * llevaba las mismas filas, sin tope y sin dejar una sola línea en la bitácora.
 * Lo encontró una revisión adversarial y lo reprodujo cambiando sólo el rol de
 * la membresía activa.
 *
 * La premisa que `export.service.ts` daba por buena —«ver se hace de a una y
 * deja a la persona dentro del sistema»— era falsa mientras el listado no
 * tuviera tope. Ahora lo tiene.
 *
 * DOSCIENTAS, y lo que eso NO resuelve: paginar sigue siendo posible, así que
 * alguien decidido puede recorrer el catálogo pidiendo páginas. Lo que cambia es
 * el coste: cien peticiones en vez de una, contra un límite de peticiones por
 * identidad que ya existe. La distinción que pide el requisito es entre «una
 * llamada te lo da todo» y «tendrías que caminarte el catálogo», y esa sí queda.
 */
export const TOPE_DEL_LISTADO = 200;

/** Acota lo que llega del cliente al tope, sin confiar en que venga sensato. */
export const acotarLimite = (crudo: unknown, porDefecto = 100): number => {
  const n = Number(crudo);
  if (!Number.isFinite(n) || n <= 0) return porDefecto;
  return Math.min(Math.floor(n), TOPE_DEL_LISTADO);
};

export const acotarDesplazamiento = (crudo: unknown): number => {
  const n = Number(crudo);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

