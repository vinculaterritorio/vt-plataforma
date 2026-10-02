/**
 * Lo que la persona lee cuando la llamada falla (dictamen UI/UX, H-01).
 *
 * Todas las pantallas pintan `err.message`. Hasta el 01-10-2026, sin red se
 * leía «Failed to fetch» y ante un 502 con HTML, «Unexpected token '<'…»:
 * mensajes del motor, en inglés y sin decir qué hacer. Se arregla en el cliente,
 * que es el único sitio por el que pasan todas.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './api';

const originalFetch = globalThis.fetch;

function respuesta(status: number, cuerpo: string, tipo = 'application/json'): Response {
  return new Response(cuerpo, { status, headers: { 'content-type': tipo } });
}

describe('apiClient: errores legibles', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('sin red no se lee «Failed to fetch»: dice qué pasó y qué hacer', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    const error = await apiClient.get('/needs').catch((e: unknown) => e as Error & { code?: string; status?: number });

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toMatch(/failed to fetch/i);
    expect((error as Error).message).toMatch(/No se pudo conectar/);
    expect((error as Error).message).toMatch(/inténtalo de nuevo/);
    expect((error as { code?: string }).code).toBe('VT_SIN_CONEXION');
    expect((error as { status?: number }).status).toBe(0);
  });

  it('un 502 con HTML de un proxy no revienta como error de JSON', async () => {
    globalThis.fetch = vi.fn(async () =>
      respuesta(502, '<html><body>Bad Gateway</body></html>', 'text/html'),
    ) as typeof fetch;

    const error = (await apiClient.get('/needs').catch((e: unknown) => e)) as Error & { status?: number };

    expect(error.message).not.toMatch(/Unexpected token|JSON/);
    expect(error.message).toMatch(/servidor no pudo atender/);
    expect(error.status).toBe(502);
  });

  it('un 4xx cuyo cuerpo no es el del API tampoco deja pasar el mensaje del motor', async () => {
    globalThis.fetch = vi.fn(async () => respuesta(404, 'not found', 'text/plain')) as typeof fetch;

    const error = (await apiClient.get('/needs/x').catch((e: unknown) => e)) as Error & { status?: number };

    expect(error.message).not.toMatch(/Unexpected token|JSON/);
    expect(error.message).toMatch(/no se pudo leer/);
    expect(error.status).toBe(404);
  });

  it('el mensaje que el API sí redactó pasa intacto, con su código y su campo', async () => {
    globalThis.fetch = vi.fn(async () =>
      respuesta(
        400,
        JSON.stringify({
          error: {
            code: 'VT_VALIDATION_FAILED',
            message: 'La comuna indicada no existe en el catálogo.',
            details: [{ field: 'communeCut' }],
          },
        }),
      ),
    ) as typeof fetch;

    const error = (await apiClient.post('/needs', {}).catch((e: unknown) => e)) as Error & {
      code?: string;
      status?: number;
      details?: Array<{ field?: string }>;
    };

    expect(error.message).toBe('La comuna indicada no existe en el catálogo.');
    expect(error.code).toBe('VT_VALIDATION_FAILED');
    expect(error.status).toBe(400);
    expect(error.details?.[0]?.field).toBe('communeCut');
  });

  it('una petición cancelada a propósito no se disfraza de fallo de red', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new DOMException('aborted', 'AbortError');
    }) as typeof fetch;

    const error = (await apiClient.get('/needs').catch((e: unknown) => e)) as Error;
    expect(error.name).toBe('AbortError');
  });
});
