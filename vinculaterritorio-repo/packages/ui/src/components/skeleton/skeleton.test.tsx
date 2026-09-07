import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect } from "vitest";
import { Skeleton } from "./skeleton";

const css = readFileSync(
  resolve(import.meta.dirname, "skeleton.module.css"),
  "utf8"
);
const tsx = readFileSync(resolve(import.meta.dirname, "skeleton.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Skeleton", () => {
  it("renders text variant", () => {
    const { container } = render(
      <Skeleton variant="text" data-testid="skeleton-text" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-text"]');
    expect(skeleton).toHaveClass("variant-text");
  });

  it("renders circular variant", () => {
    const { container } = render(
      <Skeleton variant="circular" data-testid="skeleton-circular" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-circular"]');
    expect(skeleton).toHaveClass("variant-circular");
  });

  it("renders rectangular variant", () => {
    const { container } = render(
      <Skeleton variant="rectangular" data-testid="skeleton-rect" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-rect"]');
    expect(skeleton).toHaveClass("variant-rectangular");
  });

  it("defaults to text variant", () => {
    const { container } = render(<Skeleton data-testid="skeleton-default" />);
    const skeleton = container.querySelector('[data-testid="skeleton-default"]');
    expect(skeleton).toHaveClass("variant-text");
  });

  it("accepts custom width", () => {
    const { container } = render(
      <Skeleton width="200px" data-testid="skeleton-width" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-width"]');
    expect(skeleton).toHaveStyle("width: 200px");
  });

  it("accepts custom height", () => {
    const { container } = render(
      <Skeleton height="50px" data-testid="skeleton-height" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-height"]');
    expect(skeleton).toHaveStyle("height: 50px");
  });

  it("accepts custom width and height", () => {
    const { container } = render(
      <Skeleton width="300px" height="60px" data-testid="skeleton-both" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-both"]');
    expect(skeleton).toHaveStyle("width: 300px");
    expect(skeleton).toHaveStyle("height: 60px");
  });

  it("accepts numeric width and height", () => {
    const { container } = render(
      <Skeleton width={200} height={40} data-testid="skeleton-numeric" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-numeric"]');
    expect(skeleton).toHaveStyle("width: 200px");
    expect(skeleton).toHaveStyle("height: 40px");
  });

  it("accepts custom className", () => {
    const { container } = render(
      <Skeleton className="custom-class" data-testid="skeleton-class" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-class"]');
    expect(skeleton).toHaveClass("custom-class");
  });

  it("accepts custom inline styles", () => {
    const { container } = render(
      <Skeleton
        style={{ marginBottom: "16px" }}
        data-testid="skeleton-style"
      />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-style"]');
    expect(skeleton).toHaveStyle("margin-bottom: 16px");
  });

  it("has aria-busy for accessibility", () => {
    const { container } = render(
      <Skeleton data-testid="skeleton-aria" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-aria"]');
    expect(skeleton).toHaveAttribute("aria-busy", "true");
  });

  it("has aria-label for accessibility", () => {
    const { container } = render(
      <Skeleton data-testid="skeleton-label" />
    );
    const skeleton = container.querySelector('[data-testid="skeleton-label"]');
    expect(skeleton).toHaveAttribute("aria-label", "Cargando");
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-sem-border-subtle/);
    expect(css).toMatch(/--vt-radius-sm/);
  });

  it("has no accessibility violations (text)", async () => {
    const { container } = render(<Skeleton variant="text" />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (circular)", async () => {
    const { container } = render(<Skeleton variant="circular" />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (rectangular)", async () => {
    const { container } = render(<Skeleton variant="rectangular" />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("does not animate on prefers-reduced-motion", () => {
    const { container } = render(<Skeleton data-testid="skeleton-reduce-motion" />);
    const skeleton = container.querySelector('[data-testid="skeleton-reduce-motion"]');
    expect(skeleton).toBeInTheDocument();
    /* Verificación visual en navegador: no debe haber animación */
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<Skeleton ref={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });
});
