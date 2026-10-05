/**
 * `esConflictoDeVersion` (#316): el 409 de «otra persona guardó» se decide por
 * `error.details[0].reason`, que el API marca desde f618ee1. Ni por la frase del
 * servidor ni releyendo el recurso.
 */
import { describe, it, expect } from 'vitest';
import { esConflicto, esConflictoDeVersion, motivoDelConflicto } from './conflicto-de-version';

const error409 = (details: unknown, mensaje = 'La necesidad fue modificada por otro usuario.') =>
  Object.assign(new Error(mensaje), { code: 'VT_CONFLICT', status: 409, details });

describe('motivoDelConflicto', () => {
  it('version_mismatch: es un conflicto de versión', () => {
    const e = error409([{ reason: 'version_mismatch' }]);
    expect(motivoDelConflicto(e)).toBe('version_mismatch');
    expect(esConflictoDeVersion(e)).toBe(true);
  });

  it('not_draft: es de estado, no de versión, diga lo que diga la frase', () => {
    const e = error409([{ reason: 'not_draft' }], 'fue modificada por otro usuario');
    expect(motivoDelConflicto(e)).toBe('not_draft');
    expect(esConflictoDeVersion(e)).toBe(false);
  });

  it('sin `reason` (un API anterior, o un 409 de otra causa): no se afirma nada', () => {
    const sinMotivo = [
      error409([]),
      error409(undefined),
      error409(null),
      error409('version_mismatch'),
      error409([{ field: 'title' }]),
      error409([null]),
    ];
    for (const e of sinMotivo) {
      expect(esConflicto(e)).toBe(true);
      expect(motivoDelConflicto(e)).toBeNull();
      expect(esConflictoDeVersion(e)).toBe(false);
    }
  });

  it('un motivo que este cliente no conoce no se toma por uno de los dos', () => {
    const e = error409([{ reason: 'locked_by_review' }]);
    expect(motivoDelConflicto(e)).toBeNull();
    expect(esConflictoDeVersion(e)).toBe(false);
  });

  it('el motivo sólo se lee de un 409 VT_CONFLICT', () => {
    const marcado = [{ reason: 'version_mismatch' }];
    const otros = [
      Object.assign(new Error('x'), { code: 'VT_VALIDATION_FAILED', status: 400, details: marcado }),
      Object.assign(new Error('x'), { code: 'VT_NEED_ALREADY_CONVERTED', status: 409, details: marcado }),
      new Error('sin estado'),
      null,
    ];
    for (const e of otros) {
      expect(esConflicto(e)).toBe(false);
      expect(motivoDelConflicto(e)).toBeNull();
      expect(esConflictoDeVersion(e)).toBe(false);
    }
  });
});
