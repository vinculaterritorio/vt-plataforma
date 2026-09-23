import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PageHeader } from "./page-header";

describe("PageHeader", () => {
  it("renders title", () => {
    render(<PageHeader title="Crear necesidad" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Crear necesidad");
  });

  it("renders breadcrumbs with links", () => {
    const breadcrumbs = [
      { label: "Inicio", href: "/" },
      { label: "Necesidades" },
    ];
    render(<PageHeader title="Test" breadcrumbs={breadcrumbs} />);
    expect(screen.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
    expect(screen.getByText("Necesidades")).toBeInTheDocument();
  });

  it("renders visibility badge with correct text", () => {
    render(<PageHeader title="Test" visibility="organization" />);
    expect(screen.getByText("Tu organización")).toBeInTheDocument();
  });

  it("renders visibility options", () => {
    const { rerender } = render(<PageHeader title="Test" visibility="private" />);
    expect(screen.getByText("Solo vos")).toBeInTheDocument();

    rerender(<PageHeader title="Test" visibility="public" />);
    expect(screen.getByText("Público")).toBeInTheDocument();
  });

  it("renders actions slot", () => {
    render(
      <PageHeader
        title="Test"
        actions={
          <button type="button">Guardar</button>
        }
      />
    );
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("renders children content", () => {
    render(
      <PageHeader title="Test">
        <p>Additional content</p>
      </PageHeader>
    );
    expect(screen.getByText("Additional content")).toBeInTheDocument();
  });

  it("omits breadcrumbs if not provided", () => {
    render(<PageHeader title="Test" />);
    expect(screen.queryByRole("navigation", { name: /migas/i })).not.toBeInTheDocument();
  });

  it("omits visibility badge if not provided", () => {
    render(<PageHeader title="Test" />);
    const badges = screen.queryAllByText(/Solo vos|Tu organización|Público/);
    expect(badges).toHaveLength(0);
  });
});
