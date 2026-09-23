import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NavItem } from "./nav-item";

describe("NavItem", () => {
  it("renders as a link", () => {
    render(<NavItem href="/test">Home</NavItem>);
    expect(screen.getByRole("link")).toHaveTextContent("Home");
  });

  it("marks current item with aria-current=page", () => {
    render(
      <NavItem href="/test" current>
        Current
      </NavItem>
    );
    expect(screen.getByRole("link")).toHaveAttribute("aria-current", "page");
  });

  it("has current class when current=true", () => {
    const { rerender } = render(<NavItem href="/test">Not Current</NavItem>);
    expect(screen.getByRole("link")).not.toHaveClass("current");

    rerender(
      <NavItem href="/test" current>
        Current
      </NavItem>
    );
    expect(screen.getByRole("link")).toHaveClass("current");
  });

  it("supports density prop", () => {
    const { rerender } = render(
      <NavItem href="/test" density="comfortable">
        Comfortable
      </NavItem>
    );
    expect(screen.getByRole("link")).toHaveClass("densityComfortable");

    rerender(
      <NavItem href="/test" density="compact">
        Compact
      </NavItem>
    );
    expect(screen.getByRole("link")).toHaveClass("densityCompact");
  });

  it("accepts href and other anchor props", () => {
    render(
      <NavItem href="/test" title="Test title">
        Link
      </NavItem>
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/test");
    expect(link).toHaveAttribute("title", "Test title");
  });
});
