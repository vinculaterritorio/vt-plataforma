import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { describe, it, expect } from 'vitest';
import { Textarea } from './textarea';

expect.extend(toHaveNoViolations);

describe('Textarea', () => {
  it('renders with label', () => {
    render(
      <Textarea id="test" label="Test Label" />
    );
    expect(screen.getByLabelText('Test Label')).toBeInTheDocument();
  });

  it('renders with placeholder', () => {
    render(
      <Textarea id="test" placeholder="Enter text..." />
    );
    expect(screen.getByPlaceholderText('Enter text...')).toBeInTheDocument();
  });

  it('handles input change', async () => {
    const { container } = render(
      <Textarea id="test" />
    );
    const textarea = container.querySelector('textarea');

    await userEvent.type(textarea!, 'Hello world');
    expect(textarea).toHaveValue('Hello world');
  });

  it('shows error message when error prop is set', () => {
    render(
      <Textarea id="test" error="This field is required" />
    );
    expect(screen.getByText('This field is required')).toBeInTheDocument();
  });

  it('shows help text when provided', () => {
    render(
      <Textarea id="test" helpText="This is helpful" />
    );
    expect(screen.getByText('This is helpful')).toBeInTheDocument();
  });

  it('displays character count', () => {
    render(
      <Textarea id="test" maxLength={100} value="Hello" />
    );
    expect(screen.getByText('5/100')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    const { container } = render(
      <Textarea id="test" disabled />
    );
    const textarea = container.querySelector('textarea');
    expect(textarea).toBeDisabled();
  });

  it('can be readonly', () => {
    const { container } = render(
      <Textarea id="test" readOnly />
    );
    const textarea = container.querySelector('textarea');
    expect(textarea).toHaveAttribute('readonly');
  });

  it('sets aria-invalid when error is present', () => {
    const { container } = render(
      <Textarea id="test" error="Error message" />
    );
    const textarea = container.querySelector('textarea');
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
  });

  it('respects maxLength', () => {
    const { container } = render(
      <Textarea id="test" maxLength={50} />
    );
    const textarea = container.querySelector('textarea');
    expect(textarea).toHaveAttribute('maxLength', '50');
  });

  it('supports different sizes', () => {
    const { container: comfortable } = render(
      <Textarea id="test1" size="comfortable" />
    );
    const { container: compact } = render(
      <Textarea id="test2" size="compact" />
    );

    expect(comfortable.querySelector('textarea')).toBeInTheDocument();
    expect(compact.querySelector('textarea')).toBeInTheDocument();
  });

  it('supports different variants', () => {
    const { container: primary } = render(
      <Textarea id="test1" variant="primary" />
    );
    const { container: secondary } = render(
      <Textarea id="test2" variant="secondary" />
    );

    expect(primary.querySelector('textarea')).toBeInTheDocument();
    expect(secondary.querySelector('textarea')).toBeInTheDocument();
  });

  describe('Keyboard navigation', () => {
    it('is reachable with Tab in document order and accepts typing', async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Textarea id="test" label="Descripción" />
          <button>After</button>
        </>
      );
      const textarea = screen.getByLabelText('Descripción') as HTMLTextAreaElement;

      await user.tab();
      expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
      await user.tab();
      expect(textarea).toHaveFocus();

      await user.keyboard('Hello World');
      expect(textarea.value).toBe('Hello World');
    });

    it('is not reachable with Tab when disabled', async () => {
      const user = userEvent.setup();
      render(
        <>
          <Textarea id="test" label="Descripción" disabled />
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
        <Textarea id="test" label="Descripción" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (with error)', async () => {
      const { container } = render(
        <Textarea id="test" label="Descripción" error="Este campo es obligatorio" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (disabled)', async () => {
      const { container } = render(
        <Textarea id="test" label="Descripción" disabled />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (readonly with value)', async () => {
      const { container } = render(
        <Textarea id="test" label="Descripción" readOnly value="Texto guardado" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });
});
