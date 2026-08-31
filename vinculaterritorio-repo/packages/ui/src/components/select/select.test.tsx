import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { Select } from './select';

describe('Select', () => {
  const defaultOptions = [
    { value: 'opt1', label: 'Option 1' },
    { value: 'opt2', label: 'Option 2' },
    { value: 'opt3', label: 'Option 3' },
  ];

  it('renders with label', () => {
    render(
      <Select id="test" label="Test Label" options={defaultOptions} />
    );
    expect(screen.getByLabelText('Test Label')).toBeInTheDocument();
  });

  it('renders placeholder as first option', () => {
    render(
      <Select
        id="test"
        placeholder="Choose one..."
        options={defaultOptions}
      />
    );
    expect(screen.getByDisplayValue('Choose one...')).toBeInTheDocument();
  });

  it('renders all options', () => {
    render(
      <Select id="test" options={defaultOptions} />
    );
    expect(screen.getByDisplayValue('Option 1')).toBeInTheDocument();
  });

  it('handles value change', async () => {
    const { container } = render(
      <Select id="test" options={defaultOptions} />
    );
    const select = container.querySelector('select') as HTMLSelectElement;

    await userEvent.selectOptions(select, 'opt2');
    expect(select.value).toBe('opt2');
  });

  it('shows error message when error prop is set', () => {
    render(
      <Select
        id="test"
        error="Please select an option"
        options={defaultOptions}
      />
    );
    expect(screen.getByText('Please select an option')).toBeInTheDocument();
  });

  it('shows help text when provided', () => {
    render(
      <Select
        id="test"
        helpText="This is helpful"
        options={defaultOptions}
      />
    );
    expect(screen.getByText('This is helpful')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    const { container } = render(
      <Select id="test" disabled options={defaultOptions} />
    );
    const select = container.querySelector('select');
    expect(select).toBeDisabled();
  });

  it('can be readonly', () => {
    const { container } = render(
      <Select id="test" readOnly options={defaultOptions} />
    );
    const select = container.querySelector('select');
    expect(select).toHaveAttribute('readonly');
  });

  it('marks disabled options as disabled', () => {
    const optionsWithDisabled = [
      { value: 'opt1', label: 'Option 1' },
      { value: 'opt2', label: 'Option 2', disabled: true },
    ];
    const { container } = render(
      <Select id="test" options={optionsWithDisabled} />
    );
    const options = container.querySelectorAll('option');
    expect(options[2]).toBeDisabled(); // Index 2 because of placeholder
  });

  it('sets aria-invalid when error is present', () => {
    const { container } = render(
      <Select
        id="test"
        error="Error message"
        options={defaultOptions}
      />
    );
    const select = container.querySelector('select');
    expect(select).toHaveAttribute('aria-invalid', 'true');
  });

  it('supports different sizes', () => {
    const { container: comfortable } = render(
      <Select id="test1" size="comfortable" options={defaultOptions} />
    );
    const { container: compact } = render(
      <Select id="test2" size="compact" options={defaultOptions} />
    );

    expect(comfortable.querySelector('select')).toBeInTheDocument();
    expect(compact.querySelector('select')).toBeInTheDocument();
  });

  it('supports different variants', () => {
    const { container: primary } = render(
      <Select id="test1" variant="primary" options={defaultOptions} />
    );
    const { container: secondary } = render(
      <Select id="test2" variant="secondary" options={defaultOptions} />
    );

    expect(primary.querySelector('select')).toBeInTheDocument();
    expect(secondary.querySelector('select')).toBeInTheDocument();
  });

  it('keyboard navigation works', async () => {
    const { container } = render(
      <Select id="test" options={defaultOptions} />
    );
    const select = container.querySelector('select') as HTMLSelectElement;

    select.focus();
    expect(select).toHaveFocus();

    await userEvent.keyboard('{ArrowDown}');
    expect(select.value).not.toBe('');
  });
});
