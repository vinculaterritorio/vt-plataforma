import React from "react";
import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect } from "vitest";
import { Button } from "./button";

expect.extend(toHaveNoViolations);

describe("Button", () => {
  it("renders with text", () => {
    render(<Button>Click me</Button>);
    expect(screen.getByText("Click me")).toBeInTheDocument();
  });

  it("renders all variants", () => {
    const { rerender } = render(<Button variant="primary">Primary</Button>);
    expect(screen.getByText("Primary")).toHaveClass("variant-primary");

    rerender(<Button variant="secondary">Secondary</Button>);
    expect(screen.getByText("Secondary")).toHaveClass("variant-secondary");

    rerender(<Button variant="tertiary">Tertiary</Button>);
    expect(screen.getByText("Tertiary")).toHaveClass("variant-tertiary");
  });

  it("renders all sizes", () => {
    const { rerender } = render(<Button size="comfortable">Comfortable</Button>);
    expect(screen.getByText("Comfortable")).toHaveClass("size-comfortable");

    rerender(<Button size="compact">Compact</Button>);
    expect(screen.getByText("Compact")).toHaveClass("size-compact");
  });

  it("handles disabled state", () => {
    render(<Button disabled>Disabled</Button>);
    const button = screen.getByText("Disabled");
    expect(button).toBeDisabled();
  });

  it("handles loading state", () => {
    render(<Button loading>Loading</Button>);
    const button = screen.getByText("Loading").closest("button");
    expect(button).toBeDisabled();
    expect(button).toHaveClass("loading");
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

  it("focuses correctly with keyboard", () => {
    render(<Button>Focus test</Button>);
    const button = screen.getByText("Focus test");
    button.focus();
    expect(button).toHaveFocus();
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Ref test</Button>);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});
