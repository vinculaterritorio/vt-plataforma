/**
 * Guarda de entrada del portal — S-001, WF-01.
 *
 * Una sola puerta: cualquier ruta del producto sin cookie de sesión termina en
 * `/login`, con la ruta original en `redirect_to` para volver exactamente donde se
 * iba. Esto ocurre en el servidor, antes de pintar nada; sin esto la persona ve la
 * pantalla, luego el esqueleto, luego un aviso de que no tiene sesión.
 *
 * **La presencia de la cookie NO es autoridad.** Aquí no se valida nada: el
 * middleware no puede consultar la sesión del servidor, y una cookie caducada o
 * revocada llega igual. Quien decide sigue siendo la API, que responde 401 y el
 * cliente traduce a «tu sesión caducó» (ADR-026: la autoridad nunca es del cliente).
 * Esto es sólo para no mostrar una pantalla que no se va a poder usar.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { esRutaPublica } from '@/rutas-publicas';

const COOKIE_SESION = 'vt_sid';

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  /*
   * Quien YA tiene sesión no ve la portada de marketing: va a su trabajo.
   *
   * Esto lo hacía la landing desde el navegador, con un `useEffect` que pedía
   * `/api/v1/session` y redirigía si respondía 200. Funcionaba, y tenía un
   * precio que sólo se ve ejecutando: a un visitante ANÓNIMO —que es la razón
   * de existir de una landing pública— ese `fetch` le devuelve 401, y el
   * navegador lo escribe en la consola como error. Medido en la suite de
   * navegador del 07-09-2026: `pantallas.spec.ts > / monta sin errores` recogía
   * CUATRO «401 Unauthorized» en la primera visita.
   *
   * La decisión es de ruta, así que se toma donde se toman las de ruta y antes
   * de pintar: sin petición, sin 401, sin consola sucia, y sin el parpadeo de
   * ver la portada un instante antes de que el efecto redirija.
   *
   * Vale la misma advertencia de la cabecera: la cookie NO es autoridad. Si está
   * caducada, `/mi-trabajo` pasa por la puerta de abajo, la API responde 401 y
   * el destino acaba siendo `/login`. Un rodeo de una petición, y sólo para
   * quien trae una cookie muerta.
   */
  /*
   * Y quien NO tiene sesión va a entrar, no a «Aquí no hay nada».
   *
   * La raíz dejó de tener página el 14-09-2026 (`6549b24`): la portada se mudó
   * entera a `apps/landing`, que sirve `vinculaterritorio.cl`. Su CONTRA lo
   * dejó escrito --«la plataforma responde 404 en la raíz hasta que el enrutado
   * esté puesto»-- y el enrutado no llegó. `/` siguió en la lista de rutas
   * públicas, así que el middleware la dejaba pasar a una ruta sin página: quien
   * escribía `plataforma.vinculaterritorio.cl` a secas veía el 404 de producto,
   * el que dice «la página no existe o es de otra organización». Medido el
   * 21-09-2026 en local y en producción (prerenderizado, con caché de días), y
   * el vigía en verde porque sólo mira que responda 200.
   *
   * Sin `redirect_to`: la raíz no es un destino al que volver.
   */
  if (pathname === '/') {
    const destino = request.nextUrl.clone();
    destino.pathname = request.cookies.has(COOKIE_SESION) ? '/mi-trabajo' : '/login';
    destino.search = '';
    return NextResponse.redirect(destino);
  }

  if (esRutaPublica(pathname)) {
    return NextResponse.next();
  }

  if (request.cookies.has(COOKIE_SESION)) {
    return NextResponse.next();
  }

  const destino = request.nextUrl.clone();
  destino.pathname = '/login';
  destino.search = '';
  // Sólo la ruta interna; el destino se vuelve a validar en el servidor.
  destino.searchParams.set('redirect_to', `${pathname}${search}`);
  return NextResponse.redirect(destino);
}

export const config = {
  /**
   * Todo menos los recursos de Next, la API (que se defiende sola con 401) y los
   * archivos estáticos. Sin este filtro el middleware correría también para cada
   * imagen, que es trabajo por nada.
   *
   * Las tipografías van en la lista por una razón más grave que el rendimiento: sin
   * cookie, un `.woff2` recibía el 307 a /login, el navegador lo bloqueaba por CORS
   * y la landing —que es pública— se pintaba con la fuente de sistema.
   */
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf|eot)$).*)',
  ],
};
