/**
 * El cliente de los procesos de la región observada — #331.
 *
 * Lo que se fija es el contrato del camino: las dos rutas de
 * `regional-observation`, sin identificador de organización en el cliente
 * (el alcance lo decide el servidor con la sesión y la relación vigente,
 * ADR-026), y el tipo de `@vt/contracts` entregado tal cual — la supresión
 * small-N ya vino hecha de la base (0116) y aquí no se recorta ni se rellena.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from './api';
import { listarProcesosObservados, obtenerProcesoObservado } from './procesos';

vi.mock('./api', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

beforeEach(() => vi.resetAllMocks());

describe('listarProcesosObservados', () => {
  it('pide la lista por su ruta, sin parámetros ni identificador de organización', async () => {
    vi.mocked(apiClient.get).mockResolvedValue([]);
    await listarProcesosObservados();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiClient.get).mock.calls[0]).toEqual(['/regional-observation/challenges']);
  });
});

describe('obtenerProcesoObservado', () => {
  it('pide la ficha por el id de la ruta, escapado', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ challengeId: 'c-1' });
    await obtenerProcesoObservado('c-1');
    expect(vi.mocked(apiClient.get).mock.calls[0]).toEqual([
      '/regional-observation/challenges/c-1',
    ]);
  });
});
