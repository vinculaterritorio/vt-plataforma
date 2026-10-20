/**
 * El cliente del conteo territorial — #332 (I-11).
 *
 * `GET /network/by-region` es del gobierno regional y de la plataforma. Para
 * el resto responde 403 `VT_AUTH_FORBIDDEN`, y eso —sólo eso— se convierte en
 * `null` («esta sesión no ve el territorio»). Cualquier otro fallo se relanza:
 * convertirlo también en `null` haría que la pantalla explicara «es del
 * gobierno regional» a quien lo es pero tiene el contexto caído, o a todos
 * cuando el servidor da 500.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from './api';
import { getTerritorioDeLaRed } from './network';

vi.mock('./api', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

beforeEach(() => vi.resetAllMocks());

/** Un error con la forma que deja `errorDeRespuesta` (services/api.ts). */
const errorDelApi = (status: number, code: string) =>
  Object.assign(new Error(`fallo ${status}`), { status, code });

describe('getTerritorioDeLaRed', () => {
  it('pide la ruta propia, sin identificador de organización, y entrega lo que llega', async () => {
    const terr = { byRegion: [{ region: 'Ñuble', total: 7 }], umbralSmallN: 5 };
    vi.mocked(apiClient.get).mockResolvedValue(terr);
    await expect(getTerritorioDeLaRed()).resolves.toEqual(terr);
    expect(vi.mocked(apiClient.get).mock.calls).toEqual([['/network/by-region']]);
  });

  it('403 de permiso (VT_AUTH_FORBIDDEN) → null: la sesión no ve el territorio', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(errorDelApi(403, 'VT_AUTH_FORBIDDEN'));
    await expect(getTerritorioDeLaRed()).resolves.toBeNull();
  });

  it('403 sin contexto (VT_CONTEXT_INVALID) se relanza: no es la reserva de #332', async () => {
    const e = errorDelApi(403, 'VT_CONTEXT_INVALID');
    vi.mocked(apiClient.get).mockRejectedValue(e);
    await expect(getTerritorioDeLaRed()).rejects.toBe(e);
  });

  it('500 se relanza: un fallo del servidor no se disfraza de «no tienes permiso»', async () => {
    const e = errorDelApi(500, 'VT_INTERNAL');
    vi.mocked(apiClient.get).mockRejectedValue(e);
    await expect(getTerritorioDeLaRed()).rejects.toBe(e);
  });

  it('sin conexión (status 0) se relanza', async () => {
    const e = errorDelApi(0, 'VT_SIN_CONEXION');
    vi.mocked(apiClient.get).mockRejectedValue(e);
    await expect(getTerritorioDeLaRed()).rejects.toBe(e);
  });
});
