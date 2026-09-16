import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Save, Trash2 } from "lucide-react";
import { Button, buttonLinkProps } from "./button";

const css = readFileSync(resolve(import.meta.dirname, "button.module.css"), "utf8");
const tsx = readFileSync(resolve(import.meta.dirname, "button.tsx"), "utf8");

expect.extend(toHaveNoViolations);

describe("Button", () => {
  it("renders with text", () => {
    render(<Button>Click me</Button>);
    expect(screen.getByText("Click me")).toBeInTheDocument();
  });

  it("renders all variants", () => {
    const { rerender } = render(<Button variant="primary">Primary</Button>);
    expect(screen.getByRole("button", { name: "Primary" })).toHaveClass(
      "variant-primary"
    );

    rerender(<Button variant="secondary">Secondary</Button>);
    expect(screen.getByRole("button", { name: "Secondary" })).toHaveClass(
      "variant-secondary"
    );

    rerender(<Button variant="tertiary">Tertiary</Button>);
    expect(screen.getByRole("button", { name: "Tertiary" })).toHaveClass(
      "variant-tertiary"
    );
  });

  it("renders all sizes", () => {
    const { rerender } = render(<Button size="comfortable">Comfortable</Button>);
    expect(screen.getByRole("button", { name: "Comfortable" })).toHaveClass(
      "size-comfortable"
    );

    rerender(<Button size="compact">Compact</Button>);
    expect(screen.getByRole("button", { name: "Compact" })).toHaveClass(
      "size-compact"
    );
  });

  it("handles disabled state", () => {
    render(<Button disabled>Disabled</Button>);
    expect(screen.getByRole("button", { name: "Disabled" })).toBeDisabled();
  });

  it("handles loading state", () => {
    render(<Button loading>Loading</Button>);
    const button = screen.getByRole("button", { name: "Loading" });
    expect(button).toBeDisabled();
    expect(button).toHaveClass("loading");
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("por defecto no es submit (guardar ≠ publicar accidental)", () => {
    render(
      <form>
        <Button>Acción</Button>
      </form>
    );
    expect(screen.getByRole("button", { name: "Acción" })).toHaveAttribute(
      "type",
      "button"
    );
  });

  it("sella compact en el control para --vt-density-control, no en el perfil", () => {
    const { rerender } = render(<Button size="compact">Compact</Button>);
    expect(screen.getByRole("button", { name: "Compact" })).toHaveAttribute(
      "data-vt-density",
      "compact"
    );
    rerender(<Button size="comfortable">Comfortable</Button>);
    expect(
      screen.getByRole("button", { name: "Comfortable" })
    ).not.toHaveAttribute("data-vt-density");
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-font-ui/);
    expect(css).toMatch(/--vt-density-control/);
    expect(css).toMatch(/--vt-sem-focus-ring/);
  });

  it("has no accessibility violations (primary)", async () => {
    const { container } = render(<Button variant="primary">Primary</Button>);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (secondary)", async () => {
    const { container } = render(
      <Button variant="secondary">Secondary</Button>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (tertiary)", async () => {
    const { container } = render(
      <Button variant="tertiary">Tertiary</Button>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations (loading y disabled)", async () => {
    const { container } = render(
      <>
        <Button loading>Guardando</Button>
        <Button disabled>No disponible</Button>
      </>
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("Keyboard navigation", () => {
    it("is reachable with Tab in document order", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Button>Target</Button>
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "Target" })).toHaveFocus();
    });

    it("activates with Enter", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<Button onClick={onClick}>Enter test</Button>);
      await user.tab();
      expect(screen.getByRole("button", { name: "Enter test" })).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("activates with Space", async () => {
      const user = userEvent.setup();
      const onClick = vi.fn();
      render(<Button onClick={onClick}>Space test</Button>);
      await user.tab();
      await user.keyboard(" ");
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("is not reachable with Tab when disabled", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Button disabled>Disabled</Button>
          <button>After</button>
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Ref test</Button>);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});

/**
 * Lo que se anade el 13-09-2026: ranuras de icono y variante de peligro.
 *
 * El boton no tenia forma de llevar icono, asi que cada consumidor que queria
 * uno se construia su propio boton a mano —el «Cerrar sesion» de la barra
 * superior era uno de esos— y el sistema de diseno se quedaba mirando. Y no
 * habia lenguaje visual para lo destructivo en un producto que si tiene actos
 * irreversibles.
 */
describe("Button — iconos y peligro", () => {
  it("el icono es decorativo: el nombre accesible sigue siendo el rotulo", () => {
    const { container } = render(<Button iconStart={Save}>Guardar</Button>);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
  });

  it("admite icono al inicio y al final a la vez", () => {
    const { container } = render(
      <Button iconStart={Save} iconEnd={Trash2}>
        Dos
      </Button>,
    );
    expect(container.querySelectorAll("svg")).toHaveLength(2);
  });

  it("con loading el icono de inicio cede el sitio al girador", () => {
    const { container } = render(
      <Button iconStart={Save} loading>
        Guardando
      </Button>,
    );
    // Un glifo girando y un icono fijo a la izquierda del mismo rotulo no
    // significan nada juntos.
    expect(container.querySelectorAll("svg")).toHaveLength(0);
    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  });

  it("un boton solo de icono avisa en desarrollo si no trae aria-label", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<Button iconStart={Trash2} />);
    expect(aviso).toHaveBeenCalledOnce();
    aviso.mockRestore();
  });

  it("con aria-label no avisa, y ese es su nombre accesible", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<Button iconStart={Trash2} aria-label="Eliminar" />);
    expect(aviso).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Eliminar" })).toBeInTheDocument();
    aviso.mockRestore();
  });

  it("la variante danger usa la familia de feedback, no un relleno solido", () => {
    // El par texto-sobre-superficie de peligro ya lo vigila check-contrast en
    // los dos temas; `--vt-sem-fb-danger-solid` no lo mide nadie y en oscuro es
    // un rojo claro. Esta prueba fija la decision para que no se revierta a
    // «primario pero rojo» sin darse cuenta.
    expect(css).toContain("--vt-sem-fb-danger-surface");
    expect(css).toContain("--vt-sem-fb-danger-text");
    expect(css).not.toMatch(/\.variant-danger\s*\{[^}]*background:\s*var\(--vt-sem-fb-danger-solid\)/);
  });

  it("danger no rompe axe", async () => {
    const { container } = render(
      <Button variant="danger" iconStart={Trash2}>
        Terminar convenio
      </Button>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  describe("buttonLinkProps — apariencia de boton sobre un enlace real", () => {
    it("un enlace con la apariencia sigue siendo un enlace, no un boton", () => {
      // Esta es la razon de existir del helper. `apps/web` pintaba los CTA de
      // navegacion con `.btn`/`.btnPrimary` copiados en la hoja de la pagina;
      // la alternativa facil habria sido <Button onClick={router.push}>, que
      // se ve igual y le cambia el rol a quien usa lector de pantalla.
      render(
        <a href="/needs/new" {...buttonLinkProps()}>
          Registrar necesidad
        </a>,
      );
      const enlace = screen.getByRole("link", { name: "Registrar necesidad" });
      expect(enlace).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("devuelve exactamente las clases del boton del sistema", () => {
      const { className } = buttonLinkProps({ variant: "secondary" });
      expect(className.split(" ")).toContain("button");
      expect(className.split(" ")).toContain("variant-secondary");
      expect(className.split(" ")).toContain("size-comfortable");
    });

    it("compact viaja tambien por el atributo de densidad, como en Button", () => {
      // Sin esto el enlace compacto encogeria de letra pero no de caja: la
      // densidad de este sistema se resuelve con `data-vt-density`, no solo
      // con la clase.
      const props = buttonLinkProps({ size: "compact" });
      expect(props["data-vt-density"]).toBe("compact");
      expect(buttonLinkProps()["data-vt-density"]).toBeUndefined();
    });

    it("no ofrece `disabled`: un enlace no se deshabilita", () => {
      expect(tsx).not.toMatch(/ButtonLinkAppearance[\s\S]*?disabled/);
    });

    it("un enlace con apariencia de boton no rompe axe", async () => {
      const { container } = render(
        <a href="/contexto" {...buttonLinkProps()}>
          Elegir contexto
        </a>,
      );
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});
