/**
 * #329 · `propiedadDe` falla cerrado: sólo `true` explícito es «propia».
 */
import { describe, it, expect } from 'vitest';
import { esPropia, propiedadDe } from './propiedad';

describe('#329 · de quién es, según el contrato', () => {
  it('`true` es propia y `false` es ajena', () => {
    expect(propiedadDe({ ownedByActiveOrganization: true })).toBe('propia');
    expect(propiedadDe({ ownedByActiveOrganization: false })).toBe('ajena');
  });

  it('el campo AUSENTE no es propia: es «sin confirmar»', () => {
    expect(propiedadDe({})).toBe('sin-confirmar');
    expect(esPropia({})).toBe(false);
  });

  it.each([null, undefined, 'true', 'false', 1, 0, {}, []])(
    'un valor que no es booleano (%j) tampoco es propia ni ajena',
    (valor) => {
      expect(propiedadDe({ ownedByActiveOrganization: valor })).toBe('sin-confirmar');
      expect(esPropia({ ownedByActiveOrganization: valor })).toBe(false);
    },
  );

  it('`esPropia` sólo es cierto con `true`', () => {
    expect(esPropia({ ownedByActiveOrganization: true })).toBe(true);
    expect(esPropia({ ownedByActiveOrganization: false })).toBe(false);
  });
});
