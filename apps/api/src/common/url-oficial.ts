/**
 * La dirección oficial de una fila del catálogo de financiamiento, con UNA sola
 * regla (#314 G4b, CONTRA R1 del 15-10-2026).
 *
 * Hasta el CONTRA había dos: `exigirUrl` (`/^https?:\/\/\S+$/`, sin tope y con
 * cualquier carácter que JavaScript no tenga por espacio) y la del detalle de
 * la bitácora (sin arroba y con tope). Una URL legítima pasaba la primera y la
 * segunda la rechazaba con un 400 que nombraba la clave y el evento; con
 * U+0085 —que JavaScript no ve como espacio y PostgreSQL sí— el CHECK de la
 * 0040 lo convertía en un 500. Y un instrumento dado de alta con
 * `https://medium.com/@sercotec/fondo` ya no se podía corregir.
 *
 * Ahora la misma regla sirve al alta, a la edición y a la bitácora:
 *  - http o https, con host;
 *  - sin espacios de ninguno de los dos motores ni caracteres de control o
 *    invisibles (U+0000–U+001F, U+007F–U+009F —incluye U+0085—, U+00A0,
 *    U+1680, U+180E, U+2000–U+200D, U+2028, U+2029, U+202F, U+205F, U+2060,
 *    U+3000, U+FEFF);
 *  - sin usuario ni contraseña delante del host (`https://ana@host/…`): eso no
 *    es una dirección de publicación, es una credencial;
 *  - hasta 2048 caracteres.
 *
 * La arroba en la RUTA sí entra (`youtube.com/@corfo`): es como publican
 * muchas instituciones.
 */

export const MAX_URL_OFICIAL = 2048;

const INVISIBLE_O_ESPACIO =
  // eslint-disable-next-line no-control-regex
  /[\s\u0000-\u001f\u007f-\u009f\u00a0\u1680\u180e\u2000-\u200d\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]/u;

const analizar = (v: string): URL | null => {
  try {
    return new URL(v);
  } catch {
    return null;
  }
};

/**
 * `null` si la dirección cumple; si no, qué le pasa, en palabras del dominio
 * (para quien la escribió). Nunca nombra claves, eventos ni restricciones.
 */
export const problemaDeUrlOficial = (v: string): string | null => {
  if (!/^https?:\/\//i.test(v)) return "tiene que empezar por http:// o https://";
  if (v.length > MAX_URL_OFICIAL) {
    return `admite hasta ${MAX_URL_OFICIAL} caracteres y ésta tiene ${v.length}`;
  }
  if (INVISIBLE_O_ESPACIO.test(v)) {
    return "no puede llevar espacios ni caracteres invisibles (suelen colarse al copiar y pegar)";
  }
  const u = analizar(v);
  if (!u || !u.hostname || (u.protocol !== "http:" && u.protocol !== "https:")) {
    return "no se reconoce como una dirección web";
  }
  if (u.username || u.password) {
    return "no puede llevar un usuario o una contraseña delante del sitio";
  }
  return null;
};

export const esUrlOficial = (v: unknown): v is string =>
  typeof v === "string" && problemaDeUrlOficial(v) === null;

/**
 * Lo que de una URL va a la bitácora (decisión O3 del CONTRA, la más
 * protectora): esquema, host y ruta. Ni la consulta ni el fragmento, porque
 * ahí viajan correos, RUT y tokens (medido) y la bitácora no se puede borrar.
 *
 * Si la URL no cumple la regla —una fila guardada antes de ella—, sólo esquema
 * y host; si ni eso se puede leer, `null` y la clave no se escribe. Así una
 * fila vieja se puede corregir siempre.
 */
export const urlParaBitacora = (v: string): string | null => {
  const u = analizar(v);
  if (!u || (u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname) return null;
  const soloHost = `${u.protocol}//${u.host}`;
  if (!esUrlOficial(v)) return esUrlOficial(soloHost) ? soloHost : null;
  const conRuta = `${soloHost}${u.pathname === "/" ? "" : u.pathname}`;
  return esUrlOficial(conRuta) ? conRuta : soloHost;
};

/** Forma de la URL que admite la bitácora: la regla, y sin consulta ni fragmento. */
export const esUrlDeBitacora = (v: unknown): boolean =>
  esUrlOficial(v) && !/[?#]/.test(v as string);
