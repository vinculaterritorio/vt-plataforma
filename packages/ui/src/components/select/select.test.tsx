import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe, toHaveNoViolations } from 'jest-axe';
import { describe, it, expect, vi } from 'vitest';
import { Select } from './select';

/* La hoja se lee para poder afirmar sobre sus declaraciones: hay decisiones
   —el alto por token, el punto de ruptura— que no se ven en el DOM de jsdom,
   porque jsdom no aplica CSS Modules. */
const css = readFileSync(
  resolve(import.meta.dirname, "select.module.css"),
  "utf8",
);

expect.extend(toHaveNoViolations);

describe('Select', () => {
  const defaultOptions = [
    { value: 'opt1', label: 'Option 1' },
    { value: 'opt2', label: 'Option 2' },
    { value: 'opt3', label: 'Option 3' },
  ];

  it('renders with label', () => {
    render(
      <Select id="test" label="Test Label" options={defaultOptions} />
    );
    expect(screen.getByLabelText('Test Label')).toBeInTheDocument();
  });

  it('renders placeholder as first option', () => {
    render(
      <Select
        id="test"
        placeholder="Choose one..."
        options={defaultOptions}
      />
    );
    expect(screen.getByDisplayValue('Choose one...')).toBeInTheDocument();
  });

  it('renders all options', () => {
    const { container } = render(
      <Select id="test" options={defaultOptions} />
    );
    // CU11-7: el nombre promete TODAS — se verifican todas.
    const rendered = Array.from(container.querySelectorAll('option')).map((o) => o.textContent);
    for (const opt of defaultOptions) {
      expect(rendered).toContain(opt.label);
    }
  });

  it('handles value change', async () => {
    const { container } = render(
      <Select id="test" options={defaultOptions} />
    );
    const select = container.querySelector('select') as HTMLSelectElement;

    await userEvent.selectOptions(select, 'opt2');
    expect(select.value).toBe('opt2');
  });

  it('shows error message when error prop is set', () => {
    render(
      <Select
        id="test"
        error="Please select an option"
        options={defaultOptions}
      />
    );
    expect(screen.getByText('Please select an option')).toBeInTheDocument();
  });

  it('shows help text when provided', () => {
    render(
      <Select
        id="test"
        helpText="This is helpful"
        options={defaultOptions}
      />
    );
    expect(screen.getByText('This is helpful')).toBeInTheDocument();
  });

  it('can be disabled', () => {
    const { container } = render(
      <Select id="test" disabled options={defaultOptions} />
    );
    const select = container.querySelector('select');
    expect(select).toBeDisabled();
  });

  it('can be readonly (aria-readonly + clase readonly)', () => {
    // <select> nativo no soporta el atributo readonly: el componente lo
    // comunica con aria-readonly y estilo .readonly.
    const { container } = render(
      <Select id="test" readOnly options={defaultOptions} />
    );
    const select = container.querySelector('select');
    expect(select).toHaveAttribute('aria-readonly', 'true');
    expect(select).toHaveClass('readonly');
  });

  it('CU11-1: readOnly impide la mutación de verdad (el valor no cambia, onChange no dispara)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container } = render(
      <Select
        id="test-ro"
        readOnly
        defaultValue="opt1"
        onChange={onChange}
        options={defaultOptions}
      />
    );
    const select = container.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('opt1');

    // Intento por ratón/AT: seleccionar otra opción.
    await user.selectOptions(select, 'opt2').catch(() => {});
    // Intento por teclado: flechas cambian selección en un select nativo.
    select.focus();
    await user.keyboard('{ArrowDown}');

    expect(select.value).toBe('opt1'); // el valor se preserva
    expect(onChange).not.toHaveBeenCalled(); // el consumidor nunca se entera
  });

  it('marks disabled options as disabled', () => {
    const optionsWithDisabled = [
      { value: 'opt1', label: 'Option 1' },
      { value: 'opt2', label: 'Option 2', disabled: true },
    ];
    const { container } = render(
      <Select id="test" options={optionsWithDisabled} />
    );
    const options = container.querySelectorAll('option');
    expect(options).toHaveLength(2); // sin placeholder no hay option extra
    expect(options[0]).not.toBeDisabled();
    expect(options[1]).toBeDisabled();
  });

  it('sets aria-invalid when error is present', () => {
    const { container } = render(
      <Select
        id="test"
        error="Error message"
        options={defaultOptions}
      />
    );
    const select = container.querySelector('select');
    expect(select).toHaveAttribute('aria-invalid', 'true');
  });

  it('supports different sizes', () => {
    const { container: comfortable } = render(
      <Select id="test1" size="comfortable" options={defaultOptions} />
    );
    const { container: compact } = render(
      <Select id="test2" size="compact" options={defaultOptions} />
    );

    expect(comfortable.querySelector('select')).toBeInTheDocument();
    expect(compact.querySelector('select')).toBeInTheDocument();
  });

  it('supports different variants', () => {
    const { container: primary } = render(
      <Select id="test1" variant="primary" options={defaultOptions} />
    );
    const { container: secondary } = render(
      <Select id="test2" variant="secondary" options={defaultOptions} />
    );

    expect(primary.querySelector('select')).toBeInTheDocument();
    expect(secondary.querySelector('select')).toBeInTheDocument();
  });

  describe('Keyboard navigation', () => {
    it('is reachable with Tab in document order and selects with keyboard', async () => {
      const user = userEvent.setup();
      render(
        <>
          <button>Before</button>
          <Select id="test" label="Territorio" options={defaultOptions} />
        </>
      );
      const select = screen.getByLabelText('Territorio') as HTMLSelectElement;

      await user.tab();
      expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus();
      await user.tab();
      expect(select).toHaveFocus();

      await user.selectOptions(select, 'opt2');
      expect(select.value).toBe('opt2');
    });

    it('is not reachable with Tab when disabled', async () => {
      const user = userEvent.setup();
      render(
        <>
          <Select id="test" label="Territorio" disabled options={defaultOptions} />
          <button>After</button>
        </>
      );
      await user.tab();
      expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
    });
  });

  describe('Accessibility', () => {
    it('has no accessibility violations (rest, with label)', async () => {
      const { container } = render(
        <Select id="test" label="Territorio" options={defaultOptions} />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (with placeholder)', async () => {
      const { container } = render(
        <Select
          id="test"
          label="Territorio"
          placeholder="Selecciona una opción"
          options={defaultOptions}
        />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (with error)', async () => {
      const { container } = render(
        <Select
          id="test"
          label="Territorio"
          error="Selecciona una opción para continuar"
          options={defaultOptions}
        />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });

    it('has no accessibility violations (disabled)', async () => {
      const { container } = render(
        <Select id="test" label="Territorio" disabled options={defaultOptions} />
      );
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });
});

/**
 * Lo que se anade el 13-09-2026, y por que.
 *
 * El chevron era el caracter U+25BC a 10px: se dibujaba con la fuente, cambiaba
 * de forma segun la plataforma y no se parecia al chevron Lucide que ya lleva
 * el selector de contexto de la barra superior. Y el `helpText` se pintaba con
 * un id que `aria-describedby` NO apuntaba: la frase que explica el campo se
 * veia en pantalla y no existia para un lector de pantalla.
 */
describe("Select — chevron real y ayuda que se anuncia", () => {
  const opciones = [
    { value: "a", label: "Universidad" },
    { value: "b", label: "Empresa" },
  ];

  it("el chevron es un icono, no el caracter ▼", () => {
    const { container } = render(<Select id="s1" options={opciones} />);
    expect(container.textContent).not.toContain("▼");
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
  });

  it("el texto de ayuda SI llega al lector de pantalla", () => {
    render(
      <Select
        id="s2"
        options={opciones}
        label="Tipo"
        helpText="Las capacidades de una persona no se registran aqui."
      />,
    );
    const campo = screen.getByLabelText("Tipo");
    const descrito = campo.getAttribute("aria-describedby");
    expect(descrito).toBe("s2-help");
    expect(document.getElementById("s2-help")!.textContent).toContain(
      "no se registran aqui",
    );
  });

  it("con error, se anuncia el error y la ayuda cede el sitio", () => {
    render(
      <Select
        id="s3"
        options={opciones}
        label="Tipo"
        helpText="ayuda"
        error="Elige un tipo"
      />,
    );
    const campo = screen.getByLabelText("Tipo");
    expect(campo.getAttribute("aria-describedby")).toBe("s3-error");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(document.getElementById("s3-help")).toBeNull();
  });

  it("sin ayuda ni error no inventa un aria-describedby colgando", () => {
    render(<Select id="s4" options={opciones} label="Tipo" />);
    expect(screen.getByLabelText("Tipo")).not.toHaveAttribute("aria-describedby");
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
      const { container } = render(<Select size="compact" options={[{ value: "a", label: "A" }]} />);
      const env = container.querySelector("[data-vt-density]");
      expect(env).not.toBeNull();
      expect(env?.getAttribute("data-vt-density")).toBe("compact");
    });

    it("sin size, el control hereda la densidad del documento", () => {
      // Es lo que permite que una fila de filtros mida lo mismo de punta a
      // punta: nadie fija su alto, lo fija el documento.
      const { container } = render(<Select options={[{ value: "a", label: "A" }]} />);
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
describe("Select · aria-describedby del consumidor (#276)", () => {
  const nota = <p id="nota-minimo">Al menos 3 caracteres.</p>;
  const campo = (extra: Record<string, unknown> = {}) => (
    <>
      {nota}
      <Select id="campo" label="Título" options={[{ value: "a", label: "A" }]} aria-describedby="nota-minimo" {...extra} />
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
    const { container } = render(<Select id="campo" label="Título" options={[{ value: "a", label: "A" }]} />);
    expect(describedBy(container)).toBeNull();
  });

  it("con ayuda propia une el del consumidor y el de la ayuda", () => {
    const { container } = render(campo({ helpText: "Se ve en el catálogo." }));
    expect(describedBy(container)).toBe("nota-minimo campo-help");
  });

  for (const size of ["comfortable", "compact"] as const) {
    for (const tema of ["light", "dark"] as const) {
      it(`axe sin violaciones con nota y error · ${size} · ${tema}`, async () => {
        const { container } = render(
          <div data-vt-theme={tema}>
            {nota}
            <Select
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
