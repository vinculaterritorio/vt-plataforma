/**
 * ConflictoDeVersion — el aviso de «otra persona guardó antes que tú» (#316).
 *
 * Mide lo que el producto exige de cualquier error: que diga qué pasó y qué
 * hacer, sin códigos internos; y lo que exige la accesibilidad: foco al
 * aparecer y al cambiar de fase, `role` según interrumpa o informe, operable
 * por teclado y axe sin violaciones en las dos fases.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { ConflictoDeVersion, type ConflictoDeVersionProps } from './ConflictoDeVersion';

expect.extend(toHaveNoViolations);

const montar = (over: Partial<ConflictoDeVersionProps> = {}) => {
  const props: ConflictoDeVersionProps = {
    que: 'necesidad',
    fase: 'aviso',
    onCargar: vi.fn(),
    onUsarGuardada: vi.fn(),
    ...over,
  };
  // Dentro de un `main` con su `h1`, como en la ficha: así axe mide el orden
  // de encabezados de verdad.
  const arbol = (p: ConflictoDeVersionProps) => (
    <main>
      <h1>Ficha</h1>
      <ConflictoDeVersion {...p} />
    </main>
  );
  const vista = render(arbol(props));
  return { ...vista, props, repintar: (mas: Partial<ConflictoDeVersionProps>) => vista.rerender(arbol({ ...props, ...mas })) };
};

describe('ConflictoDeVersion · fase «aviso»', () => {
  it('dice qué pasó y qué hacer, como alerta, y recibe el foco', () => {
    montar();
    const aviso = screen.getByRole('alert');
    expect(aviso.textContent).toContain('Otra persona cambió esta necesidad mientras la editabas');
    expect(aviso.textContent).toContain('No se guardó nada y tu texto sigue en el formulario');
    expect(aviso.textContent).toContain('Carga la versión actual');
    expect(document.activeElement).toBe(screen.getByTestId('conflicto-de-version'));
  });

  it('no enseña códigos ni nombres internos', () => {
    const { container } = montar();
    expect(container.textContent).not.toMatch(/VT_|expectedVersion|409|version\b/);
  });

  it('habla del desafío en masculino cuando es un desafío', () => {
    montar({ que: 'desafío' });
    expect(screen.getByRole('alert').textContent).toContain(
      'Otra persona cambió este desafío mientras lo editabas',
    );
  });

  it('el botón se alcanza con el teclado desde el aviso y pide la versión vigente', async () => {
    const usuario = userEvent.setup();
    const { props } = montar();
    await usuario.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cargar la versión actual' }));
    await usuario.keyboard('{Enter}');
    expect(props.onCargar).toHaveBeenCalledTimes(1);
  });

  it('si no se pudo leer la versión vigente, lo dice y deja reintentar', () => {
    montar({ fallo: 'No se pudo conectar con el servidor.' });
    expect(screen.getByRole('alert').textContent).toContain(
      'No se pudo cargar la versión actual. No se pudo conectar con el servidor.',
    );
    expect(screen.getByRole('button', { name: 'Cargar la versión actual' })).toBeTruthy();
  });

  it('axe sin violaciones', async () => {
    const { container } = montar();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('ConflictoDeVersion · fase «cargada»', () => {
  const diferencias = [
    { campo: 'description', rotulo: 'Descripción', guardado: 'lo que guardó otra persona' },
    { campo: 'territory', rotulo: 'Territorio', guardado: '' },
  ];

  it('enseña lo guardado que difiere, como estado, y dice qué pasa si se guarda', () => {
    montar({ fase: 'cargada', diferencias });
    expect(screen.queryByRole('alert')).toBeNull();
    const estado = screen.getByRole('status');
    expect(estado.textContent).toContain('Esta es la versión que quedó guardada');
    expect(estado.textContent).toContain('Tu texto sigue en el formulario y todavía no se guardó');
    expect(screen.getByText('Descripción').tagName).toBe('DT');
    expect(screen.getByText('lo que guardó otra persona').tagName).toBe('DD');
    // Un valor vacío se nombra: en blanco no se sabría si falta o si está vacío.
    expect(screen.getByText('(vacío)')).toBeTruthy();
    expect(estado.textContent).toContain('Si guardas ahora, tu texto reemplaza a esta versión');
  });

  it('al pasar de «aviso» a «cargada» el foco vuelve al aviso', () => {
    const { repintar } = montar();
    (document.activeElement as HTMLElement).blur();
    repintar({ fase: 'cargada', diferencias });
    expect(document.activeElement).toBe(screen.getByTestId('conflicto-de-version'));
  });

  it('sin diferencias lo dice, en vez de dejar una lista vacía', () => {
    montar({ fase: 'cargada', diferencias: [] });
    expect(screen.getByRole('status').textContent).toContain(
      'Lo guardado coincide con lo que tienes en el formulario',
    );
    expect(document.querySelector('dl')).toBeNull();
  });

  it('«Descartar mi texto y usar la versión guardada» avisa a la pantalla', () => {
    const { props } = montar({ fase: 'cargada', diferencias });
    fireEvent.click(
      screen.getByRole('button', { name: 'Descartar mi texto y usar la versión guardada' }),
    );
    expect(props.onUsarGuardada).toHaveBeenCalledTimes(1);
  });

  it('si lo guardado ya no admite cambios, no promete un guardado que no va a ocurrir', () => {
    montar({ fase: 'cargada', diferencias, bloqueada: true });
    const estado = screen.getByRole('status');
    expect(estado.textContent).toContain('ya no admite cambios');
    expect(estado.textContent).toContain('para que puedas copiarlo');
    expect(estado.textContent).not.toContain('Si guardas ahora');
    expect(screen.getByRole('button', { name: 'Ver la versión guardada' })).toBeTruthy();
  });

  it('axe sin violaciones', async () => {
    const { container } = montar({ fase: 'cargada', diferencias });
    expect(await axe(container)).toHaveNoViolations();
  });
});
