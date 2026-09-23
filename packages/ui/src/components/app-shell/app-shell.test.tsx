import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AppShell } from "./app-shell";

describe("AppShell", () => {
  it("renders topbar", () => {
    render(
      <AppShell topbar={<header>Top</header>}>
        <p>Content</p>
      </AppShell>
    );
    expect(screen.getByText("Top")).toBeInTheDocument();
  });

  it("renders sidebar when provided", () => {
    render(
      <AppShell topbar={<header>Top</header>} sidebar={<nav>Nav</nav>}>
        <p>Content</p>
      </AppShell>
    );
    expect(screen.getByText("Nav")).toBeInTheDocument();
  });

  it("renders children (main content)", () => {
    render(
      <AppShell topbar={<header>Top</header>}>
        <p>Main Content</p>
      </AppShell>
    );
    expect(screen.getByText("Main Content")).toBeInTheDocument();
  });

  it("renders bottom nav when provided", () => {
    render(
      <AppShell topbar={<header>Top</header>} bottomNav={<nav>Bottom</nav>}>
        <p>Content</p>
      </AppShell>
    );
    expect(screen.getByText("Bottom")).toBeInTheDocument();
  });

  it("renders degradation banner when provided", () => {
    render(
      <AppShell
        topbar={<header>Top</header>}
        degradationBanner={<div>Service Degraded</div>}
      >
        <p>Content</p>
      </AppShell>
    );
    expect(screen.getByText("Service Degraded")).toBeInTheDocument();
  });

  it("renders without sidebar", () => {
    render(
      <AppShell topbar={<header>Top</header>}>
        <p>Content</p>
      </AppShell>
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});
