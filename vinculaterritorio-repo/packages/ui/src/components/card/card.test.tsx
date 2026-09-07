import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect } from "vitest";
import { Card } from "./card";

const css = readFileSync(
  resolve(import.meta.dirname, "card.module.css"),
  "utf8"
);
const tsx = readFileSync(resolve(import.meta.dirname, "card.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Card", () => {
  it("renders with children", () => {
    render(<Card>Card content</Card>);
    expect(screen.getByText("Card content")).toBeInTheDocument();
  });

  it("renders all variant classes", () => {
    const { rerender, container } = render(
      <Card variant="default">Default</Card>
    );
    expect(container.querySelector(".variant-default")).toBeInTheDocument();

    rerender(<Card variant="elevated">Elevated</Card>);
    expect(container.querySelector(".variant-elevated")).toBeInTheDocument();

    rerender(<Card variant="outlined">Outlined</Card>);
    expect(container.querySelector(".variant-outlined")).toBeInTheDocument();
  });

  it("defaults to variant default", () => {
    const { container } = render(<Card>Default variant</Card>);
    expect(container.querySelector(".variant-default")).toBeInTheDocument();
  });

  it("accepts arbitrary className", () => {
    const { container } = render(
      <Card className="custom-class">Content</Card>
    );
    expect(container.querySelector(".custom-class")).toBeInTheDocument();
  });

  it("renders with children elements", () => {
    render(
      <Card>
        <h2>Title</h2>
        <p>Description</p>
      </Card>
    );
    expect(screen.getByText("Title")).toBeInTheDocument();
    expect(screen.getByText("Description")).toBeInTheDocument();
  });

  it("forwards additional HTML attributes", () => {
    const { container } = render(
      <Card data-testid="my-card" id="card-1">
        Content
      </Card>
    );
    const card = container.querySelector('[data-testid="my-card"]');
    expect(card).toBeInTheDocument();
    expect(card).toHaveAttribute("id", "card-1");
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-sem-bg-surface/);
    expect(css).toMatch(/--vt-radius-md/);
  });

  it("has no accessibility violations (default)", async () => {
    const { container } = render(
      <Card>
        <h2>Card title</h2>
        <p>Card content</p>
      </Card>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (elevated)", async () => {
    const { container } = render(
      <Card variant="elevated">
        <h2>Card title</h2>
        <p>Card content</p>
      </Card>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (outlined)", async () => {
    const { container } = render(
      <Card variant="outlined">
        <h2>Card title</h2>
        <p>Card content</p>
      </Card>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<Card ref={ref}>Content</Card>);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });
});
