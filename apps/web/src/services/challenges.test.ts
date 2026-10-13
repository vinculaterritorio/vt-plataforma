/**
 * El cliente de desafíos, por el lado de la organización INVITADA — 0089, #343.
 *
 * Lo que se mide es la regla que decide qué es «invitado»: lo dice `access`,
 * que pone el servidor. No lo dice la ruta que se pidió, ni que venga una
 * lista de invitaciones.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { apiClient } from './api';
import {
  leidoPorInvitacion,
  listInvitedChallenges,
  reviewChallenge,
  TOPE_DEL_LISTADO,
} from './challenges';

vi.mock('./api', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));

beforeEach(() => vi.resetAllMocks());

const desafio = (over: Record<string, unknown> = {}) => ({
  id: 'ch-1',
  needId: null,
  title: 'Riego tecnificado en berries',
  objective: null,
  scope: null,
  status: 'published',
  visibility: 'ecosystem',
  priority: null,
  infoRequest: null,
  infoRequestedAt: null,
  reviewedAt: null,
  sentToMatchingAt: null,
  closedAt: null,
  closureReason: null,
  createdAt: '2026-09-01T10:00:00.000Z',
  version: 1,
  ...over,
});

describe('leidoPorInvitacion', () => {
  it('sólo `access: "invitation"` es una invitación', () => {
    expect(leidoPorInvitacion({ access: 'invitation' })).toBe(true);
    expect(leidoPorInvitacion({ access: 'owner' })).toBe(false);
    expect(leidoPorInvitacion({ access: 'admissibility_review' })).toBe(false);
  });

  it('sin `access` —un API anterior a la 0089— no es una invitación', () => {
    expect(leidoPorInvitacion({})).toBe(false);
    expect(leidoPorInvitacion(null)).toBe(false);
    expect(leidoPorInvitacion(undefined)).toBe(false);
  });
});

describe('listInvitedChallenges', () => {
  it('pide la lista de invitados con el tope explícito, y sin ningún identificador de organización', async () => {
    vi.mocked(apiClient.get).mockResolvedValue([]);
    await listInvitedChallenges();
    expect(apiClient.get).toHaveBeenCalledTimes(1);
    const ruta = vi.mocked(apiClient.get).mock.calls[0]![0];
    expect(ruta).toBe(`/challenges?scope=invited&limit=${TOPE_DEL_LISTADO}`);
    // ADR-026: la organización la pone el servidor desde la sesión.
    expect(ruta).not.toMatch(/organi[sz]ation/i);
  });

  it('devuelve los que el servidor marca como invitación, con sus invitaciones', async () => {
    const invitado = desafio({
      access: 'invitation',
      ownedByActiveOrganization: false,
      receivedInvitations: [{ id: 'inv-1', status: 'enviada' }],
    });
    vi.mocked(apiClient.get).mockResolvedValue([invitado]);
    expect(await listInvitedChallenges()).toEqual([invitado]);
  });

  /*
   * La ventana de despliegue: empujar `main` publica la web y no el API. Un API
   * anterior a la 0089 no conoce `scope`, lo ignora y responde 200 con los
   * desafíos PROPIOS. Sin el filtro, la pantalla los pintaría bajo «te
   * invitaron» y «no es de tu organización».
   */
  it('CONTRA: un API que ignora `scope` y devuelve los propios no los hace pasar por invitados', async () => {
    vi.mocked(apiClient.get).mockResolvedValue([
      // Como los entrega un API anterior a la 0089: sin `access`.
      desafio({ id: 'propio-1', ownedByActiveOrganization: true }),
      desafio({ id: 'propio-2' }),
    ]);
    expect(await listInvitedChallenges()).toEqual([]);
  });

  it('CONTRA: tampoco pasan por invitados los propios ni los que se revisan, aunque vengan en esa respuesta', async () => {
    const invitado = desafio({ id: 'ajeno', access: 'invitation' });
    vi.mocked(apiClient.get).mockResolvedValue([
      desafio({ id: 'propio', access: 'owner', receivedInvitations: [{ id: 'inv-x' }] }),
      desafio({ id: 'en-revision', access: 'admissibility_review' }),
      invitado,
    ]);
    expect(await listInvitedChallenges()).toEqual([invitado]);
  });

  it('el fallo se propaga: «no se pudo leer» no se convierte en «no te han invitado»', async () => {
    vi.mocked(apiClient.get).mockRejectedValue(new Error('No se pudo conectar con el servidor.'));
    await expect(listInvitedChallenges()).rejects.toThrow('No se pudo conectar con el servidor.');
  });
});

describe('reviewChallenge · qué viaja en el cuerpo (#350)', () => {
  const RUTA = '/challenges/ch-1/actions/review';
  /** El cuerpo como sale por la red: `JSON.stringify` es lo que hace el cliente. */
  const cuerpoEnviado = () => JSON.stringify(vi.mocked(apiClient.post).mock.calls[0]![1]);

  it('declarar admisible envía sólo el resultado: ni nota, ni cadena vacía', async () => {
    vi.mocked(apiClient.post).mockResolvedValue(desafio({ status: 'admissible' }));
    await reviewChallenge('ch-1', 'admisible');
    expect(apiClient.post).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiClient.post).mock.calls[0]![0]).toBe(RUTA);
    // La nota no se guarda con «admisible» (concilio del 13-10-2026): la
    // pantalla no la manda, y esto fija el cuerpo exacto.
    expect(cuerpoEnviado()).toBe('{"outcome":"admisible"}');
  });

  it('el otro lado: pedir antecedentes y declarar inadmisible sí llevan la nota', async () => {
    vi.mocked(apiClient.post).mockResolvedValue(desafio({ status: 'draft' }));
    await reviewChallenge('ch-1', 'antecedentes', 'Falta el volumen anual de fruta.');
    expect(cuerpoEnviado()).toBe(
      '{"outcome":"antecedentes","note":"Falta el volumen anual de fruta."}',
    );
    vi.mocked(apiClient.post).mockClear();
    await reviewChallenge('ch-1', 'inadmisible', 'No corresponde al territorio del piloto.');
    expect(cuerpoEnviado()).toBe(
      '{"outcome":"inadmisible","note":"No corresponde al territorio del piloto."}',
    );
  });
});
