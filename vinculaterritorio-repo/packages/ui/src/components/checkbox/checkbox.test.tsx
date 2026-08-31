import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { Checkbox } from './checkbox';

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

  it('keyboard navigation works', async () => {
    const { container } = render(
      <Checkbox id="test" label="Test" />
    );
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;

    checkbox.focus();
    expect(checkbox).toHaveFocus();

    await userEvent.keyboard(' ');
    expect(checkbox.checked).toBe(true);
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
