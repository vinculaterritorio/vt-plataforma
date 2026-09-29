import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Alert } from "./alert";

const css = readFileSync(
  resolve(import.meta.dirname, "alert.module.css"),
  "utf8"
);
const tsx = readFileSync(resolve(import.meta.dirname, "alert.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Alert", () => {
  it("renders with title", () => {
    render(<Alert title="Esta es una alerta" />);
    expect(screen.getByText("Esta es una alerta")).toBeInTheDocument();
  });

  it("renders with title and description", () => {
    render(
      <Alert
        title="Título"
        description="Esta es la descripción de la alerta"
      />
    );
    expect(screen.getByText("Título")).toBeInTheDocument();
    expect(screen.getByText("Esta es la descripción de la alerta")).toBeInTheDocument();
  });

  it("renders all variant icons with correct text", () => {
    const { rerender } = render(
      <Alert variant="success" title="Success" />
    );
    expect(screen.getByText("Success")).toBeInTheDocument();

    rerender(<Alert variant="warning" title="Warning" />);
    expect(screen.getByText("Warning")).toBeInTheDocument();

    rerender(<Alert variant="danger" title="Danger" />);
    expect(screen.getByText("Danger")).toBeInTheDocument();

    rerender(<Alert variant="info" title="Info" />);
    expect(screen.getByText("Info")).toBeInTheDocument();
  });

  it("renders all size variants", () => {
    const { rerender, container } = render(
      <Alert size="comfortable" title="Comfortable" />
    );
    expect(container.querySelector(".size-comfortable")).toBeInTheDocument();

    rerender(<Alert size="compact" title="Compact" />);
    expect(container.querySelector(".size-compact")).toBeInTheDocument();
  });

  it("renders action button when provided", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();

    render(
      <Alert
        title="Con acción"
        action={{
          label: "Deshacer",
          onClick: onAction,
        }}
      />
    );

    const button = screen.getByText("Deshacer");
    await user.click(button);

    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("renders dismiss button when dismissible is true", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    render(
      <Alert
        title="Dismissible"
        dismissible
        onDismiss={onDismiss}
      />
    );

    const dismissButton = screen.getByLabelText("Cerrar alerta");
    await user.click(dismissButton);

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("hides alert when dismissed", async () => {
    const user = userEvent.setup();

    render(
      <Alert
        title="Esta alerta se cierra"
        dismissible
      />
    );

    expect(screen.getByText("Esta alerta se cierra")).toBeInTheDocument();

    const dismissButton = screen.getByLabelText("Cerrar alerta");
    await user.click(dismissButton);

    expect(screen.queryByText("Esta alerta se cierra")).not.toBeInTheDocument();
  });

  it("renders children content", () => {
    render(
      <Alert title="Con contenido">
        <div>Contenido personalizado</div>
      </Alert>
    );
    expect(screen.getByText("Contenido personalizado")).toBeInTheDocument();
  });

  it("has role alert for accessibility", () => {
    const { container } = render(<Alert title="Test" />);
    expect(container.querySelector('[role="alert"]')).toBeInTheDocument();
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-sem-fb-success-surface/);
    expect(css).toMatch(/--vt-sem-fb-danger-border/);
  });

  it("has no accessibility violations (success)", async () => {
    const { container } = render(
      <Alert variant="success" title="Success alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (warning)", async () => {
    const { container } = render(
      <Alert variant="warning" title="Warning alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (danger)", async () => {
    const { container } = render(
      <Alert variant="danger" title="Danger alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (info)", async () => {
    const { container } = render(
      <Alert variant="info" title="Info alert" />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations with action and dismiss", async () => {
    const { container } = render(
      <Alert
        title="Full featured"
        description="Con botones de acción y cierre"
        action={{
          label: "Acción",
          onClick: () => {},
        }}
        dismissible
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
          <Alert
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

    it("dismiss button is keyboard operable", async () => {
      const user = userEvent.setup();
      const onDismiss = vi.fn();

      render(
        <Alert
          title="Test"
          dismissible
          onDismiss={onDismiss}
        />
      );

      const dismissButton = screen.getByLabelText("Cerrar alerta");
      dismissButton.focus();
      await user.keyboard("{Enter}");

      expect(onDismiss).toHaveBeenCalledTimes(1);
    });
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<Alert ref={ref} title="Test" />);
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });

  describe("iconografia — Lucide, no glifos de la fuente del sistema", () => {
    it("el icono de variante es un SVG y no un caracter de texto", () => {
      // Esto eran «✓ ⚠ ✕ ℹ» renderizados por la fuente del sistema.
      // CLAUDE.md fija Lucide; ademas los cuatro tenian cajas opticas distintas
      // entre si y «⚠» sale a color en Windows.
      const { container } = render(<Alert variant="warning" title="Aviso" />);
      const svg = container.querySelector("svg.icon");
      expect(svg).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/[✓⚠✕ℹ]/);
    });

    it("las cuatro variantes traen icono, y el de peligro no es el de cerrar", () => {
      // «✕» servia a la vez de «peligro» y de «cerrar»: el mismo caracter con
      // dos significados en la misma caja. Ahora son CircleX y X.
      for (const v of ["success", "warning", "danger", "info"] as const) {
        const { container, unmount } = render(<Alert variant={v} title="T" />);
        expect(container.querySelector("svg.icon")).toBeInTheDocument();
        unmount();
      }
      const { container } = render(
        <Alert variant="danger" title="T" dismissible onDismiss={() => {}} />,
      );
      const svgs = container.querySelectorAll("svg");
      expect(svgs.length).toBe(2);
      expect(svgs[0].innerHTML).not.toBe(svgs[1].innerHTML);
    });

    it("el icono no se dibuja con tipografia", () => {
      expect(css).not.toMatch(/\.icon\s*\{[^}]*font-size/);
      expect(css).not.toMatch(/\.icon\s*\{[^}]*font-weight/);
    });
  });

  describe("acciones — el Button del sistema, no una copia local", () => {
    it("ya no existe la hoja del boton propio", () => {
      // Se habia desviado en dos puntos medibles: sin `:focus-visible` (el
      // anillo lo ponia el navegador, no --vt-sem-focus-ring) y con
      // min-height:32px, bajo el objetivo tactil de 44px que pide CLAUDE.md.
      expect(css).not.toContain(".action-button");
      expect(css).not.toContain(".dismiss-button");
    });

    it("el boton de cerrar conserva su nombre accesible", async () => {
      const onDismiss = vi.fn();
      render(<Alert title="T" dismissible onDismiss={onDismiss} />);
      const cerrar = screen.getByRole("button", { name: "Cerrar alerta" });
      await userEvent.click(cerrar);
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("la tipografia sale de la escala, no de literales", () => {
      expect(css).toContain("--vt-type-");
      expect(css).not.toMatch(/font-size:\s*1[0-9]px/);
    });
  });
  describe("anuncio — alert interrumpe, status espera (#255)", () => {
    it("por defecto se anuncia como alert, como siempre", () => {
      render(<Alert variant="danger" title="Falló" />);
      expect(screen.getByRole("alert")).toHaveTextContent("Falló");
    });

    it("una confirmación puede anunciarse como status y deja de ser alert", () => {
      render(<Alert variant="success" role="status" title="Hecho" />);
      expect(screen.getByRole("status")).toHaveTextContent("Hecho");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("el título es h3 por defecto y admite otro nivel para no saltarse ninguno", () => {
      const { rerender } = render(<Alert title="Aviso" />);
      expect(screen.getByRole("heading", { level: 3, name: "Aviso" })).toBeInTheDocument();
      rerender(<Alert title="Aviso" headingLevel={2} />);
      expect(screen.getByRole("heading", { level: 2, name: "Aviso" })).toBeInTheDocument();
    });
  });
});
