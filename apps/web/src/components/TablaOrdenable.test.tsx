/**
 * `useOrden` — el comparador es castellano de verdad, y se puede demostrar.
 *
 * QA midió (F:/Code/qa-224/mutacion-colador.txt) que los datos de las pruebas
 * de las listas no distinguían el colador `es` + `numeric` de otros: con
 * `Intl.Collator('en')`, con `localeCompare()` sin idioma o con un colador sin
 * `numeric`, todo seguía en verde. Cada caso de aquí separa uno:
 *
 *  · «Nogales» / «Ñirres»: en castellano la Ñ es una letra DESPUÉS de la N; en
 *    el orden raíz (inglés) «Ñ» es una N con tilde y «Ñi» va antes que «No».
 *  · «Lote 2» / «Lote 10»: sólo con `numeric` el 2 va antes que el 10.
 *  · «árbol» entre títulos en mayúscula: sin `sensitivity: 'base'` —o con un
 *    `<` sobre el texto— la minúscula con tilde se va al final.
 */
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useOrden, type ColumnaOrdenable } from './TablaOrdenable';

interface Fila {
  titulo: string | null;
}

const COLUMNAS: Record<'titulo', ColumnaOrdenable<Fila>> = {
  titulo: { valor: (f) => f.titulo },
};

const ordenar = (titulos: (string | null)[], direccion: 'asc' | 'desc' = 'asc') => {
  const filas = titulos.map((titulo) => ({ titulo }));
  const { result } = renderHook(() =>
    useOrden(filas, COLUMNAS, { clave: 'titulo', direccion }),
  );
  return result;
};

const titulosDe = (r: ReturnType<typeof ordenar>) => r.current.filas.map((f) => f.titulo);

describe('useOrden — colador castellano', () => {
  it('la Ñ va después de la N: «Nogales» antes que «Ñirres»', () => {
    expect(titulosDe(ordenar(['Ñirres', 'Nogales', 'Olmué']))).toEqual(['Nogales', 'Ñirres', 'Olmué']);
  });

  it('los números dentro del texto van por valor: «Lote 2» antes que «Lote 10»', () => {
    expect(titulosDe(ordenar(['Lote 10', 'Lote 2', 'Lote 1']))).toEqual(['Lote 1', 'Lote 2', 'Lote 10']);
  });

  it('ni la minúscula ni la tilde inicial mueven un título: «árbol» va con la A', () => {
    expect(titulosDe(ordenar(['Bodega', 'árbol', 'Zanja', 'Agua']))).toEqual(['Agua', 'árbol', 'Bodega', 'Zanja']);
  });

  it('al invertir, se invierte el orden castellano, y lo vacío sigue al final', () => {
    const r = ordenar(['Ñirres', null, 'Lote 10', 'Nogales', 'Lote 2', 'árbol']);
    expect(titulosDe(r)).toEqual(['árbol', 'Lote 2', 'Lote 10', 'Nogales', 'Ñirres', null]);
    act(() => r.current.alternar('titulo'));
    expect(r.current.orden).toEqual({ clave: 'titulo', direccion: 'desc' });
    expect(titulosDe(r)).toEqual(['Ñirres', 'Nogales', 'Lote 10', 'Lote 2', 'árbol', null]);
  });
});
