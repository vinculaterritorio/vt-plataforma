/**
 * Un 401 durante la rotación del sid NO es una sesión caducada.
 *
 * ───────────────────────────────────────────────────── DE DÓNDE SALE ESTO
 *
 * Activar contexto ROTA el identificador de sesión —defensa contra fijación de
 * sesión, `context.controller.ts`—. El sid viejo muere en ese instante, y toda
 * petición que ya volaba con la cookie anterior recibe 401.
 *
 * En `/mi-trabajo` eran tres a la vez: `/admin/platform`, `/needs` y
 * `/work-queue` (la primera se retiró en #346; las otras dos siguen saliendo
 * juntas). Medido en el log de la API el 16-09-2026:
 *
 *   13:45:19.460  sesión creada (la rotación salió bien)
 *   13:45:19.468  GET /admin/platform → 401   (8 ms después)
 *
 * Sin el candado, ese 401 se leía como «tu sesión caducó» y expulsaba a /login
 * a alguien cuya sesión acababa de renovarse. Es el bucle de ingreso en local.
 *
 * Lo que se fija aquí es la distinción, no el silencio: la petición sigue
 * fallando y quien la hizo se entera. Lo único que no ocurre es la navegación.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  marcarRotacionDeSesion,
  hayRotacionEnCurso,
  _resetRotacionParaPruebas,
} from './api';

beforeEach(() => _resetRotacionParaPruebas());
afterEach(() => _resetRotacionParaPruebas());

describe('la ventana de rotación', () => {
  it('empieza cerrada', () => {
    expect(hayRotacionEnCurso()).toBe(false);
  });

  it('se abre al marcar y se cierra al soltar', () => {
    const cerrar = marcarRotacionDeSesion();
    expect(hayRotacionEnCurso()).toBe(true);
    cerrar();
    expect(hayRotacionEnCurso()).toBe(false);
  });

  it('aguanta dos rotaciones solapadas sin cerrarse antes de tiempo', () => {
    // El caso de StrictMode y el del doble clic: dos activaciones a la vez.
    // Si la primera en terminar cerrara la ventana, la segunda dejaría sus
    // peticiones sin protección — que es el defecto original con otro disfraz.
    const cerrarA = marcarRotacionDeSesion();
    const cerrarB = marcarRotacionDeSesion();
    expect(hayRotacionEnCurso()).toBe(true);
    cerrarA();
    expect(hayRotacionEnCurso()).toBe(true);
    cerrarB();
    expect(hayRotacionEnCurso()).toBe(false);
  });

  it('cerrar dos veces la misma ventana no descuenta de más', () => {
    // `finally` puede correr más de una vez en un camino de error raro. Sin
    // esta guarda, el contador bajaría por debajo de cero y la SIGUIENTE
    // rotación empezaría desprotegida.
    const cerrarA = marcarRotacionDeSesion();
    const cerrarB = marcarRotacionDeSesion();
    cerrarA();
    cerrarA();
    cerrarA();
    expect(hayRotacionEnCurso()).toBe(true);
    cerrarB();
    expect(hayRotacionEnCurso()).toBe(false);
  });

  it('nunca queda en negativo', () => {
    const cerrar = marcarRotacionDeSesion();
    cerrar();
    cerrar();
    marcarRotacionDeSesion();
    expect(hayRotacionEnCurso()).toBe(true);
  });
});

describe('el 401 durante la rotación no navega a /login', () => {
  const irA = vi.fn();

  beforeEach(() => {
    irA.mockReset();
    vi.stubGlobal('window', {
      location: {
        origin: 'http://localhost:3000',
        pathname: '/mi-trabajo',
        search: '',
        assign: irA,
        replace: irA,
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('fuera de la ventana, un 401 sí manda a la puerta única', async () => {
    // Control: sin esto, la prueba de abajo pasaría aunque el candado no
    // existiera, porque nunca se navegaría.
    //
    // NO se usa `/session`: `api.ts:180` la excluye a propósito del redirector
    // —la petición que pregunta si hay sesión no puede expulsarte por que no la
    // haya—. Se usa una ruta del caso real, `/work-queue`. (El caso se midió
    // con `/admin/platform`, que se retiró en #346.)
    const { apiClient } = await import('./api');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 'VT_AUTH_REQUIRED', message: 'x' } }),
        text: async () => '',
      }),
    );
    await apiClient.get('/work-queue').catch(() => {});
    expect(irA).toHaveBeenCalled();
  });

  it('dentro de la ventana, el 401 se REINTENTA y devuelve el dato', async () => {
    // La segunda llamada de `fetch` que cuenta esta prueba es la comprobacion
    // `GET /session`; la tercera es el reintento real. Ver `laSesionSigueViva`.
    /*
     * Esto es lo que faltaba en la primera versión del arreglo.
     *
     * Evitar la expulsión no bastaba: `WorkQueue` monta con `useEffect(..., [])`
     * y `NeedsList` con `[estado]` — ninguno depende de la sesión, así que NO
     * vuelven a pedir nunca. El 401 de la carrera se quedaba pintado como «No se
     * pudieron cargar las necesidades» hasta recargar a mano. Cambiábamos un
     * bucle por una pantalla rota.
     *
     * Medido con HTTP real contra la API el 16-09-2026: tras rotar, la misma
     * petición con el sid viejo responde 401 «Sesión requerida».
     */
    const { apiClient } = await import('./api');
    let llamadas = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        // `/session` es la comprobacion: dice que la sesion SIGUE VIVA, que es
        // lo que autoriza el reintento.
        if (String(url).endsWith('/session')) {
          return { ok: true, status: 200, json: async () => ({ identityId: 'x' }) };
        }
        llamadas += 1;
        // La primera lleva la cookie vieja; la segunda, ya rotada, funciona.
        if (llamadas === 1) {
          return {
            ok: false,
            status: 401,
            json: async () => ({ error: { code: 'VT_AUTH_REQUIRED', message: 'x' } }),
            text: async () => '',
          };
        }
        return { ok: true, status: 200, json: async () => ({ items: ['una necesidad'] }) };
      }),
    );

    const cerrar = marcarRotacionDeSesion();
    const enVuelo = apiClient.get('/needs');
    // La rotación termina mientras la petición espera, como en el producto.
    setTimeout(cerrar, 10);

    await expect(enVuelo).resolves.toEqual({ items: ['una necesidad'] });
    expect(llamadas).toBe(2);
    expect(irA).not.toHaveBeenCalled();
  });

  it('si la sesión murió de verdad, se expulsa', async () => {
    // `/session` responde 401 igual que el resto: la sesión no existe, el 401 no
    // era de la carrera, y entonces sí corresponde mandar a la puerta única.
    // Sin este caso, el arreglo escondería una sesión muerta tras un reintento.
    const { apiClient } = await import('./api');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 'VT_AUTH_REQUIRED', message: 'x' } }),
        text: async () => '',
      }),
    );
    const cerrar = marcarRotacionDeSesion();
    const enVuelo = apiClient.get('/needs').catch(() => 'falló');
    setTimeout(cerrar, 10);
    await enVuelo;
    expect(irA).toHaveBeenCalled();
  });

  it('con la sesión viva, el 401 se reintenta una sola vez', async () => {
    // El reintento es UNA vez (`yaReintentada`). Si el segundo intento también
    // da 401 con sesión viva, el problema es otro y reintentar en bucle lo
    // escondería tras una rueda girando.
    const { apiClient } = await import('./api');
    let llamadas = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (String(url).endsWith('/session')) {
          return { ok: true, status: 200, json: async () => ({ identityId: 'x' }) };
        }
        llamadas += 1;
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { code: 'VT_AUTH_REQUIRED', message: 'x' } }),
          text: async () => '',
        };
      }),
    );
    await apiClient.get('/needs').catch(() => {});
    // Dos: el intento original y UN reintento. Ni uno más.
    expect(llamadas).toBe(2);
  });

  /*
   * Aquí había una prueba de «dentro de la ventana, el 401 no navega» que
   * dejaba la petición fallar. Se retira: describía la PRIMERA versión del
   * arreglo, que evitaba la expulsión y dejaba el error llegar a la pantalla.
   * Ese comportamiento ya no existe —ahora se reintenta— y la prueba se
   * bloqueaba esperando una rotación que ella misma cerraba después. Lo que
   * afirmaba lo cubre el caso del reintento, que además comprueba que el dato
   * llega.
   */
});
