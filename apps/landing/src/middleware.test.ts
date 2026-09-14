/**
 * Quien YA tiene sesión no ve la portada de marketing: va a su trabajo.
 *
 * Hoy esto lo hace `apps/web/src/middleware.ts:43`. Al separar la portada, esa
 * línea deja de alcanzarla —el enrutado manda `/` a esta aplicación y el
 * middleware de la plataforma ya no la ve—, así que el comportamiento hay que
 * traerlo aquí o se pierde.
 *
 * Y se perdería EN SILENCIO: nadie recibe un error, simplemente todo el mundo
 * ve siempre la página pública, también con la sesión abierta. Es el modo de
 * fallo más caro de este proyecto, el que se ve bien mientras está roto.
 *
 * La cookie `vt_sid` se emite SIN atributo `Domain`, así que es host-only: esto
 * sólo puede funcionar si la portada se sirve bajo el MISMO dominio que la
 * plataforma (variante 3a). Si algún día se mueve a otro host, esta prueba
 * seguirá pasando en jsdom y el producto estará roto — por eso queda escrito
 * aquí.
 *
 * Se prueba por los dos lados: con cookie debe redirigir, y sin cookie debe
 * dejar ver la portada. Un control probado por un solo lado puede estar roto y
 * se ve igual.
 */
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from './middleware';

const peticion = (cookie?: string) =>
  new NextRequest('https://vinculaterritorio.cl/', {
    headers: cookie ? { cookie } : {},
  });

describe('middleware de la portada', () => {
  it('manda a /mi-trabajo a quien trae cookie de sesión', () => {
    const respuesta = middleware(peticion('vt_sid=deadbeef'));

    expect(respuesta.status).toBe(307);
    expect(respuesta.headers.get('location')).toBe(
      'https://vinculaterritorio.cl/mi-trabajo',
    );
  });

  it('deja ver la portada a quien no trae cookie', () => {
    const respuesta = middleware(peticion());

    expect(respuesta.headers.get('location')).toBeNull();
  });

  it('no arrastra la cadena de consulta al destino', () => {
    /*
     * La original limpia `search` antes de redirigir. Un `?utm_source=...` de
     * campaña no tiene nada que hacer colgando de la pantalla de trabajo.
     */
    const conCampana = new NextRequest(
      'https://vinculaterritorio.cl/?utm_source=boletin',
      { headers: { cookie: 'vt_sid=deadbeef' } },
    );

    expect(middleware(conCampana).headers.get('location')).toBe(
      'https://vinculaterritorio.cl/mi-trabajo',
    );
  });
});
