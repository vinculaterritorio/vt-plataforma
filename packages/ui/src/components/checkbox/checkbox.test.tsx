import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { describe, it, expect } from 'vitest';
import { Checkbox } from './checkbox';

expect.extend(toHaveNoViolations);

describe('Checkbox', () => {
  it('renders with label', () => {
    render(
      <Checkbox id="test" label="Test Checkbox" />
    );
    expect(screen.getByLabelText('Test Checkbox')).toBeInTheDocument();
  });

  it('toggles checked state', async () => {
    const { container } = render(
      <Checkbox id="test" />
    );
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;

    expect(checkbox.checked).toBe(false);
    await userEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
  });

  it('handles checked prop', () => {
    const { container } = render(
      <Checkbox id="test" checked={true} />
    );
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });

  it('shows error message when error prop is set', () => {
    render(
      <Checkbox id="test" error="This field is required" />
    );
    expect(screen.getByText('This field is required')).toBeInTheDocument();
  });

  it('shows helper text when provided', () => {
    render(
      <Checkbox id="test" helperText="This is helpful" />
    );
    expect(screen.getByText('This is helpful')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    const { container } = render(
      <Checkbox id="test" disabled />
    );
    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox).toBeDisabled();
  });

  it('sets aria-invalid when error is present', () => {
    const { container } = render(
      <Checkbox id="test" error="Error message" />
    );
    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox).toHaveAttribute('aria-invalid', 'true');
  });

  it('supports indeterminate state', () => {
    const { container } = render(
      <Checkbox id="test" indeterminate={true} />
    );
    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox).toHaveClass('indeterminate');
  });

  describe('Keyboard navigation', () => {
    it('is reachable with Tab in document order and toggles with Space', async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Checkbox id="test" label="Acepto los términos" />
        </>
      );
      const checkbox = screen.getByLabelText('Acepto los términos') as HTMLInputElement;

      await user.tab();
      expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
      await user.tab();
      expect(checkbox).toHaveFocus();

      await user.keyboard(' ');
      expect(checkbox.checked).toBe(true);
      await user.keyboard(' ');
      expect(checkbox.checked).toBe(false);
    });

    it('is not reachable with Tab when disabled', async () => {
      const user = userEvent.setup();
      render(
        <>
          <Checkbox id="test" label="Deshabilitado" disabled />
          <button>After</button>
        </>
      );
      await user.tab();
      expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    });
  });

  describe('Accessibility', () => {
    it('has no accessibility violations (rest, with label)', async () => {
      const { container } = render(
        <Checkbox id="test" label="Acepto los términos" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (checked)', async () => {
      const { container } = render(
        <Checkbox id="test" label="Acepto los términos" checked onChange={() => {}} />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (with error)', async () => {
      const { container } = render(
        <Checkbox id="test" label="Acepto los términos" error="Debes aceptar para continuar" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (disabled)', async () => {
      const { container } = render(
        <Checkbox id="test" label="Acepto los términos" disabled />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });

  it('calls onChange handler', async () => {
    let changed = false;
    const { container } = render(
      <Checkbox
        id="test"
        onChange={() => {
          changed = true;
        }}
      />
    );
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;

    await userEvent.click(checkbox);
    expect(changed).toBe(true);
  });

  it('can be controlled', async () => {
    const Component = () => {
      const [checked, setChecked] = React.useState(false);
      return (
        <Checkbox
          id="test"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
        />
      );
    };

    const { container } = render(<Component />);
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;

    expect(checkbox.checked).toBe(false);
    await userEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
  });
});

// Need to import React for controlled component test
import * as React from 'react';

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
describe('Checkbox — las dos densidades (H-004)', () => {
  it('comfortable es el valor por defecto y NO lleva la clase compact', () => {
    const { container } = render(<Checkbox id="d1" label="Etiqueta" />);
    expect(container.querySelector('[class*="compact"]')).toBeNull();
  });

  it('compact aplica su clase', () => {
    const { container } = render(<Checkbox id="d2" label="Etiqueta" size="compact" />);
    expect(container.querySelector('[class*="compact"]')).not.toBeNull();
  });

  it('la densidad no se lleva por delante la etiqueta ni el control', () => {
    render(<Checkbox id="d3" label="Etiqueta compacta" size="compact" />);
    // El nombre accesible sigue saliendo del <label>, no del tamaño.
    expect(screen.getByLabelText('Etiqueta compacta')).toBeInTheDocument();
  });

  it('compact pasa axe igual que comfortable', async () => {
    const { container } = render(<Checkbox id="d4" label="Etiqueta" size="compact" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
