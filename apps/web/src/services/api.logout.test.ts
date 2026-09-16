/**
 * Expulsión por 401 vs cierre voluntario.
 *
 * El cliente traducía TODO 401 (salvo GET /session) a
 * `/login?reason=expirada&redirect_to=…`. Tras «Cerrar sesión» eso competía con
 * el logoutUrl y ganaba: el usuario veía «Tu sesión caducó».
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  marcarCierreVoluntario,
  _resetCierreVoluntarioParaPruebas,
} from './api';

describe('apiClient: 401 y cierre voluntario', () => {
  const assign = vi.fn();
  const originalFetch = globalThis.fetch;
  const originalLocation = window.location;

  beforeEach(() => {
    _resetCierreVoluntarioParaPruebas();
    assign.mockReset();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        pathname: '/mi-trabajo',
        search: '',
        origin: 'http://localhost:3000',
        assign,
      },
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    _resetCierreVoluntarioParaPruebas();
  });

  it('un 401 en recurso protegido manda reason=expirada y redirect_to', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: 'VT_AUTH_REQUIRED', message: 'Sin sesión', correlationId: 'c1' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as typeof fetch;

    await expect(apiClient.get('/needs')).rejects.toThrow();
    expect(assign).toHaveBeenCalledTimes(1);
    const destino = String(assign.mock.calls[0][0]);
    expect(destino).toContain('/login');
    expect(destino).toContain('reason=expirada');
    expect(destino).toContain('redirect_to=%2Fmi-trabajo');
  });

  it('durante cierre voluntario el 401 NO redirige como expirada', async () => {
    marcarCierreVoluntario();
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: 'VT_AUTH_REQUIRED', message: 'Sin sesión', correlationId: 'c2' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as typeof fetch;

    await expect(apiClient.get('/needs')).rejects.toThrow();
    expect(assign).not.toHaveBeenCalled();
  });

  it('GET /session con 401 nunca expulsa (pregunta, no expulsión)', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: 'VT_AUTH_REQUIRED', message: 'Sin sesión', correlationId: 'c3' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as typeof fetch;

    await expect(apiClient.get('/session')).rejects.toThrow();
    expect(assign).not.toHaveBeenCalled();
  });
});
