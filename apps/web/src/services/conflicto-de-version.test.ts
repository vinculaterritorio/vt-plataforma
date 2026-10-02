/**
 * La versión leída viaja en cada escritura, y el 409 de versión se reconoce —
 * B-06, #316.
 *
 * Con el cliente HTTP de verdad y `fetch` doblado: lo que se mide es el cuerpo
 * que sale por la red y el error que vuelve, no una función aislada. Los
 * cuerpos de error son los que el API responde hoy (medidos en
 * `apps/api/src/bloqueo-optimista-http.test.ts`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { applySuggestion, convertNeedToChallenge, updateNeed } from './needs';
import { updateChallenge } from './challenges';
import { esConflictoDeVersion } from './conflicto-de-version';

const respuesta = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const fetchDoblado = vi.fn();

/** El cuerpo JSON de la única petición hecha. */
const cuerpoEnviado = () => {
  expect(fetchDoblado).toHaveBeenCalledTimes(1);
  const init = fetchDoblado.mock.calls[0][1] as RequestInit;
  return { ruta: fetchDoblado.mock.calls[0][0] as string, metodo: init.method, cuerpo: JSON.parse(String(init.body)) };
};

beforeEach(() => {
  fetchDoblado.mockReset().mockImplementation(async () => respuesta(200, { id: 'x', version: 4 }));
  vi.stubGlobal('fetch', fetchDoblado);
});
afterEach(() => vi.unstubAllGlobals());

describe('la versión leída viaja como `expectedVersion`', () => {
  it('al guardar una necesidad', async () => {
    await updateNeed('n-1', { title: 'T', expectedVersion: 3 });
    const { ruta, metodo, cuerpo } = cuerpoEnviado();
    expect(ruta).toBe('/api/v1/needs/n-1');
    expect(metodo).toBe('PATCH');
    expect(cuerpo).toEqual({ title: 'T', expectedVersion: 3 });
  });

  it('al guardar un desafío', async () => {
    await updateChallenge('c-1', { objective: 'O', expectedVersion: 7 });
    const { ruta, metodo, cuerpo } = cuerpoEnviado();
    expect(ruta).toBe('/api/v1/challenges/c-1');
    expect(metodo).toBe('PATCH');
    expect(cuerpo).toEqual({ objective: 'O', expectedVersion: 7 });
  });

  it('al aplicar una sugerencia', async () => {
    await applySuggestion('n-1', 'sug-1', 'texto', 'applied', 3);
    expect(cuerpoEnviado().cuerpo).toEqual({
      suggestionId: 'sug-1',
      finalText: 'texto',
      disposition: 'applied',
      expectedVersion: 3,
    });
  });

  it('descartar una sugerencia no la manda: no escribe la necesidad', async () => {
    await applySuggestion('n-1', 'sug-1', 'texto', 'discarded');
    expect(cuerpoEnviado().cuerpo).not.toHaveProperty('expectedVersion');
  });

  it('al convertir: la versión de la necesidad que se convierte', async () => {
    await convertNeedToChallenge('n-1', { title: 'T', objective: 'O', scope: 'S', expectedVersion: 3 });
    const { ruta, cuerpo } = cuerpoEnviado();
    expect(ruta).toBe('/api/v1/needs/n-1/actions/convert');
    expect(cuerpo.expectedVersion).toBe(3);
  });
});

describe('esConflictoDeVersion', () => {
  const error = (code: string, details?: unknown) => ({
    error: { code, message: 'texto para la persona', correlationId: 'c-1', ...(details ? { details } : {}) },
  });

  it('reconoce el 409 que nombra `expectedVersion`', async () => {
    fetchDoblado.mockImplementation(async () =>
      respuesta(409, error('VT_CONFLICT', [{ field: 'expectedVersion' }])),
    );
    const err = await updateNeed('n-1', { title: 'T', expectedVersion: 3 }).catch((e) => e);
    expect(esConflictoDeVersion(err)).toBe(true);
    // El mensaje del API sigue siendo legible por si alguna pantalla lo pinta.
    expect((err as Error).message).toBe('texto para la persona');
  });

  it('NO confunde el otro 409 de la ruta: «ya no está en borrador»', async () => {
    fetchDoblado.mockImplementation(async () => respuesta(409, error('VT_CONFLICT')));
    const err = await updateNeed('n-1', { title: 'T', expectedVersion: 3 }).catch((e) => e);
    expect(esConflictoDeVersion(err)).toBe(false);
  });

  it('NO confunde un 400 por `expectedVersion` mal formado', async () => {
    fetchDoblado.mockImplementation(async () =>
      respuesta(400, error('VT_VALIDATION_FAILED', [{ field: 'expectedVersion' }])),
    );
    const err = await updateChallenge('c-1', { expectedVersion: 3 }).catch((e) => e);
    expect(esConflictoDeVersion(err)).toBe(false);
  });

  it.each([null, undefined, 'texto', new Error('sin estado'), { status: 409 }, { status: 409, details: 'x' }])(
    'no revienta con %o',
    (valor) => {
      expect(esConflictoDeVersion(valor)).toBe(false);
    },
  );
});
