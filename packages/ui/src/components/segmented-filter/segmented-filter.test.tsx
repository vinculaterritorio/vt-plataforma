import React, { useState } from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, it, expect, vi } from "vitest";
import { SegmentedFilter } from "./segmented-filter";

expect.extend(toHaveNoViolations);

const css = readFileSync(resolve(import.meta.dirname, "segmented-filter.module.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

const ESTADOS = [
  { value: "draft", label: "Borrador" },
  { value: "structured", label: "Estructurada" },
  { value: "converted", label: "Convertida" },
] as const;

type Estado = (typeof ESTADOS)[number]["value"];

function Conectado({ onChange }: { onChange?: (v: Estado | null) => void }) {
  const [valor, setValor] = useState<Estado | null>(null);
  return (
    <SegmentedFilter<Estado>
      label="Filtrar por estado"
      allLabel="Todas"
      options={ESTADOS}
      value={valor}
      onChange={(v) => {
        setValor(v);
        onChange?.(v);
      }}
    />
  );
}

describe("SegmentedFilter", () => {
  it("es un grupo con nombre y marca con aria-pressed sólo la opción aplicada", () => {
    render(<SegmentedFilter label="Filtrar por estado" allLabel="Todas" options={ESTADOS} value="structured" onChange={() => {}} />);
    expect(screen.getByRole("group", { name: "Filtrar por estado" })).toBeInTheDocument();
    const pulsados = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pulsados.map((b) => b.textContent)).toEqual(["Estructurada"]);
    expect(screen.getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "false");
  });

  it("se recorre con Tab en el orden visual y se elige con Enter o Espacio", async () => {
    const usuario = userEvent.setup();
    const onChange = vi.fn();
    render(<Conectado onChange={onChange} />);
    await usuario.tab();
    expect(screen.getByRole("button", { name: "Todas" })).toHaveFocus();
    await usuario.tab();
    expect(screen.getByRole("button", { name: "Borrador" })).toHaveFocus();
    await usuario.keyboard("{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("draft");
    expect(screen.getByRole("button", { name: "Borrador" })).toHaveAttribute("aria-pressed", "true");
    // Tras Enter el foco permanece en el segmento activado (no salta al inicio).
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Borrador" })).toHaveFocus();
    });
    await usuario.tab();
    await usuario.keyboard(" ");
    expect(onChange).toHaveBeenLastCalledWith("structured");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Estructurada" })).toHaveFocus();
    });
  });

  it("el segmento «todas» quita el filtro con null", async () => {
    const usuario = userEvent.setup();
    const onChange = vi.fn();
    render(<Conectado onChange={onChange} />);
    await usuario.click(screen.getByRole("button", { name: "Convertida" }));
    await usuario.click(screen.getByRole("button", { name: "Todas" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "true");
  });

  it("sin allLabel no hay segmento para quitar el filtro", () => {
    render(<SegmentedFilter label="Vista" options={ESTADOS} value="draft" onChange={() => {}} />);
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it.each(["comfortable", "compact"] as const)("pasa axe sin violaciones en densidad %s", async (size) => {
    const { container } = render(
      <SegmentedFilter label="Filtrar por estado" allLabel="Todas" options={ESTADOS} value="draft" onChange={() => {}} size={size} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("el foco no se recorta dentro de la caja con overflow: cada segmento usa vt-focus-inset", () => {
    render(<SegmentedFilter label="Vista" options={ESTADOS} value={null} onChange={() => {}} />);
    for (const b of screen.getAllByRole("button")) expect(b.className).toContain("vt-focus-inset");
  });

  it("la hoja sólo consume tokens: cero literales de color y cero --vt-p-*", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    expect(css).not.toMatch(/--vt-p-/);
    expect(css).not.toMatch(/\d+px/);
  });
});
