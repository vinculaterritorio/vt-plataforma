/**
 * Quien YA tiene sesión no ve la portada de marketing: va a su trabajo.
 *
 * Esta es la única regla de ruta que necesita la portada, y viene de
 * `apps/web/src/middleware.ts`, donde sigue viviendo para el resto del
 * producto. Al servirse `/` desde esta aplicación, aquel middleware deja de
 * alcanzarla; sin esta copia el comportamiento no daría error, simplemente
 * desaparecería: todo el mundo vería siempre la página pública, también con la
 * sesión abierta.
 *
 * **La presencia de la cookie NO es autoridad**, igual que en la plataforma.
 * Aquí no se valida nada: una cookie caducada o revocada llega igual y acaba en
 * `/login` por la puerta de la plataforma. Esto sólo evita enseñar marketing a
 * quien ya entró, y le ahorra un clic.
 *
 * **Depende de que portada y plataforma compartan dominio** (variante 3a).
 * `vt_sid` se emite sin atributo `Domain`, así que es host-only: servida desde
 * otro host, esta función nunca vería la cookie y dejaría de redirigir sin que
 * nada se queje.
 */
import { NextResponse, type NextRequest } from 'next/server';

const COOKIE_SESION = 'vt_sid';

export function middleware(request: NextRequest) {
  if (!request.cookies.has(COOKIE_SESION)) {
    return NextResponse.next();
  }

  const destino = request.nextUrl.clone();
  destino.pathname = '/mi-trabajo';
  // Sin la cadena de consulta: un `?utm_source=` de campaña no tiene nada que
  // hacer colgando de la pantalla de trabajo.
  destino.search = '';
  return NextResponse.redirect(destino);
}

export const config = {
  /** Esta aplicación sólo sirve la portada, así que sólo hay una ruta que mirar. */
  matcher: ['/'],
};
