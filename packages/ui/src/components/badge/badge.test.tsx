import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect } from "vitest";
import { Badge } from "./badge";

expect.extend(toHaveNoViolations);

describe("Badge", () => {
  it("renders the default label for each need status (text always visible)", () => {
    const { rerender } = render(<Badge status="draft" />);
    expect(screen.getByText("Borrador")).toBeInTheDocument();

    rerender(<Badge status="structured" />);
    expect(screen.getByText("Estructurada")).toBeInTheDocument();

    rerender(<Badge status="converted" />);
    expect(screen.getByText("Convertida")).toBeInTheDocument();

    rerender(<Badge status="archived" />);
    expect(screen.getByText("Archivada")).toBeInTheDocument();
  });

  it("maps each need status to a single tone", () => {
    const { rerender } = render(<Badge status="draft" data-testid="b" />);
    expect(screen.getByTestId("b")).toHaveClass("tone-warning");

    rerender(<Badge status="structured" data-testid="b" />);
    expect(screen.getByTestId("b")).toHaveClass("tone-info");

    rerender(<Badge status="converted" data-testid="b" />);
    expect(screen.getByTestId("b")).toHaveClass("tone-success");

    rerender(<Badge status="archived" data-testid="b" />);
    expect(screen.getByTestId("b")).toHaveClass("tone-neutral");
  });

  it("never applies more than one tone class", () => {
    render(<Badge status="draft" data-testid="b" />);
    const toneClasses = Array.from(screen.getByTestId("b").classList).filter(
      (c) => c.startsWith("tone-")
    );
    expect(toneClasses).toHaveLength(1);
  });

  it("supports generic visibility states with explicit tone and text", () => {
    const { rerender } = render(<Badge tone="neutral">No publicado</Badge>);
    expect(screen.getByText("No publicado")).toHaveClass("tone-neutral");

    rerender(<Badge tone="neutral">Privada</Badge>);
    expect(screen.getByText("Privada")).toHaveClass("tone-neutral");

    rerender(<Badge tone="danger">Revocada</Badge>);
    expect(screen.getByText("Revocada")).toHaveClass("tone-danger");
  });

  it("explicit children override the status default label", () => {
    render(<Badge status="draft">Borrador local</Badge>);
    expect(screen.getByText("Borrador local")).toBeInTheDocument();
    expect(screen.queryByText("Borrador")).not.toBeInTheDocument();
  });

  it("renders a shape glyph hidden from assistive tech (color never sole carrier)", () => {
    const { container } = render(<Badge status="converted" />);
    const glyph = container.querySelector('[aria-hidden="true"]');
    expect(glyph).not.toBeNull();
    expect(glyph!.textContent).not.toBe("");
  });

  it("uses distinct glyphs for distinct tones (shape carries meaning)", () => {
    const glyphOf = (ui: React.ReactElement) => {
      const { container, unmount } = render(ui);
      const g = container.querySelector('[aria-hidden="true"]')!.textContent;
      unmount();
      return g;
    };
    const glyphs = [
      glyphOf(<Badge tone="neutral">a</Badge>),
      glyphOf(<Badge tone="info">a</Badge>),
      glyphOf(<Badge tone="success">a</Badge>),
      glyphOf(<Badge tone="warning">a</Badge>),
      glyphOf(<Badge tone="danger">a</Badge>),
    ];
    expect(new Set(glyphs).size).toBe(5);
  });

  it("applies both densities", () => {
    const { rerender } = render(<Badge status="draft" data-testid="b" />);
    expect(screen.getByTestId("b")).toHaveClass("size-comfortable");

    rerender(<Badge status="draft" size="compact" data-testid="b" />);
    expect(screen.getByTestId("b")).toHaveClass("size-compact");
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLSpanElement>();
    render(<Badge ref={ref} status="draft" />);
    expect(ref.current).toBeInstanceOf(HTMLSpanElement);
  });

  describe("Keyboard", () => {
    it("is not interactive: Tab skips the badge", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Badge status="draft" data-testid="b" />
          <button>After</button>
        </>
      );
      expect(screen.getByTestId("b")).not.toHaveAttribute("tabindex");
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });
  });

  describe("Accessibility", () => {
    it("has no accessibility violations (all need statuses)", async () => {
      const { container } = render(
        <>
          <Badge status="draft" />
          <Badge status="structured" />
          <Badge status="converted" />
          <Badge status="archived" />
        </>
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("has no accessibility violations (generic tones, compact)", async () => {
      const { container } = render(
        <>
          <Badge tone="neutral" size="compact">
            No publicado
          </Badge>
          <Badge tone="danger" size="compact">
            Revocada
          </Badge>
        </>
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });
});
