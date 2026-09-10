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

const COOKIE_SESION = 'vt_sid';

/** Rutas que existen precisamente para quien no tiene sesión. */
const RUTAS_PUBLICAS = ['/', '/login', '/auth/callback'];

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith('/.well-known')) {
    return NextResponse.next();
  }

  if (RUTAS_PUBLICAS.some((ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`))) {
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
   * Todo menos los recursos de Next, la API (que se defiende sola con 401),
   * `/.well-known` y los archivos estáticos. Sin este filtro el middleware
   * correría también para cada imagen, que es trabajo por nada.
   *
   * Las tipografías van en la lista por una razón más grave que el rendimiento: sin
   * cookie, un `.woff2` recibía el 307 a /login, el navegador lo bloqueaba por CORS
   * y la landing —que es pública— se pintaba con la fuente de sistema.
   *
   * `/.well-known` es la sonda de Automatic Workspace Folders de Chromium. Sin
   * cookie, Edge recibía un 307 a `/login` y lo leía como carpeta del proyecto:
   * «Unable to add filesystem: <illegal path>». No es una ruta de producto.
   */
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|\\.well-known|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf|eot)$).*)',
  ],
};
