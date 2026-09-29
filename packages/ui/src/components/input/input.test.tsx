import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Input } from "./input";

/* La hoja se lee para poder afirmar sobre sus declaraciones: hay decisiones
   —el alto por token, el punto de ruptura— que no se ven en el DOM de jsdom,
   porque jsdom no aplica CSS Modules. */
const css = readFileSync(
  resolve(import.meta.dirname, "input.module.css"),
  "utf8",
);

expect.extend(toHaveNoViolations);

describe("Input", () => {
  it("renders with label", () => {
    render(<Input id="test-input" label="Email" />);
    expect(screen.getByText("Email")).toBeInTheDocument();
  });

  it("renders without label", () => {
    render(<Input id="test-input" />);
    const input = screen.getByRole("textbox");
    expect(input).toBeInTheDocument();
  });

  it("renders all input types", () => {
    // password/number/search no exponen role "textbox": se consulta el DOM directo.
    const types = ["text", "email", "password", "tel", "number", "search", "url"];
    types.forEach((type) => {
      const { container, unmount } = render(
        <Input id={`test-${type}`} type={type as any} label={`Field ${type}`} />
      );
      const input = container.querySelector("input") as HTMLInputElement;
      expect(input).not.toBeNull();
      expect(input.type).toBe(type);
      unmount();
    });
  });

  it("renders all variants", () => {
    const { rerender } = render(
      <Input id="test-input" variant="primary" label="Primary" />
    );
    expect(screen.getByRole("textbox")).toHaveClass("variant-primary");

    rerender(<Input id="test-input" variant="secondary" label="Secondary" />);
    expect(screen.getByRole("textbox")).toHaveClass("variant-secondary");

    rerender(<Input id="test-input" variant="tertiary" label="Tertiary" />);
    expect(screen.getByRole("textbox")).toHaveClass("variant-tertiary");
  });

  it("renders all sizes", () => {
    const { rerender } = render(
      <Input id="test-input" size="comfortable" label="Comfortable" />
    );
    expect(screen.getByRole("textbox").closest(".wrapper")).toHaveClass(
      "size-comfortable"
    );

    rerender(<Input id="test-input" size="compact" label="Compact" />);
    expect(screen.getByRole("textbox").closest(".wrapper")).toHaveClass(
      "size-compact"
    );
  });

  it("handles disabled state", () => {
    render(<Input id="test-input" disabled label="Disabled" />);
    const input = screen.getByRole("textbox");
    expect(input).toBeDisabled();
  });

  it("handles readonly state", () => {
    render(<Input id="test-input" readOnly value="Read only" label="Read Only" />);
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input).toHaveClass("readonly");
  });

  it("displays error message", () => {
    render(
      <Input
        id="test-input"
        label="Email"
        error="Invalid email format"
      />
    );
    expect(screen.getByText("Invalid email format")).toBeInTheDocument();
  });

  it("sets aria-invalid when error is present", () => {
    render(
      <Input
        id="test-input"
        label="Email"
        error="Invalid email"
      />
    );
    const input = screen.getByRole("textbox");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "test-input-error");
  });

  it("handles placeholder", () => {
    render(
      <Input id="test-input" placeholder="Enter text" label="Text" />
    );
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.placeholder).toBe("Enter text");
  });

  it("handles value and onChange", async () => {
    const handleChange = vi.fn();
    render(
      <Input
        id="test-input"
        value="test value"
        onChange={handleChange}
        label="Test"
      />
    );
    const input = screen.getByRole("textbox") as HTMLInputElement;
    expect(input.value).toBe("test value");

    await userEvent.type(input, "more");
    expect(handleChange).toHaveBeenCalled();
  });

  it("displays clear button for clearable input", async () => {
    render(
      <Input
        id="test-input"
        value="test value"
        clearable={true}
        label="Clearable"
      />
    );
    const clearButton = screen.getByRole("button", { name: /clear/i });
    expect(clearButton).toBeInTheDocument();
  });

  it("hides clear button when value is empty", () => {
    render(
      <Input id="test-input" value="" clearable={true} label="Clearable" />
    );
    const clearButton = screen.queryByRole("button", { name: /clear/i });
    expect(clearButton).not.toBeInTheDocument();
  });

  it("calls onClear when clear button is clicked", async () => {
    const handleClear = vi.fn();
    render(
      <Input
        id="test-input"
        value="test value"
        clearable={true}
        onClear={handleClear}
        label="Clearable"
      />
    );
    const clearButton = screen.getByRole("button", { name: /clear/i });
    await userEvent.click(clearButton);
    expect(handleClear).toHaveBeenCalled();
  });

  it("handles loading state", () => {
    render(<Input id="test-input" loading={true} label="Loading" />);
    const input = screen.getByRole("textbox");
    expect(input).toBeDisabled();
    expect(input).toHaveClass("loading");
  });

  it("focuses correctly with keyboard", () => {
    render(<Input id="test-input" label="Focus test" />);
    const input = screen.getByRole("textbox");
    input.focus();
    expect(input).toHaveFocus();
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLInputElement>();
    render(<Input ref={ref} id="test-input" label="Ref test" />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
  });

  it("renders icon when provided", () => {
    render(
      <Input
        id="test-input"
        label="With icon"
        icon={<span data-testid="test-icon">📧</span>}
      />
    );
    expect(screen.getByTestId("test-icon")).toBeInTheDocument();
  });

  describe("Accessibility", () => {
    it("has no accessibility violations (primary variant)", async () => {
      const { container } = render(
        <Input id="test-input" variant="primary" label="Email" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("has no accessibility violations (secondary variant)", async () => {
      const { container } = render(
        <Input id="test-input" variant="secondary" label="Email" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("has no accessibility violations (tertiary variant)", async () => {
      const { container } = render(
        <Input id="test-input" variant="tertiary" label="Email" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("has no accessibility violations (with error)", async () => {
      const { container } = render(
        <Input
          id="test-input"
          label="Email"
          error="Invalid email"
        />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("has no accessibility violations (disabled)", async () => {
      const { container } = render(
        <Input id="test-input" label="Email" disabled />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it("has no accessibility violations (readonly)", async () => {
      const { container } = render(
        <Input id="test-input" label="Email" readOnly value="test@example.com" />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });

  describe("Keyboard navigation", () => {
    it("can be focused with Tab", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Input id="test-input" label="Email" />
          <button>After</button>
        </>
      );
      const input = screen.getByRole("textbox");
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(input).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });

    it("can be typed into", async () => {
      const user = userEvent.setup();
      render(<Input id="test-input" label="Email" />);
      const input = screen.getByRole("textbox") as HTMLInputElement;
      await user.type(input, "test@example.com");
      expect(input.value).toBe("test@example.com");
    });

    it("clear button is keyboard accessible", async () => {
      const user = userEvent.setup();
      const handleClear = vi.fn();
      render(
        <Input
          id="test-input"
          value="test"
          clearable={true}
          onClear={handleClear}
          label="Clearable"
        />
      );
      const clearButton = screen.getByRole("button", { name: /clear/i });
      clearButton.focus();
      expect(clearButton).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(handleClear).toHaveBeenCalled();
    });
  });

  describe("States", () => {
    it("renders rest state correctly", () => {
      render(<Input id="test-input" label="Email" />);
      const input = screen.getByRole("textbox");
      expect(input).not.toHaveClass("error");
      expect(input).not.toHaveClass("readonly");
      expect(input).not.toHaveClass("loading");
    });

    it("renders error state with correct styling", () => {
      render(
        <Input id="test-input" label="Email" error="Invalid email" />
      );
      const input = screen.getByRole("textbox");
      expect(input).toHaveClass("error");
    });

    it("shows error text for error state", () => {
      render(
        <Input
          id="test-input"
          label="Email"
          error="Email is required"
        />
      );
      expect(screen.getByText("Email is required")).toBeInTheDocument();
    });
  });

  describe("Densities", () => {
    it("applies comfortable density class", () => {
      render(
        <Input id="test-input" size="comfortable" label="Email" />
      );
      const wrapper = screen.getByRole("textbox").closest(".wrapper");
      expect(wrapper).toHaveClass("size-comfortable");
    });

    it("applies compact density class", () => {
      render(
        <Input id="test-input" size="compact" label="Email" />
      );
      const wrapper = screen.getByRole("textbox").closest(".wrapper");
      expect(wrapper).toHaveClass("size-compact");
    });
  });

  describe("densidad — un solo mecanismo, el mismo que Button", () => {
    /*
     * Se afirma sobre las DECLARACIONES, no sobre el archivo entero: la
     * cabecera de la hoja explica el defecto citando `min-height:40px` y
     * `@media (max-width:768px)`, y una asercion que lea el texto plano se
     * dispara con la explicacion del arreglo en vez de con el arreglo. Me paso
     * al escribir estas pruebas.
     */
    const reglas = css.replace(/\/\*[\s\S]*?\*\//g, "");

    it("el alto sale del token, no de un numero escrito a mano", () => {
      // Esto decia `min-height:40px` y `min-height:32px`. Button siempre uso
      // `var(--vt-density-control)`. Dos mecanismos rivales para la misma
      // decision: al conmutar a compact los botones encogian y los campos no.
      expect(reglas).toMatch(/min-height:\s*var\(--vt-density-control\)/);
      expect(reglas).not.toMatch(/min-height:\s*40px/);
      expect(reglas).not.toMatch(/min-height:\s*32px/);
    });

    it("size=compact re-declara el token en el envoltorio, como Button", () => {
      const { container } = render(<Input size="compact" />);
      const env = container.querySelector("[data-vt-density]");
      expect(env).not.toBeNull();
      expect(env?.getAttribute("data-vt-density")).toBe("compact");
    });

    it("sin size, el control hereda la densidad del documento", () => {
      // Es lo que permite que una fila de filtros mida lo mismo de punta a
      // punta: nadie fija su alto, lo fija el documento.
      const { container } = render(<Input />);
      const env = container.querySelector("[data-vt-density]");
      expect(env).toBeNull();
    });

    it("el objetivo tactil movil lo pone el token, no una regla a mano", () => {
      // El bloque movil cortaba en 768px y el token corta en 767px: a 768
      // exactos se aplicaban los dos. Uno de los puntos de ruptura rivales.
      expect(reglas).not.toMatch(/max-width:\s*768px/);
    });
  });
});

/* #276: el `aria-describedby` de quien usa el campo se conserva y se une al del
   error (y al de la ayuda, si la hay), sin duplicar. Antes se perdía uno de los
   dos: la nota de la pantalla («al menos 3 caracteres») o el propio error. */
describe("Input · aria-describedby del consumidor (#276)", () => {
  const nota = <p id="nota-minimo">Al menos 3 caracteres.</p>;
  const campo = (extra: Record<string, unknown> = {}) => (
    <>
      {nota}
      <Input id="campo" label="Título"  aria-describedby="nota-minimo" {...extra} />
    </>
  );
  const describedBy = (c: HTMLElement) =>
    (c.querySelector("#campo") as HTMLElement).getAttribute("aria-describedby");

  it("sin error conserva el id del consumidor", () => {
    const { container } = render(campo());
    expect(describedBy(container)).toBe("nota-minimo");
  });

  it("con error une el del consumidor y el del error, en ese orden", () => {
    const { container } = render(campo({ error: "Falta el título." }));
    expect(describedBy(container)).toBe("nota-minimo campo-error");
    expect(container.querySelector("#campo-error")).not.toBeNull();
  });

  it("no duplica un id que el consumidor ya apunta", () => {
    const { container } = render(
      campo({ error: "Falta el título.", "aria-describedby": "nota-minimo campo-error nota-minimo" }),
    );
    expect(describedBy(container)).toBe("nota-minimo campo-error");
  });

  it("sin nada que describir no pinta el atributo", () => {
    const { container } = render(<Input id="campo" label="Título"  />);
    expect(describedBy(container)).toBeNull();
  });

  for (const size of ["comfortable", "compact"] as const) {
    for (const tema of ["light", "dark"] as const) {
      it(`axe sin violaciones con nota y error · ${size} · ${tema}`, async () => {
        const { container } = render(
          <div data-vt-theme={tema}>
            {nota}
            <Input
              id="campo"
              label="Título"
              
              size={size}
              error="Falta el título."
              aria-describedby="nota-minimo"
            />
          </div>,
        );
        expect(describedBy(container)).toBe("nota-minimo campo-error");
        expect(await axe(container)).toHaveNoViolations();
      });
    }
  }
});
