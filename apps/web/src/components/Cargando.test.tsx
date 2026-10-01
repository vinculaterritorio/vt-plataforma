/**
 * Cargando y FalloDeCarga — las dos ramas que faltaban (#310, #311).
 *
 * «Todavía no sé» y «falló» no son «no hay». Estas dos piezas son la forma
 * única de decir cada una, así que lo que se fija aquí es su contrato:
 *
 *  · `Cargando` lleva `role="status"` y texto VISIBLE. Antes había 28 estados
 *    de carga y ninguno era accesible.
 *  · `FalloDeCarga` dice qué no se pudo cargar y qué hacer; con `onReintentar`
 *    pinta un botón de verdad, descrito por el mensaje; nunca enseña un código.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

expect.extend(toHaveNoViolations);

describe('Cargando', () => {
  it('es una región de estado con texto visible', () => {
    render(<Cargando>Cargando necesidades…</Cargando>);
    const estado = screen.getByRole('status');
    expect(estado.textContent).toBe('Cargando necesidades…');
  });

  it('sin texto dice «Cargando…»: nunca un indicador mudo', () => {
    render(<Cargando />);
    expect(screen.getByRole('status').textContent).toBe('Cargando…');
  });

  it('la variante de línea sigue siendo una región de estado', () => {
    render(<Cargando variante="linea">Cargando quién participa…</Cargando>);
    expect(screen.getByRole('status').textContent).toBe('Cargando quién participa…');
  });

  it('axe sin violaciones', async () => {
    const { container } = render(
      <main>
        <Cargando>Cargando proyectos…</Cargando>
      </main>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('FalloDeCarga', () => {
  it('dice qué no se pudo cargar y qué hacer, como alerta', () => {
    render(<FalloDeCarga que="No se pudieron cargar las reuniones." onReintentar={() => {}} />);
    const alerta = screen.getByRole('alert');
    expect(alerta.textContent).toContain('No se pudieron cargar las reuniones.');
    expect(alerta.textContent).toContain('Inténtalo de nuevo.');
  });

  it('con detalle enseña lo que explicó el cliente HTTP, no la coletilla', () => {
    render(
      <FalloDeCarga
        que="No se pudieron cargar las reuniones."
        detalle="No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo."
        onReintentar={() => {}}
      />,
    );
    const texto = screen.getByRole('alert').textContent ?? '';
    expect(texto).toContain('No se pudieron cargar las reuniones.');
    expect(texto).toContain('Revisa tu conexión');
  });

  it('«Reintentar» es un botón de verdad, descrito por el mensaje, y llama', () => {
    const reintentar = vi.fn();
    render(<FalloDeCarga que="No se pudo leer el historial." onReintentar={reintentar} />);
    const boton = screen.getByRole('button', { name: 'Reintentar' });
    const descritoPor = boton.getAttribute('aria-describedby');
    expect(descritoPor, 'el botón no dice QUÉ reintenta').toBeTruthy();
    expect(document.getElementById(descritoPor!)?.textContent).toContain('el historial');
    fireEvent.click(boton);
    expect(reintentar).toHaveBeenCalledTimes(1);
  });

  it('sin `onReintentar` no pinta botón y dice cómo salir igual', () => {
    render(<FalloDeCarga que="No se pudo leer el historial." />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Vuelve a cargar la página');
  });

  it('el tono «nota» no interrumpe: es status, no alert', () => {
    render(<FalloDeCarga tono="nota" que="No se pudieron cargar las categorías." />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('las categorías');
  });

  it('`detalleDelFallo` da el mensaje de un Error y nada de lo que no lo es', () => {
    expect(detalleDelFallo(new Error('El servidor no pudo atender la solicitud.'))).toBe(
      'El servidor no pudo atender la solicitud.',
    );
    // Lo lanzado puede no ser un Error: nunca se pinta un objeto ni un código.
    expect(detalleDelFallo({ code: 'VT_X' })).toBeNull();
    expect(detalleDelFallo(undefined)).toBeNull();
    expect(detalleDelFallo(new Error(''))).toBeNull();
  });

  it('axe sin violaciones, en los dos tonos', async () => {
    const { container } = render(
      <main>
        <FalloDeCarga que="No se pudieron cargar los convenios." onReintentar={() => {}} />
        <FalloDeCarga tono="nota" que="No se pudo leer el historial." onReintentar={() => {}} />
      </main>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
