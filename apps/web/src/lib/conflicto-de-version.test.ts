/**
 * `esConflictoDeVersion` (#316): el 409 de «otra persona guardó» se decide por
 * `error.details[0].reason`, que el API marca desde f618ee1, y entonces no se
 * relee nada. SIN motivo conocido (un API anterior a ese cambio, durante la
 * ventana en que la web se despliega antes que el API) se relee el recurso y se
 * decide con hechos. Nunca por la frase del servidor.
 */
import { describe, it, expect, vi } from 'vitest';
import { esConflicto, esConflictoDeVersion, motivoDelConflicto } from './conflicto-de-version';

const error409 = (details: unknown, mensaje = 'La necesidad fue modificada por otro usuario.') =>
  Object.assign(new Error(mensaje), { code: 'VT_CONFLICT', status: 409, details });
const editable = (r: { status: string }) => r.status === 'draft';
/** Una relectura que, si se llegara a usar, diría lo CONTRARIO del motivo. */
const releerDiria = (version: number, status: string) => vi.fn(async () => ({ version, status }));

describe('motivoDelConflicto', () => {
  it('lee `version_mismatch` y `not_draft`', () => {
    expect(motivoDelConflicto(error409([{ reason: 'version_mismatch' }]))).toBe('version_mismatch');
    expect(motivoDelConflicto(error409([{ reason: 'not_draft' }]))).toBe('not_draft');
  });

  it('sin `reason`, o con uno que este cliente no conoce: null', () => {
    const sinMotivo = [
      error409([]),
      error409(undefined),
      error409(null),
      error409('version_mismatch'),
      error409([{ field: 'title' }]),
      error409([null]),
      error409([{ reason: 'locked_by_review' }]),
    ];
    for (const e of sinMotivo) {
      expect(esConflicto(e)).toBe(true);
      expect(motivoDelConflicto(e)).toBeNull();
    }
  });
});

describe('esConflictoDeVersion · con el motivo en la respuesta NO se relee', () => {
  it('version_mismatch: es de versión, con cero relecturas', async () => {
    // La relectura diría «misma versión»: si se usara, saldría false.
    const releer = releerDiria(3, 'draft');
    const e = error409([{ reason: 'version_mismatch' }]);
    expect(await esConflictoDeVersion(e, 3, releer, editable)).toBe(true);
    expect(releer).not.toHaveBeenCalled();
  });

  it('not_draft: es de estado, no de versión, diga lo que diga la frase; cero relecturas', async () => {
    // La relectura diría «otra versión y editable»: si se usara, saldría true.
    const releer = releerDiria(4, 'draft');
    const e = error409([{ reason: 'not_draft' }], 'fue modificada por otro usuario');
    expect(await esConflictoDeVersion(e, 3, releer, editable)).toBe(false);
    expect(releer).not.toHaveBeenCalled();
  });
});

describe('esConflictoDeVersion · sin motivo (API anterior): se relee y se decide con hechos', () => {
  const SIN_MOTIVO: Array<[string, unknown]> = [
    ['sin `details`', undefined],
    ['con `details` vacío', []],
    ['con un motivo desconocido', [{ reason: 'locked_by_review' }]],
  ];

  for (const [como, details] of SIN_MOTIVO) {
    it(`${como} · el servidor va por otra versión y sigue editable: sí, con UNA relectura`, async () => {
      const releer = releerDiria(4, 'draft');
      expect(await esConflictoDeVersion(error409(details), 3, releer, editable)).toBe(true);
      expect(releer).toHaveBeenCalledTimes(1);
    });
  }

  it('el recurso ya no es editable: es de estado, no de versión (aunque la versión también difiera)', async () => {
    const releer = releerDiria(4, 'converted');
    expect(await esConflictoDeVersion(error409(undefined), 3, releer, editable)).toBe(false);
    expect(releer).toHaveBeenCalledTimes(1);
  });

  it('misma versión en el servidor: no se afirma nada, diga lo que diga la frase', async () => {
    const releer = releerDiria(3, 'draft');
    expect(await esConflictoDeVersion(error409(undefined), 3, releer, editable)).toBe(false);
  });

  it('no se pudo releer: no se afirma lo que no se midió', async () => {
    const releer = vi.fn(async (): Promise<{ version: number; status: string }> => {
      throw new Error('sin red');
    });
    expect(await esConflictoDeVersion(error409(undefined), 3, releer, editable)).toBe(false);
    expect(releer).toHaveBeenCalledTimes(1);
  });
});

describe('esConflictoDeVersion · lo que no es un 409 VT_CONFLICT', () => {
  it('ni lee el motivo ni relee', async () => {
    const marcado = [{ reason: 'version_mismatch' }];
    const releer = releerDiria(9, 'draft');
    const otros = [
      Object.assign(new Error('x'), { code: 'VT_VALIDATION_FAILED', status: 400, details: marcado }),
      Object.assign(new Error('x'), { code: 'VT_NEED_ALREADY_CONVERTED', status: 409, details: marcado }),
      new Error('sin estado'),
      null,
    ];
    for (const e of otros) {
      expect(esConflicto(e)).toBe(false);
      expect(motivoDelConflicto(e)).toBeNull();
      expect(await esConflictoDeVersion(e, 3, releer, editable)).toBe(false);
    }
    expect(releer).not.toHaveBeenCalled();
  });
});
