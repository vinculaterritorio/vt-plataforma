/**
 * Qué viaja en el PATCH de una capacidad: sólo lo que cambió (#344 punto 2,
 * criterio 6 del paso «Web» del acta del concilio del 09-10-2026).
 *
 * Hasta el 13-10-2026 la página mandaba siempre sus cinco campos. Aquí se fija
 * la comparación, que tiene que dar lo mismo que la del servidor
 * (`comparable` en `capability.service.ts`): si la web diera por cambiado lo
 * que el servidor da por igual, anunciaría un guardado que no escribió nada.
 */
import { describe, it, expect } from 'vitest';
import { camposCambiados, hayCambios, type CamposDelFormulario } from './cambios-de-capacidad';
import type { Capability } from '@/services/capabilities';

const capacidad = (over: Partial<Capability> = {}): Capability => ({
  id: 'cap-1',
  organizationId: 'org-1',
  organizationName: 'Universidad del Biobío',
  subjectType: 'organizacion',
  subjectUnit: null,
  personName: null,
  title: 'Laboratorio de Fabricación',
  description: 'Prototipado rápido y corte láser',
  taxonomyId: null,
  taxonomyLabel: null,
  validationStatus: 'declarada',
  visibility: 'institucional',
  availability: 'Lunes a viernes',
  ownedByMe: true,
  createdAt: '2026-10-01T12:00:00.000Z',
  ...over,
});

/** El formulario tal como queda al cargar esa capacidad, sin tocar nada. */
const formularioDe = (c: Capability, over: Partial<CamposDelFormulario> = {}): CamposDelFormulario => ({
  title: c.title,
  description: c.description ?? '',
  subjectType: c.subjectType,
  subjectUnit: c.subjectUnit ?? '',
  taxonomyId: c.taxonomyId ?? '',
  ...over,
});

const TAX_A = '0a000000-0000-4000-8000-00000000000a';
const TAX_B = '0b000000-0000-4000-8000-00000000000b';

describe('camposCambiados · sólo lo que cambió', () => {
  it('sin tocar nada no hay nada que mandar', () => {
    const c = capacidad();
    expect(camposCambiados(c, formularioDe(c))).toEqual({});
    expect(hayCambios(camposCambiados(c, formularioDe(c)))).toBe(false);
  });

  it('vaciar un campo cuenta como cambio aunque su valor sea null', () => {
    // `{ description: null }` tiene una clave: hay algo que guardar.
    const c = capacidad();
    expect(hayCambios(camposCambiados(c, formularioDe(c, { description: '' })))).toBe(true);
  });

  it.each([
    ['organización', capacidad()],
    ['unidad', capacidad({ subjectType: 'unidad', subjectUnit: 'Facultad de Ingeniería' })],
    ['persona', capacidad({ subjectType: 'persona', personName: 'María Fuentes' })],
    ['con categoría', capacidad({ taxonomyId: TAX_A })],
    ['sin descripción', capacidad({ description: null })],
  ])('sin tocar nada, una capacidad de %s tampoco manda nada', (_caso, c) => {
    expect(camposCambiados(c, formularioDe(c))).toEqual({});
  });

  it('cambiar un campo manda ESE campo y ninguno más', () => {
    const c = capacidad();
    expect(camposCambiados(c, formularioDe(c, { description: 'Descripción editada' }))).toEqual({
      description: 'Descripción editada',
    });
    expect(camposCambiados(c, formularioDe(c, { title: 'Otro título' }))).toEqual({
      title: 'Otro título',
    });
    expect(camposCambiados(c, formularioDe(c, { taxonomyId: TAX_A }))).toEqual({
      taxonomyId: TAX_A,
    });
  });

  it('nunca manda `availability`: esta página no la edita', () => {
    const c = capacidad();
    const cambios = camposCambiados(
      c,
      formularioDe(c, { title: 'Otro', description: 'Otra', taxonomyId: TAX_A }),
    );
    expect(Object.keys(cambios).sort()).toEqual(['description', 'taxonomyId', 'title']);
  });

  describe('lo que NO es un cambio', () => {
    it('espacios alrededor del título o de la descripción', () => {
      const c = capacidad();
      expect(
        camposCambiados(
          c,
          formularioDe(c, { title: `  ${c.title}  `, description: `\n${c.description}\t` }),
        ),
      ).toEqual({});
    });

    it('una descripción guardada con espacios (al registrar no se recorta) y dejada tal cual', () => {
      // `crearCapacidad` guarda la descripción sin recortar. La página la
      // enseña como está; sin normalizar los DOS lados, guardar sin tocar la
      // daría por cambiada y anularía un sello.
      const c = capacidad({ description: '  Con espacios guardados  ' });
      expect(camposCambiados(c, formularioDe(c))).toEqual({});
    });

    describe('otros saltos de línea', () => {
      // Un `<textarea>` devuelve siempre `\n`: el navegador convierte `\r\n` y
      // `\r` al asignar el valor. Lo guardado con `\r\n` volvía «cambiado» sin
      // que nadie tocara una tecla, y guardar anulaba el sello.
      const GUARDADA = 'Primera línea\r\nSegunda línea\r\n\r\nTercera';
      const DEL_TEXTAREA = 'Primera línea\nSegunda línea\n\nTercera';

      it('una descripción guardada con \\r\\n y devuelta por el textarea con \\n', () => {
        const c = capacidad({ description: GUARDADA });
        expect(camposCambiados(c, formularioDe(c, { description: DEL_TEXTAREA }))).toEqual({});
      });

      it('y al revés: guardada con \\n, escrita con \\r\\n', () => {
        const c = capacidad({ description: DEL_TEXTAREA });
        expect(camposCambiados(c, formularioDe(c, { description: GUARDADA }))).toEqual({});
      });

      it('con \\r suelto (el salto del Mac clásico) tampoco', () => {
        const c = capacidad({ description: 'Primera línea\rSegunda línea' });
        expect(
          camposCambiados(c, formularioDe(c, { description: 'Primera línea\nSegunda línea' })),
        ).toEqual({});
      });

      it('sobre una capacidad validada, eso es no mandar nada: el sello no se toca', () => {
        const c = capacidad({ description: GUARDADA, validationStatus: 'validada' });
        expect(hayCambios(camposCambiados(c, formularioDe(c, { description: DEL_TEXTAREA })))).toBe(false);
      });

      it('añadir o quitar un salto SÍ es un cambio', () => {
        const c = capacidad({ description: GUARDADA });
        expect(
          camposCambiados(c, formularioDe(c, { description: 'Primera línea\nSegunda línea\nTercera' })),
        ).toEqual({ description: 'Primera línea\nSegunda línea\nTercera' });
      });

      it('lo que se manda cuando sí cambia lleva los saltos ya igualados', () => {
        const c = capacidad({ description: GUARDADA });
        expect(
          camposCambiados(c, formularioDe(c, { description: 'Otra\r\ncosa' })),
        ).toEqual({ description: 'Otra\ncosa' });
      });
    });

    it('descripción vacía sobre una capacidad que no tenía descripción', () => {
      const c = capacidad({ description: null });
      expect(camposCambiados(c, formularioDe(c, { description: '   ' }))).toEqual({});
    });

    it('la misma categoría escrita con otras mayúsculas', () => {
      const c = capacidad({ taxonomyId: TAX_A });
      expect(camposCambiados(c, formularioDe(c, { taxonomyId: TAX_A.toUpperCase() }))).toEqual({});
    });

    it('lo que quede escrito en «unidad» cuando el tipo no es unidad', () => {
      // El campo se esconde al cambiar el tipo, pero su estado se queda.
      const c = capacidad();
      expect(camposCambiados(c, formularioDe(c, { subjectUnit: 'Resto de una prueba' }))).toEqual({});
    });
  });

  describe('vaciar es un cambio, y se manda como `null`', () => {
    it('borrar la descripción', () => {
      const c = capacidad();
      expect(camposCambiados(c, formularioDe(c, { description: '' }))).toEqual({ description: null });
    });

    it('quitar la categoría', () => {
      const c = capacidad({ taxonomyId: TAX_A });
      expect(camposCambiados(c, formularioDe(c, { taxonomyId: '' }))).toEqual({ taxonomyId: null });
    });

    it('cambiar de categoría manda la nueva', () => {
      const c = capacidad({ taxonomyId: TAX_A });
      expect(camposCambiados(c, formularioDe(c, { taxonomyId: TAX_B }))).toEqual({ taxonomyId: TAX_B });
    });
  });

  describe('el sujeto (CHECK capability_sujeto_coherente)', () => {
    it('pasar de organización a unidad manda el tipo Y la unidad, recortada', () => {
      const c = capacidad();
      expect(
        camposCambiados(c, formularioDe(c, { subjectType: 'unidad', subjectUnit: '  Facultad de Ingeniería ' })),
      ).toEqual({ subjectType: 'unidad', subjectUnit: 'Facultad de Ingeniería' });
    });

    it('cambiar sólo el nombre de la unidad no manda el tipo', () => {
      const c = capacidad({ subjectType: 'unidad', subjectUnit: 'Facultad de Ingeniería' });
      expect(camposCambiados(c, formularioDe(c, { subjectUnit: 'Facultad de Ciencias' }))).toEqual({
        subjectUnit: 'Facultad de Ciencias',
      });
    });

    it('salir de unidad manda sólo el tipo: la unidad la vacía el servidor', () => {
      const c = capacidad({ subjectType: 'unidad', subjectUnit: 'Facultad de Ingeniería' });
      expect(camposCambiados(c, formularioDe(c, { subjectType: 'organizacion' }))).toEqual({
        subjectType: 'organizacion',
      });
    });

    it('una capacidad de persona nunca manda sujeto, aunque el formulario traiga otro', () => {
      const c = capacidad({ subjectType: 'persona', personName: 'María Fuentes' });
      expect(
        camposCambiados(c, formularioDe(c, { subjectType: 'organizacion', subjectUnit: 'X', title: 'Nuevo' })),
      ).toEqual({ title: 'Nuevo' });
    });
  });
});
