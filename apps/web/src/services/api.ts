/**
 * API client — base fetch wrapper
 * Contracts: specs/001-vs01/contracts/openapi.yaml (S-001..S-009)
 */

const API_BASE = '/api/v1';

/**
 * Cierre voluntario en curso.
 *
 * Tras POST /auth/logout la cookie ya no vale; las peticiones que todavía
 * volaban desde la pantalla (lista, chip, buscador…) reciben 401. Sin este
 * candado, cada 401 llamaba a `redirigirAPuertaUnica` con `reason=expirada` y
 * `redirect_to` de la ruta actual — y esa navegación ganaba la carrera al
 * `logoutUrl` del botón «Cerrar sesión». El usuario veía «Tu sesión caducó»
 * aunque acabara de salir a propósito.
 *
 * Se arma antes del POST y se queda hasta que el documento navega: no hace falta
 * apagarlo a mano.
 */
let cierreVoluntarioEnCurso = false;

/**
 * Rotacion de sid en curso.
 *
 * Activar contexto ROTA el identificador de sesion —defensa contra fijacion de
 * sesion, `context.controller.ts`—. El sid viejo muere en ese instante, y toda
 * peticion que ya volaba con la cookie anterior recibe 401.
 *
 * En `/mi-trabajo` eso eran tres a la vez: `/admin/platform`, `/needs` y
 * `/work-queue` (la primera se retiro en #346; las otras dos siguen saliendo
 * juntas). Medido en el log de la API el 16-09-2026:
 *
 *   13:45:19.460  sesion creada (la rotacion salio bien)
 *   13:45:19.468  GET /admin/platform -> 401   (8 ms despues)
 *
 * Sin este candado, ese 401 se leia como «tu sesion caduco» y expulsaba a
 * /login a alguien cuya sesion acababa de renovarse. Es el mismo mecanismo que
 * ya resolvio `cierreVoluntarioEnCurso`, y por la misma razon: un 401 no
 * significa siempre lo mismo, y traducirlos todos a «caducada» convierte una
 * carrera interna en una expulsion.
 *
 * NO se silencia el 401: la peticion sigue fallando y quien la hizo se entera.
 * Lo unico que deja de ocurrir es la navegacion a la puerta de acceso.
 */
let rotacionesAbiertas = 0;
let rotacionTerminada: Promise<void> | null = null;
let resolverRotacion: (() => void) | null = null;

/**
 * Abre la ventana de rotacion. Devuelve la funcion que la cierra.
 *
 * Es un CONTADOR y no un booleano por el caso de dos rotaciones solapadas —el
 * doble clic, o dos pestanas—: si la primera en terminar cerrara la ventana, la
 * segunda dejaria sus peticiones sin proteccion, que es el defecto original con
 * otro disfraz. La promesa se resuelve cuando se cierra la ULTIMA.
 */
export function marcarRotacionDeSesion(): () => void {
  rotacionesAbiertas += 1;
  if (!rotacionTerminada) {
    rotacionTerminada = new Promise<void>((resolver) => {
      resolverRotacion = resolver;
    });
  }
  let cerrado = false;
  return () => {
    if (cerrado) return;
    cerrado = true;
    rotacionesAbiertas = Math.max(0, rotacionesAbiertas - 1);
    if (rotacionesAbiertas === 0) {
      resolverRotacion?.();
      rotacionTerminada = null;
      resolverRotacion = null;
    }
  };
}

/** La promesa de la rotacion en curso, o null si no hay ninguna. */
function esperaDeRotacion(): Promise<void> | null {
  return rotacionesAbiertas > 0 ? rotacionTerminada : null;
}

export function hayRotacionEnCurso(): boolean {
  return rotacionesAbiertas > 0;
}

/** Solo para pruebas: resetea el contador entre casos. */
export function _resetRotacionParaPruebas(): void {
  rotacionesAbiertas = 0;
  resolverRotacion?.();
  rotacionTerminada = null;
  resolverRotacion = null;
}

/** Activa el candado: los 401 dejan de interpretarse como expiración. */
export function marcarCierreVoluntario(): void {
  cierreVoluntarioEnCurso = true;
}

/** Sólo para pruebas: resetea el candado entre casos. */
export function _resetCierreVoluntarioParaPruebas(): void {
  cierreVoluntarioEnCurso = false;
}

export function hayCierreVoluntarioEnCurso(): boolean {
  return cierreVoluntarioEnCurso;
}

/**
 * ¿Sigue habiendo sesión? Se pregunta a la única autoridad: el servidor.
 *
 * EN VUELO UNICO a proposito. En `/mi-trabajo` hay varias peticiones en paralelo
 * —`/needs`, `/work-queue`; hasta #346 tambien `/admin/platform`— y si la
 * rotacion las pilla a todas, todas preguntarian a la vez. Con el vuelo unico se
 * pregunta una vez y todas esperan la misma respuesta.
 *
 * `credentials: 'include'` y `cache: 'no-store'`: esta pregunta no se cachea
 * nunca; una respuesta guardada diria que hay sesion cuando ya no la hay.
 */
let comprobacionDeSesion: Promise<boolean> | null = null;

async function laSesionSigueViva(): Promise<boolean> {
  if (!comprobacionDeSesion) {
    comprobacionDeSesion = fetch(`${API_BASE}/session`, {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        comprobacionDeSesion = null;
      });
  }
  return comprobacionDeSesion;
}

/**
 * Manda a /login con el motivo de expiración y el destino, sin apilar
 * redirecciones. No se usa en logout voluntario.
 */
function redirigirAPuertaUnica(): void {
  if (cierreVoluntarioEnCurso) return;
  // Un 401 durante la rotacion es una carrera interna, no una sesion caducada.
  if (rotacionesAbiertas > 0) return;
  const actual = `${window.location.pathname}${window.location.search}`;
  if (window.location.pathname === '/login') return;
  const destino = new URL('/login', window.location.origin);
  destino.searchParams.set('reason', 'expirada');
  destino.searchParams.set('redirect_to', actual);
  window.location.assign(destino.toString());
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    correlationId: string;
    details?: Array<Record<string, unknown>>;
  };
}

/**
 * Una clave de idempotencia por INTENTO de envío — VT-INT-ARCH-004.
 *
 * El mecanismo del servidor se escribió el 06-09 y **se desplegaba apagado**:
 * ningún cliente mandaba la cabecera, así que el interceptor devolvía el control
 * sin hacer nada y el requisito P0 estaba entregado sobre el papel. Lo señaló una
 * revisión adversarial el 07-09.
 *
 * La forma es la que admite el CHECK de la migración 0041: de 8 a 200
 * caracteres y sin espacios. Un uuid la cumple.
 *
 * POR INTENTO, y eso tiene consecuencias que conviene decir: protege del doble
 * clic y del reintento del navegador —dos envíos del mismo clic comparten la
 * petición, y por tanto la clave—, y NO protege de que alguien pulse otra vez
 * diez segundos después. Eso son dos intenciones distintas, y el producto no
 * puede distinguirlas de dos necesidades que se parecen.
 *
 * Una clave por FORMULARIO sí cubriría ese caso, pero exige que cada pantalla la
 * cree al montarse y la mantenga viva, y además una decisión de producto sobre
 * qué cuenta como «el mismo hecho». Queda anotado, no hecho.
 */
function claveDeIdempotencia(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // Sólo por si alguna prueba corre sin `crypto` global. No es compatibilidad:
  // los navegadores que este producto soporta lo tienen todos.
  return 'k' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/*
 * ───────────────────────────────── LO QUE LA PERSONA LEE CUANDO ALGO FALLA
 *
 * Regla del producto: un error dice QUÉ PASÓ y QUÉ HACER, nunca un mensaje del
 * motor. Hasta el 01-10-2026 este cliente dejaba pasar dos (dictamen UI/UX,
 * H-01), y como todas las pantallas pintan `err.message`, se veían tal cual:
 *
 *  · sin red, o con el API caído, `fetch` rechaza con «Failed to fetch»;
 *  · un 502/504 de un proxy trae HTML, y `response.json()` revienta con
 *    «Unexpected token '<'…».
 *
 * Se resuelven AQUÍ, en el único sitio por el que pasan todas las llamadas, y no
 * pantalla por pantalla. Los errores que el API sí explica (4xx con su
 * `error.message`) pasan intactos: ya vienen redactados para la persona.
 */
const SIN_CONEXION =
  'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo; lo que no se guardó sigue en pantalla.';
const SERVIDOR_NO_RESPONDE =
  'El servidor no pudo atender la solicitud en este momento. Espera un momento e inténtalo de nuevo.';
const RESPUESTA_ILEGIBLE =
  'El servidor respondió algo que no se pudo leer. Inténtalo de nuevo en un momento.';

/** `fetch` que no deja escapar el mensaje del motor cuando no hay red. */
async function pedirSinFugas(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (causa) {
    // Una petición cancelada a propósito (AbortController) no es un fallo de red.
    if ((causa as { name?: string })?.name === 'AbortError') throw causa;
    const error = new Error(SIN_CONEXION);
    (error as { code?: string; status?: number }).code = 'VT_SIN_CONEXION';
    (error as { code?: string; status?: number }).status = 0;
    throw error;
  }
}

/** El error de una respuesta no-OK, legible aunque el cuerpo no sea el del API. */
async function errorDeRespuesta(response: Response): Promise<Error> {
  let datos: ApiError | null;
  try {
    datos = (await response.json()) as ApiError;
  } catch {
    datos = null;
  }
  const mensaje =
    typeof datos?.error?.message === 'string' && datos.error.message.trim() !== ''
      ? datos.error.message
      : response.status >= 500
        ? SERVIDOR_NO_RESPONDE
        : RESPUESTA_ILEGIBLE;
  const error = new Error(mensaje);
  (error as { code?: string }).code = datos?.error?.code ?? 'VT_RESPUESTA_ILEGIBLE';
  (error as { status?: number }).status = response.status;
  // Qué campo rechazó el servidor (`{ field }`), para marcarlo en pantalla (#219).
  (error as { details?: unknown }).details = datos?.error?.details ?? [];
  return error;
}

class ApiClient {
  private baseUrl = API_BASE;

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    return (await this.pedir<T>(path, options)).cuerpo;
  }

  /**
   * Lo mismo que `request`, pero devuelve también la respuesta.
   *
   * Se partió en dos el 08-09-2026 para que alguien pueda leer una cabecera sin
   * repetir el manejo de errores ni la expulsión por 401. Duplicar ese bloque
   * era la otra opción, y significaba dos sitios donde arreglar el día que la
   * puerta única cambie.
   */
  private async pedir<T>(
    path: string,
    options: RequestInit = {},
    yaReintentada = false,
  ): Promise<{ cuerpo: T; respuesta: Response }> {
    const url = `${this.baseUrl}${path}`;
    const response = await pedirSinFugas(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      credentials: 'include', // Send vt_sid cookie
    });

    if (!response.ok) {
      const error = await errorDeRespuesta(response);

      // Un 401 en cualquier punto significa lo mismo: la sesión ya no vale. En vez de
      // dejar el error suelto para que cada pantalla lo interprete a su manera, se
      // vuelve a la puerta única con el motivo y con la ruta a la que se iba, que es
      // lo que pide S-001 («expiración dirige a WF-01 con mensaje de sesión
      // expirada»). GET /session queda fuera: es la llamada que *pregunta* si hay
      // sesión, y responder 401 es una respuesta válida, no una expulsión.
      // Logout voluntario también queda fuera: ver `marcarCierreVoluntario`.
      /*
       * ANTES DE EXPULSAR, COMPROBAR SI LA SESION MURIO DE VERDAD.
       *
       * Activar contexto ROTA el sid. Las peticiones que ya volaban con la
       * cookie anterior reciben 401 — y no basta con protegerlas mientras dura
       * la rotacion, porque el 401 puede LLEGAR DESPUES de que la rotacion haya
       * terminado. Medido con el DAST el 16-09-2026:
       *
       *   POST /contexts/actions/activate -> 200   (la ventana se cierra aqui)
       *   GET  /admin/platform            -> 401   (llega despues, sin proteger)
       *
       * Una ventana temporal nunca cubre eso: la peticion sale antes de rotar y
       * responde despues. Asi que no se mide el tiempo, se pregunta el hecho: se
       * consulta `GET /session`, que es la unica autoridad sobre si hay sesion.
       *
       *   · Si HAY sesion, el 401 era de la carrera. Se repite la peticion con
       *     la cookie nueva y quien llamo recibe su dato, no un error. Hace
       *     falta porque `WorkQueue` monta con `useEffect(..., [])` y
       *     `NeedsList` con `[estado]`: ninguno depende de la sesion, asi que no
       *     vuelven a pedir nunca y el error se queda pintado.
       *   · Si NO hay sesion, caduco de verdad y entonces si se expulsa.
       *
       * UNA sola vez (`yaReintentada`): si el segundo intento tambien da 401 con
       * sesion viva, el problema es otro y esconderlo tras una rueda girando
       * seria peor.
       */
      if (
        response.status === 401 &&
        !yaReintentada &&
        typeof window !== 'undefined' &&
        path !== '/session' &&
        !cierreVoluntarioEnCurso
      ) {
        /*
         * PRIMERO esperar la rotacion, DESPUES preguntar.
         *
         * Sin esta espera la comprobacion tambien corre la carrera. Medido con
         * el DAST el 16-09-2026:
         *
         *   GET  /admin/platform -> 401   (el sid viejo ya murio)
         *   POST activate        -> 200   (la cookie NUEVA se aplica aqui)
         *   GET  /session        -> 401   (se pregunto antes, con la vieja)
         *
         * El 401 de la peticion en vuelo llega mientras `activate` todavia no ha
         * respondido, asi que el navegador aun tiene la cookie anterior y
         * `/session` contesta que no hay sesion. Preguntar entonces es preguntar
         * al vacio: hay que dejar que la rotacion acabe y que el Set-Cookie se
         * aplique.
         */
        const rotacion = esperaDeRotacion();
        if (rotacion) await rotacion;

        if (await laSesionSigueViva()) {
          return this.pedir<T>(path, options, true);
        }
      }

      if (
        response.status === 401 &&
        typeof window !== 'undefined' &&
        path !== '/session' &&
        !cierreVoluntarioEnCurso
      ) {
        redirigirAPuertaUnica();
      }

      throw error;
    }

    if (response.status === 204) {
      return { cuerpo: undefined as T, respuesta: response };
    }

    return { cuerpo: (await response.json()) as T, respuesta: response };
  }

  async get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'GET' });
  }

  /**
   * Igual que `get`, pero además devuelve cuántas filas hay EN TOTAL.
   *
   * Existe porque `request` hace `response.json()` y tira las cabeceras, y el
   * API ya calcula el total de los listados que acota: lo manda en
   * `X-Total-Count` y hasta hoy no lo leía nadie. El dato existía y no llegaba.
   *
   * Sin esto, una lista cortada en el tope se lee igual que una lista completa.
   * Es el mismo defecto que la pantalla de organizaciones ya evita diciendo su
   * corte; aquí se puede hacer mejor, porque el número verdadero viaja.
   *
   * `total` es `null` cuando la cabecera no viene —hoy sólo la emite `/needs`—.
   * Null NO es cero: significa «no sé cuántas hay», y quien lo consuma no debe
   * afirmar un número que no tiene.
   */
  async getConTotal<T>(path: string): Promise<{ datos: T; total: number | null }> {
    const { cuerpo, respuesta } = await this.pedir<T>(path, { method: 'GET' });
    const crudo = respuesta.headers.get('X-Total-Count');
    if (crudo === null) return { datos: cuerpo, total: null };
    const total = Number(crudo);
    // Una cabecera presente pero ilegible es «no sé», no cero.
    return { datos: cuerpo, total: Number.isFinite(total) ? total : null };
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
      headers: { 'Idempotency-Key': claveDeIdempotencia() },
    });
  }

  /**
   * `POST` con la clave de idempotencia QUE MANDA QUIEN LLAMA (#005, T011).
   *
   * `post` genera una clave nueva por llamada, que es lo correcto para casi
   * todo: dos intenciones distintas no son la misma operación. Pero hay
   * formularios donde la clave representa EL ENVÍO, no la llamada: el
   * formulario del canal la genera una vez al montarse y la reutiliza en cada
   * reintento, y el servidor devuelve el borrador ya creado en vez de crear una
   * ráfaga (T009). Sin esto, un reintento tras un fallo de red crearía un
   * segundo borrador.
   */
  async postConIdempotencia<T>(path: string, body: unknown, clave: string): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Idempotency-Key': clave },
    });
  }

  async postForm<T>(path: string, form: FormData): Promise<T> {
    const response = await pedirSinFugas(`${this.baseUrl}${path}`, {
      method: 'POST',
      body: form,
      credentials: 'include',
      headers: { 'Idempotency-Key': claveDeIdempotencia() },
    });
    if (!response.ok) throw await errorDeRespuesta(response);
    return response.json() as Promise<T>;
  }

  async patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  /**
   * `PUT` reemplaza entero; `PATCH` toca lo que le mandes. La diferencia no es
   * de estilo: la cobertura territorial (ADR-075) se declara completa —«opero
   * aquí, aquí y aquí»— y mandar una lista vacía tiene que borrarla toda.
   *
   * Por eso el cuerpo va SIEMPRE, aunque sea un objeto con una lista vacía:
   * `body ? … : undefined` —como en `patch`— convertiría «no cubro nada» en «no
   * mandes nada», y el servidor no puede distinguirlos.
   */
  async put<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, { method: 'PUT', body: JSON.stringify(body) });
  }

  /**
   * Era el único verbo que faltaba, y su ausencia se pagó dos veces: tanto
   * `services/training.ts` como `services/agreements.ts` acabaron con una copia
   * local de doce líneas repitiendo el envelope de error, la cookie y el 204,
   * cada una con su comentario diciendo que añadir esto se había pedido aparte.
   * Dos apaños del mismo hueco es el momento de tapar el hueco.
   *
   * El 401 lo maneja `request`, igual que los demás verbos: una sesión caducada
   * al borrar vuelve a la puerta única en vez de dejar un error suelto que cada
   * pantalla interprete a su manera.
   */
  async delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' });
  }
}

export const apiClient = new ApiClient();
