import { describe, it, expect } from 'vitest';
import { nombreDeComunaElegida } from './territorio';

const COMUNAS = [
  { value: '16101', label: 'Chillán' },
  { value: '16103', label: 'Chillán Viejo' },
];

describe('nombreDeComunaElegida — el territorio se guarda por su nombre', () => {
  it('traduce el CUT elegido al nombre de la comuna', () => {
    expect(nombreDeComunaElegida(COMUNAS, '16101')).toBe('Chillán');
  });

  it('nunca devuelve el CUT como si fuera el nombre', () => {
    expect(nombreDeComunaElegida(COMUNAS, '16103')).not.toMatch(/^\d{5}$/);
  });

  it('sin elección, no hay territorio', () => {
    expect(nombreDeComunaElegida(COMUNAS, '')).toBeUndefined();
  });

  it('un CUT que no está en las opciones no inventa un nombre', () => {
    expect(nombreDeComunaElegida(COMUNAS, '99999')).toBeUndefined();
  });
});
