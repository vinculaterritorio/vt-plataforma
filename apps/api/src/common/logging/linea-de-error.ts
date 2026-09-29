/**
 * La línea de log de un error de petición — #278.
 *
 * ─────────────────────────────────────────────────────────── QUÉ LLEVA, Y SÓLO ESO
 *
 * Decisión del supervisor (29-09-2026, dentro de `data/privacidad.md` §2): del
 * error se registra el CÓDIGO (el `code` del envelope y, aparte, el SQLSTATE o
 * el `code` de Node que traiga la excepción), la CLASE de la excepción, el
 * ESTADO HTTP, el PATRÓN de la ruta y el id de CORRELACIÓN. Nunca el mensaje ni
 * la pila.
 *
 * Por qué ni el mensaje: el de PostgreSQL repite valores de la fila
 * (`Key (email)=(ana@…) already exists`), el de un proveedor repite lo que se le
 * mandó, y el de un `throw` propio puede llevar lo que la persona escribió. Hasta
 * #278 el filtro global volcaba `exception.message` en todas las rutas, incluidas
 * invitaciones y membresías.
 *
 * Lo que se pierde para depurar se recupera reproduciendo en local: el id de
 * correlación sale al cliente en `X-Correlation-Id` y en `error.correlationId`,
 * así que quien reporta un fallo tiene con qué cruzarlo.
 *
 * Por qué el PATRÓN y no la URL: la URL real lleva los ids y la cadena de
 * consulta —un `?email=`, un `login_hint`—. El patrón (`/api/v1/needs/:id`) lo
 * escribe el código, no quien llama. Si no hay ruta resuelta (un 404 del
 * framework, un error en un middleware), sale `-`, nunca la URL como respaldo.
 *
 * Cada campo se valida con una forma cerrada: lo que no encaja sale como
 * marcador fijo, nunca reflejado (una clase o una ruta con saltos de línea
 * sería inyección en el registro).
 */
import { codigoDeError } from "./codigo-de-error";

const FORMA_CLASE = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;
const FORMA_CODIGO = /^[A-Za-z0-9_]{1,64}$/;
const FORMA_METODO = /^[A-Z]{3,7}$/;
const FORMA_RUTA = /^[A-Za-z0-9_\-/:.*?()]{1,200}$/;
const FORMA_CORRELACION = /^[A-Za-z0-9_.:-]{1,64}$/;
const FORMA_CAUSA = /^[A-Za-z0-9_.]{1,64}$/;

/** Nombre de la clase de la excepción, o `desconocida`. */
export function claseDeExcepcion(exception: unknown): string {
  const nombre = (exception as { constructor?: { name?: unknown } } | null)?.constructor?.name;
  return typeof nombre === "string" && FORMA_CLASE.test(nombre) ? nombre : "desconocida";
}

/** `/patrón/:de/ruta` de la ruta que resolvió Express, o `null` si no resolvió ninguna. */
export function patronSinMetodo(request: unknown): string | null {
  const req = request as { baseUrl?: unknown; route?: { path?: unknown } } | null;
  const patron = req?.route?.path;
  if (typeof patron !== "string") return null;
  const base = typeof req?.baseUrl === "string" ? req.baseUrl : "";
  const completo = `${base}${patron}`;
  return FORMA_RUTA.test(completo) ? completo : null;
}

/** `MÉTODO /patrón/:de/ruta` de la ruta que resolvió Express, o `-`. */
export function patronDeRuta(request: unknown): string {
  const completo = patronSinMetodo(request);
  if (completo === null) return "-";
  const metodo = (request as { method?: unknown } | null)?.method;
  return `${typeof metodo === "string" && FORMA_METODO.test(metodo) ? metodo : "-"} ${completo}`;
}

/**
 * Un camino sin ruta resuelta (un 404, un cuerpo rechazado antes del router),
 * reducido a lo que no puede llevar datos: se conserva un tramo sólo si es una
 * palabra en minúsculas (`needs`, `admin-memberships`) o una versión (`v1`);
 * cualquier otro —un UUID, un número, un correo, algo codificado— sale como
 * `:param`. Sin la cadena de consulta. El camino lo elige quien llama, así que
 * se trata como dato suyo (#278).
 */
export function caminoSinDatos(url: unknown): string {
  if (typeof url !== "string") return "-";
  const camino = url.split("?")[0] ?? "";
  const tramos = camino.split("/").slice(0, 12).map((t) =>
    t === "" || /^[a-z][a-z-]{0,40}$/.test(t) || /^v\d{1,2}$/.test(t) ? t : ":param",
  );
  return tramos.join("/") || "/";
}

export interface DatosDeLineaDeError {
  /** Código del envelope que se responde (VT_*). */
  code: string;
  status: number;
  correlationId: string;
  /**
   * La causa, cuando no es el `code` de la excepción: el `type` de body-parser
   * (`entity.too.large`). Se valida igual; lo que no encaja sale `desconocido`.
   */
  causa?: string;
}

/**
 * Los campos, ya validados, en el orden fijo en que se escriben. No recibe el
 * mensaje porque no lo puede usar: una firma que lo aceptara invitaría a
 * volver a pasarlo.
 */
export function lineaDeError(
  exception: unknown,
  request: unknown,
  { code, status, correlationId, causa }: DatosDeLineaDeError,
): string {
  const codigo = FORMA_CODIGO.test(code) ? code : "desconocido";
  const porque =
    causa === undefined ? codigoDeError(exception) : FORMA_CAUSA.test(causa) ? causa : "desconocido";
  const estado = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0;
  const correlacion = FORMA_CORRELACION.test(correlationId) ? correlationId : "-";
  return (
    `status=${estado} code=${codigo} causa=${porque} ` +
    `clase=${claseDeExcepcion(exception)} ruta=${patronDeRuta(request)} ` +
    `correlationId=${correlacion}`
  );
}
