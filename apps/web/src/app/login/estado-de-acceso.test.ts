/**
 * «El servicio de acceso no responde» no es «el acceso no está configurado»
 * (#310).
 *
 * Las tres salidas malas de la consulta —red caída, 5xx, 404 del proxy—
 * devolvían lo mismo que un entorno sin proveedor, y `/login` decía «El acceso
 * todavía no está habilitado»: una afirmación sobre la configuración hecha sin
 * haber podido preguntar. Aquí se fija que son dos respuestas distintas y que
 * cada una dice lo suyo.
 */
import { describe, it, expect, vi } from 'vitest';
import { consultarEstadoDeAcceso, textoSinAcceso } from './estado-de-acceso';

const BASE = 'http://localhost:3000';

const responde = (status: number, cuerpo: unknown) =>
  vi.fn(async () =>
    new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), {
      status,
      headers: { 'Content-Type': typeof cuerpo === 'string' ? 'text/html' : 'application/json' },
    }),
  ) as unknown as typeof fetch;

describe('consultarEstadoDeAcceso', () => {
  it('pregunta a /auth/providers, sin caché', async () => {
    const pedir = responde(200, { mode: 'google' });
    await consultarEstadoDeAcceso(BASE, pedir);
    expect(pedir).toHaveBeenCalledWith(`${BASE}/api/v1/auth/providers`, { cache: 'no-store' });
  });

  it('el API contesta que hay proveedor → se puede entrar', async () => {
    const estado = await consultarEstadoDeAcceso(BASE, responde(200, { mode: 'google' }));
    expect(estado).toEqual({ disponible: true, sinRespuesta: false, desarrollo: [] });
  });

  it('el API contesta que NO hay proveedor → no configurado, pero sí respondió', async () => {
    const estado = await consultarEstadoDeAcceso(BASE, responde(200, { mode: 'none' }));
    expect(estado.disponible).toBe(false);
    expect(estado.sinRespuesta, 'contestó: no es un fallo del servicio').toBe(false);
  });

  it.each([
    ['la red no llega', () => vi.fn(async () => Promise.reject(new TypeError('fetch failed')))],
    ['el API da 503', () => responde(503, { error: {} })],
    ['el API da 500', () => responde(500, { error: {} })],
    ['el proxy no resuelve (404)', () => responde(404, '<html>Not found</html>')],
    ['responde 200 con HTML, no JSON', () => responde(200, '<html>proxy</html>')],
  ])('%s → «no responde», NO «no configurado»', async (_caso, fabricar) => {
    const estado = await consultarEstadoDeAcceso(BASE, fabricar() as unknown as typeof fetch);
    expect(estado.sinRespuesta).toBe(true);
    expect(estado.disponible).toBe(false);
    // Y con el servicio caído no se ofrece la puerta de desarrollo.
    expect(estado.desarrollo).toEqual([]);
  });

  it('conserva la entrada de desarrollo que el API anuncia', async () => {
    const persona = { identityId: 'i-1', displayName: 'María', contextos: 2, ruta: '/x' };
    const estado = await consultarEstadoDeAcceso(
      BASE,
      responde(200, { mode: 'none', desarrollo: [persona] }),
    );
    expect(estado.desarrollo).toEqual([persona]);
  });
});

describe('textoSinAcceso', () => {
  it('sin respuesta: dice que el servicio no responde, que no es la cuenta, y ofrece reintentar', () => {
    const t = textoSinAcceso({ sinRespuesta: true });
    expect(t.titulo).toBe('El servicio de acceso no responde');
    expect(t.mensaje).toMatch(/No es un problema de tu cuenta/);
    expect(t.mensaje).toMatch(/vuelve a intentarlo/);
    expect(t.reintentar).toBe(true);
    // No afirma nada sobre la configuración: no se sabe.
    expect(`${t.titulo} ${t.mensaje}`).not.toMatch(/habilitado|configurado/);
  });

  it('respondió que no hay proveedor: dice que no está habilitado, y reintentar no arregla nada', () => {
    const t = textoSinAcceso({ sinRespuesta: false });
    expect(t.titulo).toBe('El acceso todavía no está habilitado');
    expect(t.mensaje).toMatch(/Avisa a quien administra la plataforma/);
    expect(t.reintentar).toBe(false);
  });

  it('ninguno de los dos enseña un código ni el nombre de un servicio', () => {
    for (const sinRespuesta of [true, false]) {
      const t = textoSinAcceso({ sinRespuesta });
      expect(`${t.titulo} ${t.mensaje}`).not.toMatch(/VT_|\b5\d\d\b|Railway|Vercel|API|fetch/);
    }
  });
});
