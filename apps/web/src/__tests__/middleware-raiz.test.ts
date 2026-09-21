// @vitest-environment node
/**
 * La raíz de la plataforma NO es una pantalla — medido el 21-09-2026.
 *
 * Desde que la portada se mudó a `apps/landing` (`6549b24`), `/` no tiene
 * página en `apps/web`. Seguía en la lista de rutas públicas, así que el
 * middleware la dejaba pasar y quien escribía la dirección a secas veía «Aquí
 * no hay nada», el 404 de producto. En producción también, y el vigía en verde.
 *
 * Esto fija las dos salidas y que ninguna sea «dejar pasar»: una raíz que
 * vuelva a la lista pública volvería a caer en el 404 sin que nada lo dijera.
 */
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '../middleware';
import { esRutaPublica } from '../rutas-publicas';

const pedir = (ruta: string, conSesion: boolean) =>
  new NextRequest(`http://localhost:3000${ruta}`, {
    headers: conSesion ? { cookie: 'vt_sid=sid-de-prueba' } : {},
  });

const destinoDe = (res: Response) => {
  const location = res.headers.get('location');
  return location ? new URL(location) : null;
};

describe('la raíz de la plataforma', () => {
  it('sin sesión va a /login, y sin redirect_to: la raíz no es un destino al que volver', () => {
    const res = middleware(pedir('/', false));
    expect(res.status).toBe(307);
    const destino = destinoDe(res);
    expect(destino?.pathname).toBe('/login');
    expect(destino?.search).toBe('');
  });

  it('con sesión va a /mi-trabajo', () => {
    const res = middleware(pedir('/', true));
    expect(res.status).toBe(307);
    expect(destinoDe(res)?.pathname).toBe('/mi-trabajo');
  });

  it('ya no está en la lista de rutas públicas, que es lo que la mandaba al 404', () => {
    expect(esRutaPublica('/')).toBe(false);
    // Y la lista sigue sirviendo a lo que sí es público.
    expect(esRutaPublica('/login')).toBe(true);
    expect(esRutaPublica('/auth/callback')).toBe(true);
  });

  it('una ruta protegida sin sesión sigue yendo a /login CON su redirect_to', () => {
    const destino = destinoDe(middleware(pedir('/memberships', false)));
    expect(destino?.pathname).toBe('/login');
    expect(destino?.searchParams.get('redirect_to')).toBe('/memberships');
  });
});
