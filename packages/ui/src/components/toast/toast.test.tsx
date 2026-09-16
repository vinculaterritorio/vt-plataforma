import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Toast } from "./toast";

const css = readFileSync(
  resolve(import.meta.dirname, "toast.module.css"),
  "utf8"
);
const tsx = readFileSync(resolve(import.meta.dirname, "toast.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Toast", () => {
  it("renders with title", () => {
    const onDismiss = vi.fn();
    render(<Toast id="test-1" title="Toast title" onDismiss={onDismiss} />);
    expect(screen.getByText("Toast title")).toBeInTheDocument();
  });

  it("renders with title and description", () => {
    const onDismiss = vi.fn();
    render(
      <Toast
        id="test-1"
        title="Title"
        description="Description text"
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByText("Title")).toBeInTheDocument();
    expect(screen.getByText("Description text")).toBeInTheDocument();
  });

  it("renders all variant icons", () => {
    const onDismiss = vi.fn();
    const { rerender } = render(
      <Toast id="test-1" variant="success" title="Success" onDismiss={onDismiss} />
    );
    expect(screen.getByText("Success")).toBeInTheDocument();

    rerender(
      <Toast
        id="test-2"
        variant="warning"
        title="Warning"
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByText("Warning")).toBeInTheDocument();

    rerender(
      <Toast
        id="test-3"
        variant="danger"
        title="Danger"
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByText("Danger")).toBeInTheDocument();

    rerender(
      <Toast
        id="test-4"
        variant="info"
        title="Info"
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByText("Info")).toBeInTheDocument();
  });

  it("dismisses toast when close button is clicked", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    render(
      <Toast id="test-1" title="Test toast" onDismiss={onDismiss} />
    );

    const closeButton = screen.getByLabelText("Cerrar notificación");
    await user.click(closeButton);

    expect(onDismiss).toHaveBeenCalledWith("test-1");
  });

  it("auto-dismisses after duration", async () => {
    const onDismiss = vi.fn();

    render(
      <Toast
        id="test-1"
        title="Auto dismiss"
        duration={100}
        onDismiss={onDismiss}
      />
    );

    await waitFor(
      () => {
        expect(onDismiss).toHaveBeenCalledWith("test-1");
      },
      { timeout: 300 }
    );
  });

  it("does not auto-dismiss when duration is 0", async () => {
    const onDismiss = vi.fn();

    render(
      <Toast
        id="test-1"
        title="No auto dismiss"
        duration={0}
        onDismiss={onDismiss}
      />
    );

    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("renders action button when provided", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    const onAction = vi.fn();

    render(
      <Toast
        id="test-1"
        title="With action"
        action={{
          label: "Undo",
          onClick: onAction,
        }}
        onDismiss={onDismiss}
      />
    );

    const actionButton = screen.getByText("Undo");
    await user.click(actionButton);

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("has role status for accessibility", () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <Toast id="test-1" title="Test" onDismiss={onDismiss} />
    );
    expect(container.querySelector('[role="status"]')).toBeInTheDocument();
  });

  it("has aria-live polite", () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <Toast id="test-1" title="Test" onDismiss={onDismiss} />
    );
    expect(container.querySelector('[aria-live="polite"]')).toBeInTheDocument();
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-sem-fb-success-surface/);
    expect(css).toMatch(/--vt-motion-base/);
  });

  it("has no accessibility violations (success)", async () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <Toast id="test-1" variant="success" title="Success" onDismiss={onDismiss} />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (warning)", async () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <Toast id="test-1" variant="warning" title="Warning" onDismiss={onDismiss} />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (danger)", async () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <Toast id="test-1" variant="danger" title="Danger" onDismiss={onDismiss} />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (info)", async () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <Toast id="test-1" variant="info" title="Info" onDismiss={onDismiss} />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations with action", async () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <Toast
        id="test-1"
        title="With action"
        description="Description"
        action={{
          label: "Action",
          onClick: () => {},
        }}
        onDismiss={onDismiss}
      />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("Keyboard navigation", () => {
    it("close button is keyboard operable", async () => {
      const user = userEvent.setup();
      const onDismiss = vi.fn();

      render(
        <Toast id="test-1" title="Test" onDismiss={onDismiss} />
      );

      const closeButton = screen.getByLabelText("Cerrar notificación");
      closeButton.focus();
      await user.keyboard("{Enter}");

      expect(onDismiss).toHaveBeenCalledWith("test-1");
    });

    it("action button is reachable with Tab", async () => {
      const user = userEvent.setup();
      const onDismiss = vi.fn();

      render(
        <>
          <button>Before</button>
          <Toast
            id="test-1"
            title="Test"
            action={{
              label: "Action",
              onClick: () => {},
            }}
            onDismiss={onDismiss}
          />
        </>
      );

      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "Action" })).toHaveFocus();
    });
  });

  it("forwards ref", () => {
    const onDismiss = vi.fn();
    const ref = React.createRef<HTMLDivElement>();
    render(<Toast ref={ref} id="test-1" title="Test" onDismiss={onDismiss} />);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });

  describe("iconografia — Lucide, no glifos de la fuente del sistema", () => {
    it("el icono de variante es un SVG y no un caracter de texto", () => {
      const onDismiss = vi.fn();
      const { container } = render(
        <Toast id="t" variant="success" title="Listo" onDismiss={onDismiss} />,
      );
      expect(container.querySelector("svg.icon")).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/[✓⚠✕ℹ]/);
    });

    it("ya no existe la hoja del boton propio", () => {
      expect(css).not.toContain(".action-button");
      expect(css).not.toContain(".close-button");
    });

    it("el boton de cerrar conserva su nombre accesible", async () => {
      const onDismiss = vi.fn();
      render(<Toast id="t" title="T" duration={0} onDismiss={onDismiss} />);
      await userEvent.click(
        screen.getByRole("button", { name: "Cerrar notificación" }),
      );
      expect(onDismiss).toHaveBeenCalledWith("t");
    });
  });
});
