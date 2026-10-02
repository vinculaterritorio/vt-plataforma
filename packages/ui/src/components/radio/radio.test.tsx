import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { describe, it, expect } from 'vitest';
import { Radio, RadioGroup } from './radio';
import React from 'react';

expect.extend(toHaveNoViolations);

describe('Radio', () => {
  it('renders with label', () => {
    render(
      <Radio id="test" name="group" value="test" label="Test Radio" />
    );
    expect(screen.getByLabelText('Test Radio')).toBeInTheDocument();
  });

  it('handles checked state', async () => {
    const { container } = render(
      <Radio id="test" name="group" value="test" />
    );
    const radio = container.querySelector('input[type="radio"]') as HTMLInputElement;

    expect(radio.checked).toBe(false);
    await userEvent.click(radio);
    expect(radio.checked).toBe(true);
  });

  it('shows error message when error prop is set', () => {
    render(
      <Radio id="test" name="group" value="test" error="This field is required" />
    );
    expect(screen.getByText('This field is required')).toBeInTheDocument();
  });

  it('shows helper text when provided', () => {
    render(
      <Radio id="test" name="group" value="test" helperText="This is helpful" />
    );
    expect(screen.getByText('This is helpful')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    const { container } = render(
      <Radio id="test" name="group" value="test" disabled />
    );
    const radio = container.querySelector('input[type="radio"]');
    expect(radio).toBeDisabled();
  });

  it('sets aria-invalid when error is present', () => {
    const { container } = render(
      <Radio id="test" name="group" value="test" error="Error message" />
    );
    const radio = container.querySelector('input[type="radio"]');
    expect(radio).toHaveAttribute('aria-invalid', 'true');
  });

  describe('Keyboard navigation', () => {
    it('is reachable with Tab in document order and selects with Space', async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Radio id="test" name="group" value="test" label="Opción única" />
        </>
      );
      const radio = screen.getByLabelText('Opción única') as HTMLInputElement;

      await user.tab();
      expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
      await user.tab();
      expect(radio).toHaveFocus();

      await user.keyboard(' ');
      expect(radio.checked).toBe(true);
    });

    it('moves selection between options with arrow keys', async () => {
      const user = userEvent.setup();
      render(
        <RadioGroup legend="Selecciona" id="test">
          <Radio id="opt1" name="group" value="1" label="Opción 1" />
          <Radio id="opt2" name="group" value="2" label="Opción 2" />
        </RadioGroup>
      );
      const opt1 = screen.getByLabelText('Opción 1') as HTMLInputElement;
      const opt2 = screen.getByLabelText('Opción 2') as HTMLInputElement;

      await user.tab();
      expect(opt1).toHaveFocus();
      await user.keyboard(' ');
      expect(opt1.checked).toBe(true);

      await user.keyboard('{ArrowDown}');
      expect(opt2).toHaveFocus();
      expect(opt2.checked).toBe(true);
      expect(opt1.checked).toBe(false);
    });
  });

  describe('Accessibility', () => {
    it('has no accessibility violations (rest, with label)', async () => {
      const { container } = render(
        <Radio id="test" name="group" value="test" label="Opción" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (with error)', async () => {
      const { container } = render(
        <Radio
          id="test"
          name="group"
          value="test"
          label="Opción"
          error="Selecciona una opción para continuar"
        />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (disabled)', async () => {
      const { container } = render(
        <Radio id="test" name="group" value="test" label="Opción" disabled />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });
});

describe('RadioGroup', () => {
  it('renders with legend', () => {
    render(
      <RadioGroup legend="Select one" id="test">
        <Radio id="opt1" name="group" value="1" label="Option 1" />
        <Radio id="opt2" name="group" value="2" label="Option 2" />
      </RadioGroup>
    );
    expect(screen.getByText('Select one')).toBeInTheDocument();
  });

  it('renders all radio options', () => {
    render(
      <RadioGroup legend="Select one" id="test">
        <Radio id="opt1" name="group" value="1" label="Option 1" />
        <Radio id="opt2" name="group" value="2" label="Option 2" />
        <Radio id="opt3" name="group" value="3" label="Option 3" />
      </RadioGroup>
    );
    expect(screen.getByLabelText('Option 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Option 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Option 3')).toBeInTheDocument();
  });

  it('shows error message', () => {
    render(
      <RadioGroup legend="Select one" error="Please select an option" id="test">
        <Radio id="opt1" name="group" value="1" label="Option 1" />
      </RadioGroup>
    );
    expect(screen.getByText('Please select an option')).toBeInTheDocument();
  });

  it('shows helper text', () => {
    render(
      <RadioGroup legend="Select one" helperText="Choose one option" id="test">
        <Radio id="opt1" name="group" value="1" label="Option 1" />
      </RadioGroup>
    );
    expect(screen.getByText('Choose one option')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    const { container } = render(
      <RadioGroup legend="Select one" disabled id="test">
        <Radio id="opt1" name="group" value="1" label="Option 1" />
      </RadioGroup>
    );
    const fieldset = container.querySelector('fieldset');
    expect(fieldset).toBeDisabled();
  });

  it('supports controlled input', async () => {
    const Component = () => {
      const [value, setValue] = React.useState('1');
      return (
        <RadioGroup legend="Select one" id="test">
          <Radio
            id="opt1"
            name="group"
            value="1"
            label="Option 1"
            checked={value === '1'}
            onChange={(e) => setValue(e.target.value)}
          />
          <Radio
            id="opt2"
            name="group"
            value="2"
            label="Option 2"
            checked={value === '2'}
            onChange={(e) => setValue(e.target.value)}
          />
        </RadioGroup>
      );
    };

    const { container } = render(<Component />);
    const opt1 = container.querySelector('input[value="1"]') as HTMLInputElement;
    const opt2 = container.querySelector('input[value="2"]') as HTMLInputElement;

    expect(opt1.checked).toBe(true);
    expect(opt2.checked).toBe(false);

    await userEvent.click(opt2);
    expect(opt1.checked).toBe(false);
    expect(opt2.checked).toBe(true);
  });

  it('mutually excludes options', async () => {
    const Component = () => {
      const [value, setValue] = React.useState('1');
      return (
        <RadioGroup legend="Select one" id="test">
          <Radio
            id="opt1"
            name="group"
            value="1"
            label="Option 1"
            checked={value === '1'}
            onChange={(e) => setValue(e.target.value)}
          />
          <Radio
            id="opt2"
            name="group"
            value="2"
            label="Option 2"
            checked={value === '2'}
            onChange={(e) => setValue(e.target.value)}
          />
        </RadioGroup>
      );
    };

    const { container } = render(<Component />);
    const opt1 = container.querySelector('input[value="1"]') as HTMLInputElement;
    const opt2 = container.querySelector('input[value="2"]') as HTMLInputElement;

    await userEvent.click(opt2);
    expect(opt1.checked).toBe(false);
    expect(opt2.checked).toBe(true);
  });
});

/**
 * Las dos densidades — H-004, punto 2 del DoD.
 *
 * La prop `size` y sus reglas `.compact` existían desde el 08-09-2026 y NADA las
 * probaba: el hallazgo H-004 se quedó abierto meses después de estar arreglado,
 * porque nadie podía demostrar que lo estuviera. Un arreglo que no se puede
 * demostrar cuenta como no hecho, y por eso la issue seguía en el tablero.
 *
 * Se prueban las dos cosas que un refactor puede tirar sin romper el tipado: que
 * la clase se aplique, y que la densidad no se lleve por delante ni la etiqueta
 * ni la accesibilidad.
 */
describe('Radio — las dos densidades (H-004)', () => {
  it('comfortable es el valor por defecto y NO lleva la clase compact', () => {
    const { container } = render(<Radio id="d1" label="Etiqueta" />);
    expect(container.querySelector('[class*="compact"]')).toBeNull();
  });

  it('compact aplica su clase', () => {
    const { container } = render(<Radio id="d2" label="Etiqueta" size="compact" />);
    expect(container.querySelector('[class*="compact"]')).not.toBeNull();
  });

  it('la densidad no se lleva por delante la etiqueta ni el control', () => {
    render(<Radio id="d3" label="Etiqueta compacta" size="compact" />);
    // El nombre accesible sigue saliendo del <label>, no del tamaño.
    expect(screen.getByLabelText('Etiqueta compacta')).toBeInTheDocument();
  });

  it('compact pasa axe igual que comfortable', async () => {
    const { container } = render(<Radio id="d4" label="Etiqueta" size="compact" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

/* #276, lo que quedó fuera: Radio repartía las props DESPUÉS de fijar
   `aria-describedby`, así que el del consumidor pisaba el del error y el de la
   ayuda (el mismo defecto que tenían Textarea y Select). Con una nota de la
   pantalla atada al control, el mensaje de error dejaba de anunciarse. */
describe('Radio · aria-describedby del consumidor (#276)', () => {
  const nota = <p id="nota-pantalla">Nota de la pantalla.</p>;
  const campo = (extra: Record<string, unknown> = {}) => (
    <>
      {nota}
      <Radio id="campo" name="grupo" value="a" label="Opción A" aria-describedby="nota-pantalla" {...extra} />
    </>
  );
  const describedBy = (c: HTMLElement) =>
    (c.querySelector('#campo') as HTMLElement).getAttribute('aria-describedby');

  it('sin error ni ayuda conserva el id del consumidor', () => {
    const { container } = render(campo());
    expect(describedBy(container)).toBe('nota-pantalla');
  });

  it('con error une el del consumidor y el del error, en ese orden', () => {
    const { container } = render(campo({ error: 'Elige una opción.' }));
    expect(describedBy(container)).toBe('nota-pantalla campo-error');
    expect(container.querySelector('#campo-error')).not.toBeNull();
  });

  it('con ayuda propia une el del consumidor y el de la ayuda', () => {
    const { container } = render(campo({ helperText: 'Puedes cambiarlo después.' }));
    expect(describedBy(container)).toBe('nota-pantalla campo-helper');
    expect(container.querySelector('#campo-helper')).not.toBeNull();
  });

  it('no duplica un id que el consumidor ya apunta', () => {
    const { container } = render(
      campo({
        error: 'Elige una opción.',
        'aria-describedby': 'nota-pantalla campo-error nota-pantalla',
      }),
    );
    expect(describedBy(container)).toBe('nota-pantalla campo-error');
  });

  it('sin nada que describir no pinta el atributo', () => {
    const { container } = render(<Radio id="campo" name="grupo" value="a" label="Opción A" />);
    expect(describedBy(container)).toBeNull();
  });

  for (const size of ['comfortable', 'compact'] as const) {
    for (const tema of ['light', 'dark'] as const) {
      it(`axe sin violaciones con nota y error · ${size} · ${tema}`, async () => {
        const { container } = render(
          <div data-vt-theme={tema}>
            {nota}
            <Radio
              id="campo"
              name="grupo"
              value="a"
              label="Opción A"
              size={size}
              error="Elige una opción."
              aria-describedby="nota-pantalla"
            />
          </div>,
        );
        expect(describedBy(container)).toBe('nota-pantalla campo-error');
        expect(await axe(container)).toHaveNoViolations();
      });
    }
  }
});
