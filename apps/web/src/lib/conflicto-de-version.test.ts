/**
 * `esConflictoDeVersion` (#316): el 409 de «otra persona guardó» se decide
 * releyendo el recurso, no por la frase del servidor. Las cinco ramas.
 */
import { describe, it, expect, vi } from 'vitest';
import { esConflicto, esConflictoDeVersion } from './conflicto-de-version';

const error409 = (mensaje = 'La necesidad fue modificada por otro usuario.') =>
  Object.assign(new Error(mensaje), { code: 'VT_CONFLICT', status: 409 });
const editable = (r: { status: string }) => r.status === 'draft';

describe('esConflictoDeVersion', () => {
  it('409 y el servidor va por otra versión, aún editable: sí', async () => {
    const releer = vi.fn(async () => ({ version: 4, status: 'draft' }));
    expect(await esConflictoDeVersion(error409(), 3, releer, editable)).toBe(true);
    expect(releer).toHaveBeenCalledTimes(1);
  });

  it('409 pero el recurso ya no es editable: es de estado, no de versión (aunque la versión también difiera)', async () => {
    const releer = async () => ({ version: 4, status: 'converted' });
    expect(await esConflictoDeVersion(error409(), 3, releer, editable)).toBe(false);
  });

  it('409 con la misma versión en el servidor: no, diga lo que diga la frase', async () => {
    const releer = async () => ({ version: 3, status: 'draft' });
    expect(await esConflictoDeVersion(error409(), 3, releer, editable)).toBe(false);
  });

  it('409 y no se pudo releer: no se afirma lo que no se midió', async () => {
    const releer = async () => {
      throw new Error('sin red');
    };
    expect(await esConflictoDeVersion(error409(), 3, releer, editable)).toBe(false);
  });

  it('lo que no es un 409 VT_CONFLICT ni siquiera relee', async () => {
    const releer = vi.fn(async () => ({ version: 9, status: 'draft' }));
    const otros = [
      Object.assign(new Error('x'), { code: 'VT_VALIDATION_FAILED', status: 400 }),
      Object.assign(new Error('x'), { code: 'VT_NEED_ALREADY_CONVERTED', status: 409 }),
      new Error('sin estado'),
      null,
    ];
    for (const e of otros) {
      expect(esConflicto(e)).toBe(false);
      expect(await esConflictoDeVersion(e, 3, releer, editable)).toBe(false);
    }
    expect(releer).not.toHaveBeenCalled();
  });
});
