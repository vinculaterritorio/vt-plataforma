import { describe, it, expect } from 'vitest';
import {
  PREGUNTAS_DEL_DIAGNOSTICO,
  comoDescripcion,
  semillaDelObjetivo,
  ETIQUETA_DE_LA_SEMILLA,
} from './preguntas';

describe('diagnóstico pyme · la composición es el texto de la persona', () => {
  it('una línea por respuesta no vacía, con la etiqueta de su pregunta', () => {
    const texto = comoDescripcion({
      'que-produce': 'Frutilla de temporada',
      'a-quien-vende': 'Vendo a mayoristas; no llego al retail',
    });
    expect(texto).toBe(
      'Qué produce o vende: Frutilla de temporada\n\n' +
        'A quién vende hoy y a quién no llega: Vendo a mayoristas; no llego al retail',
    );
  });

  it('salta las vacías y recorta los bordes; sin respuestas, cadena vacía', () => {
    expect(comoDescripcion({ 'que-produce': '  ', 'desde-cuando': ' 2025 ' })).toBe(
      'Desde cuándo: 2025',
    );
    expect(comoDescripcion({})).toBe('');
    expect(comoDescripcion(undefined)).toBe('');
  });

  it('la escala declarada queda dentro del párrafo: no hay campo aparte', () => {
    const texto = comoDescripcion({ 'que-produce': 'Miel; vendemos unos 2 millones al año' });
    expect(texto).toContain('2 millones');
    // Nada de estructura: es una línea de texto, como cualquier frase suya.
    expect(texto.split('\n')).toHaveLength(1);
  });
});

describe('diagnóstico pyme · la semilla del objetivo', () => {
  it('sólo una pregunta es la semilla', () => {
    expect(PREGUNTAS_DEL_DIAGNOSTICO.filter((p) => p.esSemillaDelObjetivo)).toHaveLength(1);
    expect(PREGUNTAS_DEL_DIAGNOSTICO.find((p) => p.esSemillaDelObjetivo)?.id).toBe(
      'resultado-que-busca',
    );
  });

  it('se lee de la descripción compuesta', () => {
    const descripcion = comoDescripcion({ 'resultado-que-busca': 'Vender el doble en dos años' });
    expect(semillaDelObjetivo(descripcion)).toBe('Vender el doble en dos años');
  });

  it('sin la línea, sin semilla: no se inventa', () => {
    expect(semillaDelObjetivo('Qué produce o vende: Miel')).toBeNull();
    expect(semillaDelObjetivo(`${ETIQUETA_DE_LA_SEMILLA}:`)).toBeNull();
    expect(semillaDelObjetivo('')).toBeNull();
    expect(semillaDelObjetivo(null)).toBeNull();
  });
});
