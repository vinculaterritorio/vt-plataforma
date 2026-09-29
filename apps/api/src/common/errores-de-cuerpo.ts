/**
 * Los errores del lector del cuerpo (body-parser / raw-body) — #278, QA de #219.
 *
 * ──────────────────────────────────────────────────────────────── QUÉ PASABA
 *
 * Un cuerpo por encima del límite de Express (100 KB: 100.000 claves, un arreglo
 * de 500.000 elementos) o un JSON mal formado no llegan nunca a un controlador:
 * los rechaza el lector del cuerpo con un error de `http-errors`
 * (`PayloadTooLargeError`, `BadRequestError`…). Ese error no es una
 * `HttpException` de Nest, así que el filtro global lo trataba como no
 * controlado: **500 VT_INTERNAL_ERROR**, «Error interno del servidor», y una
 * línea `[error-no-controlado]` en el log. La persona leía «falló el servidor»
 * cuando lo que pasaba era que su envío era demasiado grande o estaba roto, y
 * no tenía nada que hacer distinto. `modules/organizaciones/ingesta.ts` ya
 * documentaba el síntoma (2000 filas → 500).
 *
 * ──────────────────────────────────────────────────────────────── QUÉ SE HACE
 *
 * Se reconoce el error por su `type`, que es estable y lo pone la librería
 * (`entity.too.large`, `entity.parse.failed`…), y SÓLO si trae `expose: true`,
 * que es como http-errors marca un error de cliente. Cada tipo conocido tiene
 * aquí su estado y su mensaje en castellano: qué pasó y qué hacer. Un tipo que
 * no está en la tabla sigue su camino de siempre (500, no controlado): no se
 * adivina.
 *
 * El código del envelope es `VT_VALIDATION_FAILED` en todos: el enum del
 * contrato no tiene PAYLOAD_TOO_LARGE ni UNSUPPORTED_MEDIA_TYPE, y no se
 * inventan códigos (GD1a-H2). El estado HTTP sí distingue 400, 413 y 415.
 *
 * El mensaje de la librería no sale ni al cliente ni al log: `entity.parse.failed`
 * lo construye con un trozo del cuerpo recibido («Unexpected token … in JSON at
 * position …»), que es texto de la persona.
 */

import { BadRequestException } from "@nestjs/common";

export interface ErrorDeCuerpo {
  /** El `type` de body-parser, que va al log como causa. Constante de esta tabla. */
  tipo: string;
  status: number;
  message: string;
}

const DEMASIADO_GRANDE =
  "La petición es demasiado grande. Divide el contenido en envíos más pequeños o adjúntalo como archivo.";

const POR_TIPO: Record<string, { status: number; message: string }> = {
  // raw-body: el cuerpo pasa del límite (100 KB por defecto en Express).
  "entity.too.large": { status: 413, message: DEMASIADO_GRANDE },
  // urlencoded: más de `parameterLimit` (1000) campos.
  "parameters.too.many": { status: 413, message: DEMASIADO_GRANDE },
  // json/urlencoded: el cuerpo no se pudo interpretar.
  "entity.parse.failed": {
    status: 400,
    message:
      "El contenido enviado no tiene un formato válido (por ejemplo, un JSON mal cerrado). Revísalo y vuelve a enviarlo.",
  },
  // urlencoded: anidamiento por encima de `depth`.
  "querystring.parse.rangeError": {
    status: 400,
    message: "El formulario enviado tiene demasiados niveles anidados. Simplifícalo y vuelve a enviarlo.",
  },
  "charset.unsupported": {
    status: 415,
    message: "La codificación de caracteres del contenido no es compatible. Envíalo en UTF-8.",
  },
  "encoding.unsupported": {
    status: 415,
    message: "La compresión del contenido no es compatible. Envíalo sin comprimir o con gzip.",
  },
  // raw-body: la conexión se cortó antes de terminar de llegar el cuerpo.
  "request.aborted": {
    status: 400,
    message: "La petición se interrumpió antes de terminar de llegar. Vuelve a enviarla.",
  },
  // raw-body: el Content-Length no coincide con lo recibido.
  "request.size.invalid": {
    status: 400,
    message: "El tamaño declarado de la petición no coincide con lo recibido. Vuelve a enviarla.",
  },
};

/**
 * ─────────────────────────────── EL JSON ROTO LLEGA DISFRAZADO, Y POR QUÉ
 *
 * No todos llegan con su `type`. Nest intercepta los `SyntaxError` y `URIError`
 * de Express ANTES del filtro y los convierte en
 * `new BadRequestException(err.message)` (`@nestjs/core`,
 * `RoutesResolver.mapExternalException`). Así, un JSON mal formado ya salía como
 * 400, pero con el mensaje del analizador de V8 en inglés —«Expected
 * double-quoted property name in JSON at position 38», o «Unexpected token …,
 * "{"title": "ana@…" is not valid JSON», que CITA el cuerpo— hacia el cliente
 * y hacia el log de operación (`LoggerMiddleware` registra el mensaje del
 * envelope de todo 4xx).
 *
 * Se reconoce por lo único que lo distingue de un 400 legítimo: ocurrió ANTES
 * de resolver la ruta. Un 400 de un controlador, un pipe o una guarda lleva
 * `request.route`; uno del lector del cuerpo o de decodificar la URL, no. Y la
 * forma de la respuesta es la de Nest por defecto (`{ message, error: "Bad
 * Request" }`), no nuestro envelope con `error.code`.
 */
const MAL_FORMADA: ErrorDeCuerpo = {
  tipo: "peticion.mal.formada",
  status: 400,
  message:
    "La petición no tiene un formato válido (por ejemplo, un JSON mal cerrado o una dirección con caracteres no permitidos). Revísala y vuelve a enviarla.",
};

function esMalFormadaAntesDeLaRuta(exception: unknown, request: unknown): boolean {
  if ((request as { route?: unknown } | null)?.route) return false;
  if (!(exception instanceof BadRequestException)) return false;
  const r = exception.getResponse() as { message?: unknown; error?: unknown } | string;
  return typeof r === "object" && r !== null && typeof r.message === "string" && r.error === "Bad Request";
}

/**
 * Si `exception` es un error de cliente del lector del cuerpo que conocemos
 * (o el 400 que Nest fabrica con él), su estado y mensaje; si no, `null`.
 */
export function errorDeCuerpo(exception: unknown, request: unknown): ErrorDeCuerpo | null {
  if (esMalFormadaAntesDeLaRuta(exception, request)) return MAL_FORMADA;
  const e = exception as { type?: unknown; expose?: unknown } | null;
  if (!e || typeof e.type !== "string" || e.expose !== true) return null;
  if (!Object.prototype.hasOwnProperty.call(POR_TIPO, e.type)) return null;
  const { status, message } = POR_TIPO[e.type]!;
  return { tipo: e.type, status, message };
}
