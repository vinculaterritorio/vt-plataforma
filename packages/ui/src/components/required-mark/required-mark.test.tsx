import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect } from "vitest";
import { Input } from "../input/input";
import { Textarea } from "../textarea/textarea";
import { Select } from "../select/select";
import { Combobox } from "../combobox/combobox";
import { RequiredLegend } from "./required-mark";

expect.extend(toHaveNoViolations);

const css = readFileSync(resolve(import.meta.dirname, "required-mark.module.css"), "utf8");

/*
 * Un solo mecanismo para decir «obligatorio» (#223): `required` en el
 * componente pinta la marca Y deja el atributo nativo. Estas pruebas fallan si
 * cualquiera de los cuatro componentes deja de hacerlo, o si la marca vuelve a
 * meterse dentro del <label> y ensucia el nombre accesible.
 */
const CASOS: Array<[string, (required: boolean) => React.ReactElement]> = [
  ["Input", (r) => <Input id="f-input" label="Título" required={r} />],
  ["Textarea", (r) => <Textarea id="f-textarea" label="Título" required={r} />],
  [
    "Select",
    (r) => (
      <Select
        id="f-select"
        label="Título"
        required={r}
        options={[
          { value: "", label: "Elige" },
          { value: "a", label: "A" },
        ]}
      />
    ),
  ],
  [
    "Combobox",
    (r) => <Combobox id="f-combo" label="Título" required={r} options={[{ value: "a", label: "A" }]} />,
  ],
];

describe("Marca de obligatorio en los componentes de formulario", () => {
  for (const [nombre, pintar] of CASOS) {
    it(`${nombre}: con required pinta la marca fuera de la etiqueta y el control es obligatorio`, () => {
      const { container } = render(pintar(true));
      const control = screen.getByLabelText("Título");
      // El nombre accesible sigue siendo «Título», sin asterisco: la etiqueta
      // exacta se encuentra, y el lector no lee «asterisco».
      expect(control).toBeRequired();
      const marca = container.querySelector("[data-vt-obligatorio]");
      expect(marca, "no hay marca visible de obligatorio").not.toBeNull();
      expect(marca!.textContent).toBe("*");
      expect(marca!.getAttribute("aria-hidden")).toBe("true");
      expect(marca!.closest("label"), "la marca quedó dentro del <label>").toBeNull();
    });

    it(`${nombre}: sin required no hay marca ni atributo`, () => {
      const { container } = render(pintar(false));
      expect(screen.getByLabelText("Título")).not.toBeRequired();
      expect(container.querySelector("[data-vt-obligatorio]")).toBeNull();
    });

    it(`${nombre}: sin violaciones de axe con la marca`, async () => {
      const { container } = render(
        <form>
          <RequiredLegend />
          {pintar(true)}
        </form>,
      );
      expect(await axe(container)).toHaveNoViolations();
    });
  }

  it("la leyenda dice en texto qué significa el asterisco", () => {
    render(<RequiredLegend />);
    expect(screen.getByText(/son obligatorios/).textContent).toBe(
      "Los campos marcados con * son obligatorios.",
    );
  });

  it("la marca no roba el foco: Tab va de un control al siguiente", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <Input id="a" label="Uno" required />
        <Input id="b" label="Dos" required />
      </form>,
    );
    await user.tab();
    expect(screen.getByLabelText("Uno")).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("Dos")).toHaveFocus();
  });

  it("cero literales de color y cero primitivos en la hoja", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/rgba?\(|hsla?\(/i);
    expect(css).not.toMatch(/--vt-p-/);
  });
});
