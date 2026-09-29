import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { EmptyState } from "./empty-state";

const css = readFileSync(
  resolve(import.meta.dirname, "empty-state.module.css"),
  "utf8"
);
const tsx = readFileSync(resolve(import.meta.dirname, "empty-state.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("EmptyState", () => {
  it("renders with title", () => {
    render(<EmptyState headingLevel={2} title="Sin resultados" />);
    expect(screen.getByText("Sin resultados")).toBeInTheDocument();
  });

  it("renders with title and description", () => {
    render(
      <EmptyState headingLevel={2}
        title="Sin resultados"
        description="No encontramos ningún elemento que coincida con tu búsqueda"
      />
    );
    expect(screen.getByText("Sin resultados")).toBeInTheDocument();
    expect(
      screen.getByText(
        "No encontramos ningún elemento que coincida con tu búsqueda"
      )
    ).toBeInTheDocument();
  });

  it("renders with icon", () => {
    const { container } = render(
      <EmptyState headingLevel={2} title="Sin datos" icon={<span>📭</span>} />
    );
    expect(container.querySelector(".icon")).toBeInTheDocument();
    expect(screen.getByText("📭")).toBeInTheDocument();
  });

  it("renders all size variants", () => {
    const { rerender, container } = render(
      <EmptyState headingLevel={2} size="comfortable" title="Comfortable" />
    );
    expect(container.querySelector(".size-comfortable")).toBeInTheDocument();

    rerender(<EmptyState headingLevel={2} size="compact" title="Compact" />);
    expect(container.querySelector(".size-compact")).toBeInTheDocument();
  });

  it("renders action button when provided", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    render(
      <EmptyState headingLevel={2}
        title="Sin datos"
        action={{
          label: "Crear nuevo",
          onClick: onAction,
        }}
      />
    );

    const button = screen.getByText("Crear nuevo");
    await user.click(button);

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("has role status for accessibility", () => {
    const { container } = render(<EmptyState headingLevel={2} title="Test" />);
    expect(container.querySelector('[role="status"]')).toBeInTheDocument();
  });

  it("hides icon from screen readers with aria-hidden", () => {
    const { container } = render(
      <EmptyState headingLevel={2} title="Test" icon={<span>🎯</span>} />
    );
    const icon = container.querySelector(".icon");
    expect(icon).toHaveAttribute("aria-hidden", "true");
  });

  it("sets data-vt-density on compact size", () => {
    const { container } = render(
      <EmptyState headingLevel={2} size="compact" title="Compact" />
    );
    const emptyState = container.querySelector(".empty-state");
    expect(emptyState).toHaveAttribute("data-vt-density", "compact");
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-sem-text-primary/);
    /*
     * `--vt-sem-int-rest` YA NO tiene que estar aquí, y su ausencia es el
     * arreglo, no una pérdida.
     *
     * Esta hoja tenía un bloque `.action-button` con su propio relleno, borde,
     * `:hover`, `:active`, `:disabled` y `:focus-visible`: una copia del botón
     * del producto que había que mantener aparte y que se desviaba sola. Ahora
     * la acción la pinta el `Button` del sistema y aquí sólo queda la
     * colocación, que sí es decisión de este componente.
     *
     * Se afirma al revés para que no vuelva: si alguien redefine el relleno
     * interactivo en esta hoja, está reconstruyendo el botón.
     */
    expect(css).not.toMatch(/--vt-sem-int-rest|--vt-sem-int-hover|--vt-sem-int-active/);
  });

  it("has no accessibility violations (basic)", async () => {
    const { container } = render(
      <EmptyState headingLevel={2} title="No data found" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (with description)", async () => {
    const { container } = render(
      <EmptyState headingLevel={2}
        title="No data found"
        description="Try adjusting your filters or search terms"
      />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (with action)", async () => {
    const { container } = render(
      <EmptyState headingLevel={2}
        title="No data found"
        action={{
          label: "Create new",
          onClick: () => {},
        }}
      />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (full featured)", async () => {
    const { container } = render(
      <EmptyState headingLevel={2}
        icon={<span>📭</span>}
        title="No data found"
        description="Try adjusting your filters or search terms"
        action={{
          label: "Create new",
          onClick: () => {},
        }}
      />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("Keyboard navigation", () => {
    it("action button is reachable with Tab", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <EmptyState headingLevel={2}
            title="Test"
            action={{
              label: "Action",
              onClick: () => {},
            }}
          />
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "Action" })).toHaveFocus();
    });

    it("action button activates with Enter", async () => {
      const user = userEvent.setup();
      const onAction = vi.fn();

      render(
        <EmptyState headingLevel={2}
          title="Test"
          action={{
            label: "Action",
            onClick: onAction,
          }}
        />
      );

      const button = screen.getByRole("button", { name: "Action" });
      button.focus();
      await user.keyboard("{Enter}");

      expect(onAction).toHaveBeenCalledTimes(1);
    });

    it("action button activates with Space", async () => {
      const user = userEvent.setup();
      const onAction = vi.fn();

      render(
        <EmptyState headingLevel={2}
          title="Test"
          action={{
            label: "Action",
            onClick: onAction,
          }}
        />
      );

      const button = screen.getByRole("button", { name: "Action" });
      button.focus();
      await user.keyboard(" ");

      expect(onAction).toHaveBeenCalledTimes(1);
    });
  });

  describe("#279 · el nivel del encabezado lo decide el documento", () => {
    it.each([2, 3, 4] as const)("pinta un h%i cuando se le pide", (nivel) => {
      render(<EmptyState headingLevel={nivel} title="Vacío" />);
      expect(screen.getByRole("heading", { name: "Vacío" }).tagName).toBe(`H${nivel}`);
    });

    it("no tiene valor por defecto: el tipo exige headingLevel", () => {
      // Si alguien le devuelve el `= 3`, vuelve el h1 → h3 de /funding.
      expect(tsx).toMatch(/headingLevel: 2 \| 3 \| 4;/);
      expect(tsx).not.toMatch(/headingLevel\s*=\s*\d/);
    });

    it("bajo un h1, axe no marca heading-order con headingLevel={2}", async () => {
      const { container } = render(
        <main>
          <h1>Página</h1>
          <EmptyState headingLevel={2} title="Vacío" />
        </main>
      );
      expect(await axe(container)).toHaveNoViolations();
    });

    it("bajo un h1, un h3 SÍ es heading-order (la prueba muerde)", async () => {
      const { container } = render(
        <main>
          <h1>Página</h1>
          <EmptyState headingLevel={3} title="Vacío" />
        </main>
      );
      const r = await axe(container);
      expect(r.violations.map((v) => v.id)).toContain("heading-order");
    });
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<EmptyState headingLevel={2} ref={ref} title="Test" />);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });
});
