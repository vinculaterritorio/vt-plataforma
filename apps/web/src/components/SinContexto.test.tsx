/**
 * Lo que fija esta prueba es lo que se perdió ocho veces.
 *
 * El trozo «elige un contexto» estaba copiado literal en ocho pantallas como un
 * `<h1>` suelto y un párrafo gris. Nada impedía que la novena volviera a
 * escribirlo a mano, y nada avisaba de que el vacío no ofrecía salida.
 *
 * No se prueba «que se vea bien». Se prueban las tres cosas que hacen que este
 * vacío sirva para algo y que un refactor puede tirar sin romper el tipado:
 *
 *   1. Hay UNA salida y es un enlace de verdad a `/contexto`. Un vacío que
 *      describe el problema y no ofrece el camino es el que ya teníamos.
 *   2. El título de la pantalla sigue siendo un `<h1>`: elegir contexto no
 *      cambia de página, cambia lo que hay debajo, y el encabezado tiene que
 *      seguir anunciando dónde está la persona.
 *   3. La descripción de cada pantalla llega hasta el vacío. Si se ignorara, las
 *      ocho volverían a decir lo mismo y no valdría la pena tenerla.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { SinContexto } from './SinContexto';

expect.extend(toHaveNoViolations);

describe('el vacío de «todavía no hay contexto»', () => {
  it('ofrece una salida, y es un enlace real a /contexto', () => {
    render(<SinContexto titulo="Convenios" descripcion="Un convenio pertenece a una organización." />);

    const salida = screen.getByRole('link', { name: 'Elegir contexto' });
    expect(salida.getAttribute('href')).toBe('/contexto');
  });

  it('conserva el título de la pantalla como encabezado de nivel 1', () => {
    render(<SinContexto titulo="Proyectos" descripcion="Un proyecto pertenece a una organización." />);

    expect(screen.getByRole('heading', { level: 1, name: 'Proyectos' })).not.toBeNull();
  });

  it('dice lo que se podrá hacer AQUÍ, no una frase genérica', () => {
    const propia = 'Los desafíos nacen de las necesidades de una organización.';
    render(<SinContexto titulo="Desafíos" descripcion={propia} />);

    expect(screen.getByText(propia)).not.toBeNull();
  });

  it('no ofrece ninguna acción que dependa de un rol: elegir contexto puede cualquiera', () => {
    render(<SinContexto titulo="Capacidades" descripcion="Las capacidades se buscan desde una organización." />);

    // Un solo camino. Si algún día aparece un segundo botón aquí, que sea una
    // decisión y no un descuido: este vacío se ve antes de tener rol conocido.
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('#279 · el vacío cuelga del h1 como h2, sin saltar al h3', async () => {
    const { container } = render(
      <SinContexto titulo="Convenios" descripcion="Un convenio pertenece a una organización." />,
    );
    expect(
      screen.getByRole('heading', { name: 'Elige en qué organización estás trabajando' }).tagName,
    ).toBe('H2');
    expect(await axe(container)).toHaveNoViolations();
  });
});
