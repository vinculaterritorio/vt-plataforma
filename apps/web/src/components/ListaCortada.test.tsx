/**
 * El aviso de lista cortada, por sus cinco lados.
 *
 * Las que importan no son las que comprueban que el aviso sale: son las que
 * comprueban que NO sale. Un aviso permanente se deja de leer, y entonces no
 * avisa de nada el día que sí falta algo. Y un total inventado es peor que
 * callarse: la pantalla estaría afirmando lo que nadie le dijo.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ListaCortada } from './ListaCortada';

describe('ListaCortada', () => {
  it('con total conocido y filas de sobra, dice el número de verdad', () => {
    render(<ListaCortada mostradas={200} total={213} tope={200} />);
    expect(screen.getByText(/se muestran 200 de 213/i)).toBeDefined();
  });

  it('con total conocido y nada que falte, NO dice nada', () => {
    const { container } = render(<ListaCortada mostradas={7} total={7} tope={200} />);
    expect(container.textContent?.trim(), 'avisa de un corte que no existe').toBe('');
  });

  it('sin total pero llegando al tope, avisa SIN inventarse una cifra', () => {
    render(<ListaCortada mostradas={100} total={null} tope={100} />);
    expect(screen.getByText(/se muestran las primeras 100/i)).toBeDefined();
    // Lo que NO puede aparecer es un total: nadie se lo dijo.
    expect(screen.queryByText(/ de \d/i), 'se inventó un total').toBeNull();
  });

  it('sin total y por debajo del tope, NO avisa: están todas', () => {
    const { container } = render(<ListaCortada mostradas={12} total={null} tope={100} />);
    expect(container.textContent?.trim()).toBe('');
  });

  it('con sugerencia, la dice EN VEZ del texto por defecto', () => {
    render(
      <ListaCortada
        mostradas={50}
        total={null}
        tope={50}
        sugerencia="Si la que buscas no está, búscala por nombre."
      />,
    );
    expect(screen.getByText(/búscala por nombre/i)).toBeDefined();
    // Y no promete a la vez que no hay forma de verlas: sería contradecirse.
    expect(
      screen.queryByText(/no hay forma de verlas/i),
      'dice la sugerencia Y el texto por defecto a la vez',
    ).toBeNull();
  });

  it('sin sugerencia sigue diciendo que no hay salida', () => {
    render(<ListaCortada mostradas={50} total={null} tope={50} />);
    expect(screen.getByText(/no hay forma de verlas/i)).toBeDefined();
  });

  it('el caso raro: total menor que lo mostrado tampoco avisa', () => {
    // No debería ocurrir, pero si el API se contradice, callar es mejor que
    // enseñar «se muestran 10 de 3».
    const { container } = render(<ListaCortada mostradas={10} total={3} tope={200} />);
    expect(container.textContent?.trim()).toBe('');
  });
});
