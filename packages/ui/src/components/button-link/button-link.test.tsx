import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ButtonLink } from "./button-link";

describe("ButtonLink", () => {
  it("renders as an anchor element", () => {
    render(<ButtonLink href="/test">Click me</ButtonLink>);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/test");
    expect(link).toHaveTextContent("Click me");
  });

  it("supports all variants", () => {
    const { rerender } = render(
      <ButtonLink href="#" variant="primary">
        Primary
      </ButtonLink>
    );
    expect(screen.getByText("Primary")).toHaveClass("variant-primary");

    rerender(
      <ButtonLink href="#" variant="secondary">
        Secondary
      </ButtonLink>
    );
    expect(screen.getByText("Secondary")).toHaveClass("variant-secondary");
  });

  it("supports all sizes", () => {
    const { rerender } = render(
      <ButtonLink href="#" size="comfortable">
        Comfortable
      </ButtonLink>
    );
    expect(screen.getByText("Comfortable")).toHaveClass("size-comfortable");

    rerender(
      <ButtonLink href="#" size="lg">
        Large
      </ButtonLink>
    );
    expect(screen.getByText("Large")).toHaveClass("size-lg");
  });

  it("disables navigation when aria-disabled is set", () => {
    render(
      <ButtonLink href="/test" aria-disabled={true}>
        Disabled
      </ButtonLink>
    );
    expect(screen.getByRole("link")).toHaveAttribute("aria-disabled", "true");
  });

  it("works with target and rel attributes", () => {
    render(
      <ButtonLink href="/test" target="_blank" rel="noopener noreferrer">
        External
      </ButtonLink>
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
