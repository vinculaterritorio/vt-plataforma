/**
 * AltaDesplegable (#229): lo que la ficha de proyecto no cubre por sí sola.
 * El recorrido completo por sección vive en `projects/[id]/page.test.tsx`.
 */
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe } from 'jest-axe';
import { Input } from '@vt/ui';
import { AltaDesplegable } from './AltaDesplegable';

function Arnes({ onEnviar }: { onEnviar: () => Promise<void> }) {
  const [titulo, setTitulo] = useState('');
  return (
    <AltaDesplegable
      id="alta-prueba"
      abrir="Añadir cosa"
      enviar="Guardar cosa"
      exito="Cosa añadida."
      onEnviar={onEnviar}
      enviarDeshabilitado={!titulo}
    >
      <Input id="t" required label="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
    </AltaDesplegable>
  );
}

describe('AltaDesplegable', () => {
  it('el mismo botón pliega lo que desplegó, y el foco se queda en él', () => {
    render(<Arnes onEnviar={vi.fn(async () => {})} />);
    const boton = screen.getByRole('button', { name: 'Añadir cosa' });
    fireEvent.click(boton);
    expect(screen.getByLabelText('Título')).toBeTruthy();
    fireEvent.click(boton);
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(boton);
  });

  it('cancelar esconde, no borra lo escrito', () => {
    render(<Arnes onEnviar={vi.fn(async () => {})} />);
    const boton = screen.getByRole('button', { name: 'Añadir cosa' });
    fireEvent.click(boton);
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'borrador' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(boton);
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('borrador');
  });

  it('sin elección no se puede guardar', () => {
    render(<Arnes onEnviar={vi.fn(async () => {})} />);
    fireEvent.click(screen.getByRole('button', { name: 'Añadir cosa' }));
    expect(
      (screen.getByRole('button', { name: 'Guardar cosa' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('un fallo sin mensaje legible dice qué hacer, no «undefined»', async () => {
    render(<Arnes onEnviar={vi.fn(async () => Promise.reject('x'))} />);
    fireEvent.click(screen.getByRole('button', { name: 'Añadir cosa' }));
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'algo' } });
    const guardar = screen.getByRole('button', { name: 'Guardar cosa' });
    guardar.focus();
    fireEvent.click(guardar);
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toBe('No se pudo guardar. Revisa los campos y vuelve a intentarlo.');
    // Tras el error, el foco a un destino explícito: el primer campo (#229).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Título')));
  });

  it('tras un error: foco al primer campo SIN desplazar, y la vista va al mensaje (#229)', async () => {
    // jsdom no mide el desplazamiento: se comprueba cómo se pide. QA midió en
    // Chrome que `focus()` a secas llevaba la vista al campo y dejaba el
    // mensaje bajo el borde en la pre-evaluación.
    const desplazar = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = desplazar;
    try {
      render(<Arnes onEnviar={vi.fn(async () => Promise.reject(new Error('Falta la fecha.')))} />);
      fireEvent.click(screen.getByRole('button', { name: 'Añadir cosa' }));
      const campo = screen.getByLabelText('Título') as HTMLInputElement;
      fireEvent.change(campo, { target: { value: 'algo' } });
      const enfocar = vi.spyOn(campo, 'focus');
      fireEvent.click(screen.getByRole('button', { name: 'Guardar cosa' }));

      const alerta = await screen.findByRole('alert');
      await waitFor(() => expect(enfocar).toHaveBeenCalledWith({ preventScroll: true }));
      await waitFor(() => expect(desplazar).toHaveBeenCalledWith({ block: 'nearest' }));
      expect(desplazar.mock.contexts.at(-1), 'se desplaza al MENSAJE, no al campo').toBe(alerta);
      // El mensaje va antes del primer campo: con el campo enfocado justo
      // debajo, desplazar hasta el mensaje deja a la vista los dos.
      expect(
        alerta.compareDocumentPosition(campo) & Node.DOCUMENT_POSITION_FOLLOWING,
        'el mensaje tiene que ir ANTES de los campos',
      ).toBeTruthy();
      expect(document.activeElement).toBe(campo);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('dos errores seguidos con el mismo texto vuelven a llevar el foco al campo', async () => {
    render(<Arnes onEnviar={vi.fn(async () => Promise.reject(new Error('Otra vez.')))} />);
    fireEvent.click(screen.getByRole('button', { name: 'Añadir cosa' }));
    const campo = screen.getByLabelText('Título');
    fireEvent.change(campo, { target: { value: 'algo' } });
    const guardar = screen.getByRole('button', { name: 'Guardar cosa' });
    fireEvent.click(guardar);
    await waitFor(() => expect(document.activeElement).toBe(campo));
    guardar.focus();
    fireEvent.click(guardar);
    await waitFor(() => expect(document.activeElement).toBe(campo));
  });

  it('el icono del disparador se puede cambiar o quitar', () => {
    const { container } = render(
      <AltaDesplegable id="sin-icono" abrir="Cerrar algo" enviar="Seguir" exito="Hecho." onEnviar={async () => {}} icono={null}>
        <Input id="n" label="Nota" value="" onChange={() => {}} />
      </AltaDesplegable>,
    );
    const boton = screen.getByRole('button', { name: 'Cerrar algo' });
    expect(boton.querySelector('svg'), '«Cerrar» no lleva «+»').toBeNull();
    expect(container.querySelectorAll('svg').length).toBe(0);
  });

  it('por omisión el disparador lleva «+»', () => {
    render(<Arnes onEnviar={vi.fn(async () => {})} />);
    expect(screen.getByRole('button', { name: 'Añadir cosa' }).querySelector('svg')).not.toBeNull();
  });

  it('abrir de nuevo borra el aviso anterior', async () => {
    render(<Arnes onEnviar={vi.fn(async () => {})} />);
    const boton = screen.getByRole('button', { name: 'Añadir cosa' });
    fireEvent.click(boton);
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'algo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cosa' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Cosa añadida.'));
    fireEvent.click(boton);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('sin violaciones de axe, plegada y desplegada', async () => {
    const { container } = render(<Arnes onEnviar={vi.fn(async () => {})} />);
    expect((await axe(container)).violations).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Añadir cosa' }));
    expect((await axe(container)).violations).toEqual([]);
  });
});
