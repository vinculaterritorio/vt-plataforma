/**
 * El aviso que la edición le deja al listado es de UN solo uso (#344 punto 2,
 * criterio 2): sobrevive a la navegación edición → listado y no reaparece al
 * recargar.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  dejarAvisoAlVolver,
  recogerAvisoAlVolver,
  tipoDeAviso,
  type AvisoAlVolver,
} from './aviso-de-capacidad';

const CLAVE = 'vt:capacidades:aviso-al-volver';
/** La membresía con la que se guarda y con la que se llega al listado. */
const M = 'm-1';
const aviso = (over: Partial<AvisoAlVolver> = {}): AvisoAlVolver => ({
  tipo: 'sello_anulado',
  titulo: 'Laboratorio de suelos',
  compartida: false,
  ...over,
});

beforeEach(() => {
  window.sessionStorage.clear();
  // Vacía también el respaldo en memoria de una prueba anterior.
  recogerAvisoAlVolver(M);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('tipoDeAviso · lo que dijo el servidor, sin deducir nada', () => {
  it.each(['sello_anulado', 'revision_anulada'] as const)('«%s» es él mismo', (codigo) => {
    expect(tipoDeAviso(codigo)).toBe(codigo);
  });

  it('null es «no anuló nada»: guardada', () => {
    expect(tipoDeAviso(null)).toBe('guardada');
  });

  it('undefined (un API que no manda el campo) no se lee como anulación', () => {
    expect(tipoDeAviso(undefined)).toBe('guardada');
  });

  it('un código que la web todavía no conoce avisa igual, sin inventar cuál fue', () => {
    expect(tipoDeAviso('dictamen_caducado')).toBe('anulacion');
  });

  it('una cadena vacía no es un código', () => {
    expect(tipoDeAviso('  ')).toBe('guardada');
  });

  describe('cuando el servidor NO dice nada (campo ausente), no se anuncia «guardada» a secas si el estado cambió (H-1)', () => {
    it('ausente y el estado devuelto difiere del cargado: `estado_cambio`', () => {
      expect(tipoDeAviso(undefined, { antes: 'validada', despues: 'declarada' })).toBe('estado_cambio');
      expect(tipoDeAviso(undefined, { antes: 'en_revision', despues: 'declarada' })).toBe('estado_cambio');
    });

    it('ausente y el estado es el mismo: `guardada`', () => {
      expect(tipoDeAviso(undefined, { antes: 'declarada', despues: 'declarada' })).toBe('guardada');
    });

    it('ausente y la respuesta tampoco trae estado: no se inventa un cambio', () => {
      expect(tipoDeAviso(undefined, { antes: 'validada', despues: undefined })).toBe('guardada');
      expect(tipoDeAviso(undefined, { antes: 'validada', despues: null })).toBe('guardada');
    });

    it('`null` EXPLÍCITO manda aunque el estado difiera: el servidor dijo que no anuló nada', () => {
      // Alguien quitó la validación entretanto. Esta edición no anuló nada, y
      // el servidor lo sabe: aquí comparar sería atribuírselo a quien guarda.
      expect(tipoDeAviso(null, { antes: 'validada', despues: 'declarada' })).toBe('guardada');
    });

    it('un código manda sobre los estados, sean los que sean', () => {
      expect(tipoDeAviso('sello_anulado', { antes: 'declarada', despues: 'declarada' })).toBe('sello_anulado');
    });
  });
});

describe('dejar y recoger', () => {
  it('lo que se deja se recoge igual', () => {
    dejarAvisoAlVolver(aviso({ compartida: true }), M);
    expect(recogerAvisoAlVolver(M)).toEqual(aviso({ compartida: true }));
  });

  it('es de un solo uso: la segunda lectura —una recarga— no encuentra nada', () => {
    dejarAvisoAlVolver(aviso(), M);
    expect(recogerAvisoAlVolver(M)).not.toBeNull();
    expect(recogerAvisoAlVolver(M)).toBeNull();
    expect(window.sessionStorage.getItem(CLAVE)).toBeNull();
  });

  it('sin nada que recoger devuelve null', () => {
    expect(recogerAvisoAlVolver(M)).toBeNull();
  });

  it('el último que se deja es el que vale', () => {
    dejarAvisoAlVolver(aviso({ titulo: 'Primera' }), M);
    dejarAvisoAlVolver(aviso({ titulo: 'Segunda', tipo: 'guardada' }), M);
    expect(recogerAvisoAlVolver(M)).toEqual(aviso({ titulo: 'Segunda', tipo: 'guardada' }));
  });

  it('un aviso viejo no aparece en otra visita: caduca a los dos minutos', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-13T12:00:00Z'));
    dejarAvisoAlVolver(aviso(), M);
    vi.setSystemTime(new Date('2026-10-13T12:02:01Z'));
    expect(recogerAvisoAlVolver(M)).toBeNull();
    // Y se borró igual: no se queda esperando a la siguiente.
    expect(window.sessionStorage.getItem(CLAVE)).toBeNull();
  });

  it('dentro de la vigencia sí aparece', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-13T12:00:00Z'));
    dejarAvisoAlVolver(aviso(), M);
    vi.setSystemTime(new Date('2026-10-13T12:01:30Z'));
    expect(recogerAvisoAlVolver(M)).toEqual(aviso());
  });
});

describe('el aviso tiene dueño: la membresía con la que se guardó (H-4 del CONTRA)', () => {
  // `sessionStorage` es de la pestaña, no del contexto. Sin dueño, quien
  // cambiaba de contexto tras guardar leía en el listado de OTRA organización
  // el aviso de una capacidad que desde ahí quizá ni se ve.
  it('dejar con una membresía y recoger con otra da null', () => {
    dejarAvisoAlVolver(aviso(), 'm-de-la-universidad');
    expect(recogerAvisoAlVolver('m-de-la-secretaria')).toBeNull();
  });

  it('y no se queda guardado «para cuando vuelva»: descartar también lo borra', () => {
    dejarAvisoAlVolver(aviso(), 'm-de-la-universidad');
    expect(recogerAvisoAlVolver('m-de-la-secretaria')).toBeNull();
    expect(window.sessionStorage.getItem(CLAVE)).toBeNull();
    // Ni siquiera su dueña lo encuentra después: entre medias hubo otro contexto.
    expect(recogerAvisoAlVolver('m-de-la-universidad')).toBeNull();
  });

  it.each([null, undefined, ''])('sin saber con qué membresía se llega (%s), no se pinta', (quien) => {
    dejarAvisoAlVolver(aviso(), M);
    expect(recogerAvisoAlVolver(quien)).toBeNull();
  });

  it('un aviso guardado sin dueño —el de una versión anterior de la web— se descarta', () => {
    window.sessionStorage.setItem(
      CLAVE,
      JSON.stringify({ tipo: 'sello_anulado', titulo: 'X', compartida: false, en: Date.now() }),
    );
    expect(recogerAvisoAlVolver(M)).toBeNull();
  });

  it('lo que se guarda es la membresía, no una persona ni el identificador de la capacidad', () => {
    dejarAvisoAlVolver(aviso(), M);
    const guardado = JSON.parse(window.sessionStorage.getItem(CLAVE) ?? '{}') as Record<string, unknown>;
    expect(Object.keys(guardado).sort()).toEqual(['compartida', 'de', 'en', 'tipo', 'titulo']);
    expect(guardado.de).toBe(M);
  });

  it('sin almacenamiento, el respaldo en memoria también respeta al dueño', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    dejarAvisoAlVolver(aviso(), 'm-de-la-universidad');
    expect(recogerAvisoAlVolver('m-de-la-secretaria')).toBeNull();
  });
});

describe('lo que hay en el almacenamiento no es de fiar', () => {
  const poner = (valor: unknown) =>
    window.sessionStorage.setItem(CLAVE, typeof valor === 'string' ? valor : JSON.stringify(valor));
  const ahora = () => Date.now();

  it.each([
    ['algo que no es JSON', '{no es json'],
    ['un valor que no es un objeto', '"hola"'],
    ['null', 'null'],
  ])('%s se ignora', (_que, crudo) => {
    poner(crudo);
    expect(recogerAvisoAlVolver(M)).toBeNull();
    expect(window.sessionStorage.getItem(CLAVE)).toBeNull();
  });

  it('un tipo que no existe se ignora', () => {
    poner({ tipo: 'validada_por_arte_de_magia', titulo: 'X', compartida: false, de: M, en: ahora() });
    expect(recogerAvisoAlVolver(M)).toBeNull();
  });

  it('sin título se ignora: no hay de qué avisar', () => {
    poner({ tipo: 'sello_anulado', titulo: '   ', compartida: false, de: M, en: ahora() });
    expect(recogerAvisoAlVolver(M)).toBeNull();
  });

  it('sin hora, o con una hora del futuro, se ignora', () => {
    poner({ tipo: 'sello_anulado', titulo: 'X', compartida: false, de: M });
    expect(recogerAvisoAlVolver(M)).toBeNull();
    poner({ tipo: 'sello_anulado', titulo: 'X', compartida: false, de: M, en: ahora() + 60 * 60 * 1000 });
    expect(recogerAvisoAlVolver(M)).toBeNull();
  });

  it('`compartida` sólo es cierta con un true de verdad', () => {
    poner({ tipo: 'guardada', titulo: 'X', compartida: 'sí', de: M, en: ahora() });
    expect(recogerAvisoAlVolver(M)).toEqual({ tipo: 'guardada', titulo: 'X', compartida: false });
  });
});

describe('sin almacenamiento (modo privado estricto)', () => {
  it('el aviso sigue llegando por memoria, y sigue siendo de un solo uso', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    dejarAvisoAlVolver(aviso({ tipo: 'revision_anulada' }), M);
    expect(recogerAvisoAlVolver(M)).toEqual(aviso({ tipo: 'revision_anulada' }));
    expect(recogerAvisoAlVolver(M)).toBeNull();
  });
});
