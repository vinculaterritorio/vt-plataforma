/**
 * El cliente de las cifras del territorio — #332 pieza D.
 *
 * Una ruta, sin parámetros ni identificador de organización: el alcance lo
 * decide el servidor con la sesión y la relación vigente (ADR-026), y la
 * respuesta se entrega tal cual — la supresión small-N ya vino de la base.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from './api';
import { obtenerCifrasDelTerritorio } from './cifrasDelTerritorio';

vi.mock('./api', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

beforeEach(() => vi.resetAllMocks());

describe('obtenerCifrasDelTerritorio', () => {
  it('pide la ruta del contrato, sin parámetros, y devuelve lo que llega sin tocarlo', async () => {
    const respuesta = { kind: 'territorial', celdas: [{ valor: null, suprimida: true }] };
    vi.mocked(apiClient.get).mockResolvedValue(respuesta);
    await expect(obtenerCifrasDelTerritorio()).resolves.toBe(respuesta);
    expect(vi.mocked(apiClient.get).mock.calls).toEqual([['/regional-observation/indicators']]);
  });
});
