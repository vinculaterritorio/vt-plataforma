import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { Combobox, ComboboxOption } from "./combobox";

const css = readFileSync(
  resolve(import.meta.dirname, "combobox.module.css"),
  "utf8"
);
const tsx = readFileSync(resolve(import.meta.dirname, "combobox.tsx"), "utf8");

expect.extend(toHaveNoViolations);

const mockOptions: ComboboxOption[] = [
  { value: "opt1", label: "Opción 1" },
  { value: "opt2", label: "Opción 2" },
  { value: "opt3", label: "Opción 3" },
];

describe("Combobox", () => {
  it.each([false, true])("cierra al salir con Tab (inverso: %s), sin cambiar selección", async (inverso) => {
    const user = userEvent.setup();
    const cambiar = vi.fn();
    render(<><button>Anterior</button><Combobox label="Categoría" options={mockOptions} value="opt2" onValueChange={cambiar} /><button>Guardar</button></>);
    await user.click(screen.getByRole("combobox"));
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    await user.tab({ shift: inverso });
    expect(screen.getByRole("button", { name: inverso ? "Anterior" : "Guardar" })).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("combobox")).toHaveValue("Opción 2");
    expect(cambiar).not.toHaveBeenCalled();
  });
  it("renders with label and placeholder", () => {
    render(
      <Combobox
        id="test"
        label="Selecciona una opción"
        placeholder="Buscar..."
        options={mockOptions}
      />
    );
    expect(screen.getByText("Selecciona una opción")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Buscar...")).toBeInTheDocument();
  });

  it("renders all size variants", () => {
    const { rerender } = render(
      <Combobox
        options={mockOptions}
        size="comfortable"
        data-testid="combobox-comfortable"
      />
    );
    expect(
      document.querySelector('[data-testid="combobox-comfortable"]')?.parentElement?.classList.contains(
        "size-comfortable"
      )
    ).toBeTruthy();

    rerender(
      <Combobox
        options={mockOptions}
        size="compact"
        data-testid="combobox-compact"
      />
    );
    expect(
      document.querySelector('[data-testid="combobox-compact"]')?.parentElement?.classList.contains(
        "size-compact"
      )
    ).toBeTruthy();
  });

  it("filters options based on search input", async () => {
    const user = userEvent.setup();
    render(<Combobox options={mockOptions} id="test" />);

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.type(input, "Opción 2");

    await waitFor(() => {
      expect(screen.getByText("Opción 2")).toBeInTheDocument();
    });
  });

  it("selects an option and updates value", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Combobox
        options={mockOptions}
        onValueChange={onValueChange}
        id="test"
      />
    );

    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.click(screen.getByText("Opción 1"));

    expect(onValueChange).toHaveBeenCalledWith("opt1");
  });

  it("handles disabled state", () => {
    render(<Combobox options={mockOptions} disabled id="test" />);
    expect(screen.getByRole("combobox")).toBeDisabled();
  });

  it("shows error message", () => {
    render(
      <Combobox
        options={mockOptions}
        error="Este campo es requerido"
        id="test"
      />
    );
    expect(screen.getByText("Este campo es requerido")).toBeInTheDocument();
  });

  it("clears selection when clearable is true and button is clicked", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Combobox
        options={mockOptions}
        value="opt1"
        onValueChange={onValueChange}
        clearable
        id="test"
      />
    );

    const clearButton = screen.getByLabelText("Clear selection");
    await user.click(clearButton);

    expect(onValueChange).toHaveBeenCalledWith("");
  });

  it("closes listbox on Escape key", async () => {
    const user = userEvent.setup();
    render(<Combobox options={mockOptions} id="test" />);

    const input = screen.getByRole("combobox");
    await user.click(input);

    await waitFor(() => {
      expect(screen.getByText("Opción 1")).toBeInTheDocument();
    });

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByText("Opción 1")).not.toBeInTheDocument();
    });
  });

  it("closes listbox when clicking outside", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Combobox options={mockOptions} id="test" />
        <button>Outside</button>
      </>
    );

    const input = screen.getByRole("combobox");
    await user.click(input);

    await waitFor(() => {
      expect(screen.getByText("Opción 1")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Outside"));

    await waitFor(() => {
      expect(screen.queryByText("Opción 1")).not.toBeInTheDocument();
    });
  });

  it("no escribe literales de color, primitivos ni --vt-font-body", () => {
    const forbidden =
      /#[0-9a-fA-F]{3,8}|rgb\(|hsl\(|--vt-p-|--vt-font-body|--vt-ease-out|--vt-sem-int-disabled-fill|--vt-sem-border-emphasized|--vt-sem-text-link-active/;
    expect(css).not.toMatch(forbidden);
    expect(tsx).not.toMatch(forbidden);
    expect(css).toMatch(/--vt-sem-border-control/);
    expect(css).toMatch(/--vt-density-control/);
  });

  it("size=compact re-declara el token en el envoltorio y el envoltorio tiene box-sizing (#345)", () => {
    const { container } = render(<Combobox size="compact" options={mockOptions} id="test" />);
    const env = container.querySelector("[data-vt-density]");
    expect(env).not.toBeNull();
    expect(env?.getAttribute("data-vt-density")).toBe("compact");
    expect(css).toMatch(/box-sizing:\s*border-box/);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <Combobox
        options={mockOptions}
        label="Test combobox"
        id="test"
      />
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  describe("Keyboard navigation", () => {
    it("opens listbox with ArrowDown", async () => {
      const user = userEvent.setup();
      render(<Combobox options={mockOptions} id="test" />);

      const input = screen.getByRole("combobox");
      await user.click(input);
      await user.keyboard("{ArrowDown}");

      await waitFor(() => {
        expect(screen.getByText("Opción 1")).toBeInTheDocument();
      });
    });

    it("is reachable with Tab", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Combobox options={mockOptions} id="test" />
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole("combobox")).toHaveFocus();
    });

    it("is not reachable with Tab when disabled", async () => {
      const user = userEvent.setup();
      render(
        <>
          <Combobox options={mockOptions} disabled id="test" />
          <button>After</button>
        </>
      );
      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });

    it("selects the active option with Enter", async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();

      render(
        <Combobox options={mockOptions} onValueChange={onValueChange} id="test" />
      );

      const input = screen.getByRole("combobox");
      await user.click(input);
      await user.keyboard("{ArrowDown}{Enter}");

      expect(onValueChange).toHaveBeenCalledWith("opt1");
    });
  });

  it("forwards ref", () => {
    const ref = React.createRef<HTMLInputElement>();
    render(<Combobox ref={ref} options={mockOptions} id="test" />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
  });
});

/* #276: el `aria-describedby` de quien usa el campo se conserva y se une al del
   error (y al de la ayuda, si la hay), sin duplicar. Antes se perdía uno de los
   dos: la nota de la pantalla («al menos 3 caracteres») o el propio error. */
describe("Combobox · aria-describedby del consumidor (#276)", () => {
  const nota = <p id="nota-minimo">Al menos 3 caracteres.</p>;
  const campo = (extra: Record<string, unknown> = {}) => (
    <>
      {nota}
      <Combobox id="campo" label="Título" options={[{ value: "a", label: "A" }]} aria-describedby="nota-minimo" {...extra} />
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
    const { container } = render(<Combobox id="campo" label="Título" options={[{ value: "a", label: "A" }]} />);
    expect(describedBy(container)).toBeNull();
  });

  for (const size of ["comfortable", "compact"] as const) {
    for (const tema of ["light", "dark"] as const) {
      it(`axe sin violaciones con nota y error · ${size} · ${tema}`, async () => {
        const { container } = render(
          <div data-vt-theme={tema}>
            {nota}
            <Combobox
              id="campo"
              label="Título"
              options={[{ value: "a", label: "A" }]}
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
