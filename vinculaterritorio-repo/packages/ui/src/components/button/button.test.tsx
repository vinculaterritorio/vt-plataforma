import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Button } from "./button";

const css = readFileSync(resolve(import.meta.dirname, "button.module.css"), "utf8");
const tsx = readFileSync(resolve(import.meta.dirname, "button.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Button", () => {
  it("renders with text", () => {
    render(<Button>Click me</Button>);
    expect(screen.getByText("Click me")).toBeInTheDocument();
  });

  it("renders all variants", () => {
    const { rerender } = render(<Button variant="primary">Primary</Button>);
    expect(screen.getByRole("button", { name: "Primary" })).toHaveClass(
      "variant-primary"
    );

    rerender(<Button variant="secondary">Secondary</Button>);
    expect(screen.getByRole("button", { name: "Secondary" })).toHaveClass(
      "variant-secondary"
    );

    rerender(<Button variant="tertiary">Tertiary</Button>);
    expect(screen.getByRole("button", { name: "Tertiary" })).toHaveClass(
      "variant-tertiary"
    );

    rerender(<Button variant="destructive">Destructive</Button>);
    expect(screen.getByRole("button", { name: "Destructive" })).toHaveClass(
      "variant-destructive"
    );
  });

  it("renders all sizes", () => {
    const { rerender } = render(<Button size="comfortable">Comfortable</Button>);
    expect(screen.getByRole("button", { name: "Comfortable" })).toHaveClass(
      "size-comfortable"
    );

    rerender(<Button size="compact">Compact</Button>);
    expect(screen.getByRole("button", { name: "Compact" })).toHaveClass(
      "size-compact"
    );
  });

  it("handles disabled state", () => {
    render(<Button disabled>Disabled</Button>);
    expect(screen.getByRole("button", { name: "Disabled" })).toBeDisabled();
  });

  it("handles loading state", () => {
    render(<Button loading>Loading</Button>);
    const button = screen.getByRole("button", { name: "Loading" });
    expect(button).toBeDisabled();
    expect(button).toHaveClass("loading");
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("por defecto no es submit (guardar ≠ publicar accidental)", () => {
    render(
      <form>
        <Button>Acción</Button>
      </form>
    );
    expect(screen.getByRole("button", { name: "Acción" })).toHaveAttribute(
      "type",
      "button"
    );
  });

  it("sella compact en el control para --vt-density-control, no en el perfil", () => {
    const { rerender } = render(<Button size="compact">Compact</Button>);
    expect(screen.getByRole("button", { name: "Compact" })).toHaveAttribute(
      "data-vt-density",
      "compact"
    );
    rerender(<Button size="comfortable">Comfortable</Button>);
    expect(
      screen.getByRole("button", { name: "Comfortable" })
    ).not.toHaveAttribute("data-vt-density");
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-font-ui/);
    expect(css).toMatch(/--vt-density-control/);
    expect(css).toMatch(/--vt-sem-focus-ring/);
  });

  it("has no accessibility violations (primary)", async () => {
    const { container } = render(<Button variant="primary">Primary</Button>);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (secondary)", async () => {
    const { container } = render(
      <Button variant="secondary">Secondary</Button>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (tertiary)", async () => {
    const { container } = render(
      <Button variant="tertiary">Tertiary</Button>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (loading y disabled)", async () => {
    const { container } = render(
      <>
        <Button loading>Guardando</Button>
        <Button disabled>No disponible</Button>
      </>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("Keyboard navigation", () => {
    it("is reachable with Tab in document order", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Button>Target</Button>
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "Target" })).toHaveFocus();
    });

    it("activates with Enter", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<Button onClick={onClick}>Enter test</Button>);
      await user.tab();
      expect(screen.getByRole("button", { name: "Enter test" })).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("activates with Space", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<Button onClick={onClick}>Space test</Button>);
      await user.tab();
      await user.keyboard(" ");
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("is not reachable with Tab when disabled", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Button disabled>Disabled</Button>
          <button>After</button>
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Ref test</Button>);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});
