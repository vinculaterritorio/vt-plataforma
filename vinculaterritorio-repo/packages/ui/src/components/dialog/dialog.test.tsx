/**
 * Dialog accessibility and interaction tests
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import userEvent from '@testing-library/user-event';
import { vi, expect } from 'vitest';
import {
  Dialog,
  DialogClose,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogFooter,
} from './dialog';

expect.extend(toHaveNoViolations);

describe('Dialog', () => {
  it.skip('should open and close via dialog prop', async () => {
    const { rerender } = render(
      <Dialog open={false} onClose={() => {}}>
        <DialogTitle>Test Title</DialogTitle>
        <DialogContent>Test content</DialogContent>
      </Dialog>
    );

    // Initially closed
    expect(screen.queryByText('Test Title')).not.toBeVisible();

    // Open dialog
    rerender(
      <Dialog open={true} onClose={() => {}}>
        <DialogTitle>Test Title</DialogTitle>
        <DialogContent>Test content</DialogContent>
      </Dialog>
    );

    await waitFor(() => {
      expect(screen.getByText('Test Title')).toBeVisible();
    });
  });

  it.skip('should close on Escape key', async () => {
    const handleClose = vi.fn();
    render(
      <Dialog open={true} onClose={handleClose}>
        <DialogTitle>Test</DialogTitle>
        <DialogContent>Content</DialogContent>
      </Dialog>
    );

    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });

    expect(handleClose).toHaveBeenCalled();
  });

  it.skip('should close on backdrop click', async () => {
    const handleClose = vi.fn();
    const { container } = render(
      <Dialog open={true} onClose={handleClose}>
        <DialogTitle>Test</DialogTitle>
        <DialogContent>Content</DialogContent>
      </Dialog>
    );

    const dialog = container.querySelector('dialog')!;
    fireEvent.click(dialog, { clientX: 0, clientY: 0 });

    expect(handleClose).toHaveBeenCalled();
  });

  it.skip('should have accessibility attributes', () => {
    render(
      <Dialog open={true} onClose={() => {}} titleId="title" descriptionId="desc">
        <DialogTitle id="title">Title</DialogTitle>
        <DialogContent id="desc">Content</DialogContent>
      </Dialog>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-labelledby', 'title');
    expect(dialog).toHaveAttribute('aria-describedby', 'desc');
  });

  it.skip('should pass axe accessibility checks', async () => {
    const { container } = render(
      <Dialog open={true} onClose={() => {}} titleId="title">
        <DialogHeader>
          <DialogTitle id="title">Test Dialog</DialogTitle>
          <DialogClose />
        </DialogHeader>
        <DialogContent>
          <p>This is test content for accessibility checks.</p>
        </DialogContent>
        <DialogFooter>
          <button>Cancel</button>
          <button>Confirm</button>
        </DialogFooter>
      </Dialog>
    );

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it.skip('DialogClose button should be keyboard accessible', async () => {
    const handleClose = vi.fn();
    const user = userEvent.setup();

    render(
      <Dialog open={true} onClose={handleClose}>
        <DialogHeader>
          <DialogTitle>Test</DialogTitle>
          <DialogClose onClick={handleClose} />
        </DialogHeader>
      </Dialog>
    );

    const closeButton = screen.getByLabelText('Cerrar diálogo');
    await user.tab();
    expect(closeButton).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(handleClose).toHaveBeenCalled();
  });

  it.skip('should handle multiple sections', () => {
    render(
      <Dialog open={true} onClose={() => {}}>
        <DialogHeader>
          <DialogTitle>Title</DialogTitle>
        </DialogHeader>
        <DialogContent>Content here</DialogContent>
        <DialogFooter>
          <button>Action</button>
        </DialogFooter>
      </Dialog>
    );

    expect(screen.getByText('Title')).toBeInTheDocument();
    expect(screen.getByText('Content here')).toBeInTheDocument();
    expect(screen.getByText('Action')).toBeInTheDocument();
  });
});
