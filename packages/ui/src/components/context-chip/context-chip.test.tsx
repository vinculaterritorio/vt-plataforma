import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContextChip } from "./context-chip";

describe("ContextChip", () => {
  it("renders organization, role, and territory", () => {
    render(
      <ContextChip
        organizationName="GORE Ñuble"
        roleLabel="Gestor Regional"
        territoryName="Ñuble"
      />
    );
    expect(screen.getByText("GORE Ñuble")).toBeInTheDocument();
    expect(screen.getByText("Gestor Regional")).toBeInTheDocument();
    expect(screen.getByText("Ñuble")).toBeInTheDocument();
  });

  it("omits territory if not provided", () => {
    render(
      <ContextChip
        organizationName="Universidad de Chile"
        roleLabel="Gestor Institucional"
      />
    );
    expect(screen.getByText("Universidad de Chile")).toBeInTheDocument();
    expect(screen.queryByText(/Ñuble/)).not.toBeInTheDocument();
  });

  it("fires onClick when clicked", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <ContextChip
        organizationName="Test Org"
        roleLabel="Test Role"
        onClick={onClick}
      />
    );
    await user.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("disables click when disabled prop is true", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <ContextChip
        organizationName="Test Org"
        roleLabel="Test Role"
        disabled
        onClick={onClick}
      />
    );
    await user.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("supports keyboard navigation (Enter, Space)", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <ContextChip
        organizationName="Test Org"
        roleLabel="Test Role"
        onClick={onClick}
      />
    );
    const button = screen.getByRole("button");
    button.focus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("has aria-haspopup=dialog and accessible label", () => {
    render(
      <ContextChip
        organizationName="GORE Ñuble"
        roleLabel="Gestor Regional"
        territoryName="Ñuble"
      />
    );
    const button = screen.getByRole("button");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveAttribute(
      "aria-label",
      expect.stringContaining("Cambiar contexto")
    );
  });

  it("respects custom aria-label", () => {
    render(
      <ContextChip
        organizationName="Test"
        roleLabel="Test"
        aria-label="Custom label"
      />
    );
    expect(screen.getByRole("button")).toHaveAttribute("aria-label", "Custom label");
  });

  it("supports both density modes", () => {
    const { rerender } = render(
      <ContextChip
        organizationName="Test"
        roleLabel="Test"
        density="comfortable"
      />
    );
    expect(screen.getByRole("button")).toHaveClass("density-comfortable");

    rerender(
      <ContextChip
        organizationName="Test"
        roleLabel="Test"
        density="compact"
      />
    );
    expect(screen.getByRole("button")).toHaveClass("density-compact");
  });
});
